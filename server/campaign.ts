/** Layer 1 -- the campaign, understood: one document of everything the brief and its files say and show, written once
 *  per campaign by Claude as an agent (it looks at every file, on numbered contact sheets, and looks products up on the
 *  web) and kept as the campaign's context for everything made from it (data/campaigns/<key>.json, and .md to read).
 *  It isn't asked to look for anything in particular: it records whatever it finds, saying where each thing comes from
 *  (the brief, a file, a web page) and how sure it is where it's inferring. Layer 2 (src/sheet/contracts.ts) reads it
 *  against each template's containers; no other step asks Claude what the campaign is.
 *  Kept by its inputs: the same brief and the same files (by id) always get the same document, at no further cost. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileFor } from './gif/files.ts';
import { ask, firstJson } from './claude.ts';
import { DATA, ROOT } from './paths.ts';
import { cleanCampaignNames } from '../src/model/productName.ts';

/** sharp, from the desktop app's own native modules (SAC_STUDIO_NATIVE) -- the content clone the installed app runs from
 *  has no node_modules, so a plain import stops the server before the app opens -- else the project's, as export.ts. */
const sharpOf = (): typeof import('sharp') => createRequire(join(process.env.SAC_STUDIO_NATIVE ?? join(ROOT, 'node_modules'), 'noop.js'))('sharp');

export type CampaignIn = { brief: string; files: { id: string; file: string; name: string }[] };
/** What Claude found. Open-ended by design: these keys are where things usually go, `other` takes the rest. */
export type Campaign = {
  brand?: Record<string, unknown>; campaign?: Record<string, unknown>; offer?: Record<string, unknown>;
  copy?: { text: string; what: string; for?: string; from?: string }[];
  products?: { n: number; sku?: string; name?: string; kind?: string; family?: string; colour?: string; gender?: string; line?: string;
    features?: string[]; price?: string; source?: string; files?: number[]; main?: number; [k: string]: unknown }[];
  files?: { n: number; shows: string; kind: string; product?: number; view?: string; background?: string; orientation?: string;
    people?: string; setting?: string; text?: string; quality?: string; goodFor?: string[]; avoidFor?: string[];
    /** Not for this campaign at all (another season, another campaign, not cleared). */
    offCampaign?: boolean; [k: string]: unknown }[];
  groups?: { name: string; what: string; files?: number[]; products?: number[] }[];
  requests?: string[]; questions?: string[]; other?: unknown;
};

const PER_SHEET = 20, TILE = 300;
/** The files as numbered contact sheets (4 x 5, 300 px tiles, each with its number): what the agent looks at. */
async function contactSheets(files: CampaignIn['files'], dir: string): Promise<string[]> {
  const out: string[] = [], sharp = sharpOf();
  for (let s = 0; s * PER_SHEET < files.length; s++) {
    const path = join(dir, `sheet-${s + 1}.png`); out.push(path);
    try { await access(path); continue; } catch { /* not made yet */ }
    const tiles = await Promise.all(files.slice(s * PER_SHEET, (s + 1) * PER_SHEET).map(async (f, i) => {
      const n = s * PER_SHEET + i;
      let img: Buffer;
      try { img = await sharp(fileFor(f.file)).resize(TILE, TILE - 28, { fit: 'contain', background: '#f2f2f2' }).png().toBuffer(); }
      catch { img = await sharp({ create: { width: TILE, height: TILE - 28, channels: 3, background: '#ccc' } }).png().toBuffer(); }
      const label = Buffer.from(`<svg width="${TILE}" height="28"><rect width="100%" height="100%" fill="#111"/><text x="8" y="20" font-family="Helvetica" font-size="18" fill="#fff">#${n}</text></svg>`);
      return { input: await sharp({ create: { width: TILE, height: TILE, channels: 3, background: '#fff' } })
        .composite([{ input: label, top: 0, left: 0 }, { input: img, top: 28, left: 0 }]).png().toBuffer(), left: (i % 4) * TILE, top: Math.floor(i / 4) * TILE };
    }));
    await sharp({ create: { width: TILE * 4, height: TILE * Math.ceil(tiles.length / 4), channels: 3, background: '#fff' } }).composite(tiles).png().toFile(path);
  }
  return out;
}

const PROMPT = (x: CampaignIn, sheets: string[]) => `You are writing the reference document for a brand's campaign at Backcountry (an outdoor retailer): everything a designer, a copywriter and a production artist would want to know from its brief and its files. It becomes the one source of context for everything made from this campaign -- emails, landing pages, product-listing cards, paid social, stories. Don't work from a checklist: record everything and anything you can read, see or find, and where it came from (the brief, file #n, a web page). Where you infer, say so.

YOUR TOOLS:
- Read: the files are on ${sheets.length} contact sheets, each tile numbered (#n = file n below). Look at every sheet: ${sheets.join(' ')}
- WebSearch / WebFetch: look up the products -- the brief may name them, or list only SKUs (a style code like HYHZ89F before the first dash, then a colourway): find each one's product page (the brand's own site or backcountry.com) for its exact name, a line describing it, its key features and its price, and keep the page's address.

THE BRIEF:
"""
${x.brief.slice(0, 30000)}
"""

THE FILES (#n, file name):
${x.files.map((f, i) => `#${i} ${f.name}`).join('\n')}

Reply with ONLY one JSON object. These keys are where things usually go; add any key you need, and put anything else under "other":
{
 "brand": {"name": "", "voice": "", "colours": ["#hex or names, from the logos/files"], "logoFiles": [n], "...": ""},
 "campaign": {"name": "", "what": "", "goal": "", "dates": "", "deliverables": [{"what": "", "count": 0, "notes": ""}], "audience": "", "...": ""},
 "offer": {"text": "verbatim", "terms": "verbatim", "dates": "", "...": ""},
 "copy": [{"text": "every line of copy the brief gives, verbatim", "what": "headline | subheadline | body | cta | subject | preview | legal | tagline | ...", "for": "where the brief means it to go, if it says", "from": "where in the brief"}],
 "products": [{"n": 0, "sku": "", "name": "", "kind": "ski jacket", "family": "jackets", "colour": "", "gender": "", "line": "one sentence", "features": [""], "price": "", "source": "https://...", "files": [n], "main": n}],
 "files": [{"n": 0, "shows": "one line", "kind": "product shot | lifestyle | logo | graphic | finished creative | reference | other", "product": 0, "view": "whole | angle | detail | on-body | flat-lay", "background": "white | transparent | scene", "orientation": "landscape | portrait | square", "people": "", "setting": "", "text": "any words in the image", "quality": "", "goodFor": ["email header background", "social square", "story", "LP banner", "product row", "grid", "GIF frame"], "avoidFor": [""], "offCampaign": false}],
 "groups": [{"name": "", "what": "families of products, GIF sets in order, photo sets", "files": [n], "products": [n]}],
 "requests": ["everything the brief asks for or forbids"],
 "questions": ["conflicts, gaps"],
 "other": {}
}
Every file gets an entry. Every product the brief features gets an entry, with all of its files.`;

const DIR = join(DATA, 'campaigns');
export async function understandCampaign(x: CampaignIn): Promise<{ key: string; campaign?: Campaign; md?: string; error?: string; calls: number }> {
  // (By the brief and the files themselves -- their ids, not only their names: a file replaced under the same name is
  // another file, read afresh.)
  const key = createHash('sha256').update(PROMPT(x, [])).update(x.files.map(f => `${f.id}:${f.file}`).join('\n')).digest('hex').slice(0, 20);
  const json = join(DIR, `${key}.json`), mdPath = join(DIR, `${key}.md`);
  try { const c = cleanCampaignNames(JSON.parse(await readFile(json, 'utf8')) as Campaign); return { key, campaign: c, md: toMarkdown(c, x), calls: 0 }; } catch { /* not yet */ }
  const sheetDir = join(DIR, `${key}-sheets`); await mkdir(sheetDir, { recursive: true });
  const sheets = await contactSheets(x.files, sheetDir);
  // (A brief is untrusted text: Read only the contact sheets made for it -- nothing else on this machine -- and the web
  // for its products' pages.)
  const r = await ask(PROMPT(x, sheets), `Read(/${sheetDir}/**),WebSearch,WebFetch`, 120, 40 * 60_000);
  if (!r.ok) return { key, error: r.error, calls: 1 };
  const campaign0 = firstJson<Campaign>(r.text);
  if (!campaign0) return { key, error: 'no document in the reply', calls: 1 };
  const campaign = cleanCampaignNames(campaign0);
  const md = toMarkdown(campaign, x);
  await writeFile(json, JSON.stringify(campaign, null, 1)); await writeFile(mdPath, md);
  return { key, campaign, md, calls: 1 };
}

/** The document to read: each part as a heading, lists of things as tables (any keys it has). */
export function toMarkdown(c: Campaign, x?: CampaignIn): string {
  const cell = (v: unknown): string => v === undefined || v === null ? '' : Array.isArray(v) ? v.map(cell).join(', ')
    : typeof v === 'object' ? Object.entries(v as object).map(([k, w]) => `${k}: ${cell(w)}`).join('; ') : String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const table = (rows: Record<string, unknown>[]) => {
    const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
    return [`| ${cols.join(' | ')} |`, `| ${cols.map(() => '---').join(' | ')} |`, ...rows.map(r => `| ${cols.map(k => cell(r[k])).join(' | ')} |`)].join('\n');
  };
  const part = (name: string, v: unknown): string => {
    if (v === undefined || v === null || (Array.isArray(v) && !v.length)) return '';
    if (Array.isArray(v)) return `## ${name}\n\n${v.every(r => r && typeof r === 'object' && !Array.isArray(r)) ? table(v as Record<string, unknown>[]) : v.map(w => `- ${cell(w)}`).join('\n')}\n`;
    if (typeof v === 'object') return `## ${name}\n\n${Object.entries(v as object).map(([k, w]) => Array.isArray(w) && w.every(r => r && typeof r === 'object')
      ? `**${k}**\n\n${table(w as Record<string, unknown>[])}` : `- **${k}**: ${cell(w)}`).join('\n')}\n`;
    return `## ${name}\n\n${cell(v)}\n`;
  };
  const files = x ? (c.files ?? []).map(f => ({ ...f, file: x.files[f.n]?.name })) : c.files;
  return [`# ${cell(c.brand?.name)} -- ${cell(c.campaign?.name)}`, '',
    ...Object.entries({ ...c, files }).map(([k, v]) => part(k[0].toUpperCase() + k.slice(1), v))].join('\n');
}
