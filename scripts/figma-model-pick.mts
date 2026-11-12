/** Which captured design each of a session's assets should use (src/render/figma-model/pick.ts): per
 *  family the pick, the runner-up and the reasons. Socials are out of scope (five coded layouts).
 *  Claude is asked only for what is not cached (data/figma-model-concepts.json, data/media-understanding.json):
 *  the brief's content (1 call a brief), the template concept tags (1 call for all unread templates), the
 *  brief's files (1 call per 40 unread).
 *
 *    node scripts/vite-run.mjs scripts/figma-model-pick.mts <session> [--images]
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DESIGNS } from '../src/render/templates/cdp-campaigns/designs.ts';
import { factsOf, wordsIn, type Facts } from '../src/render/figma-model/facts.ts';
import { pickDesign, briefTags, type Candidate } from '../src/render/figma-model/pick.ts';
import { checkContent, type Content } from '../src/model/briefContent.ts';
import type { Captured } from '../src/render/figma-model/FigmaModel.tsx';
import type { Sheet } from '../src/sheet/types.ts';
import { understand } from '../server/understand.ts';
import { conceptsFor, contentCached } from '../server/concepts.ts';

const [session, ...flags] = process.argv.slice(2);
const ROOT = process.cwd(), DATA = join(ROOT, 'src', 'render', 'figma-model', 'data');
const sheet = JSON.parse(readFileSync(join(ROOT, 'data', 'sessions', `${session}.json`), 'utf8')) as Sheet;
const lib = JSON.parse(readFileSync(join(ROOT, 'data', 'media-library.json'), 'utf8'));
const library = (Array.isArray(lib) ? lib : lib.items) as { id: string; file: string; name: string; tags?: string[] }[];
let calls = 0;

// The brief: content (cached by its text), files (cached by address).
const c = await contentCached(sheet.brief.text); calls += c.calls;
if (!c.content) { console.error('no content:', c.error); process.exit(1); }
const raw = c.content as unknown as Content;
const { content } = checkContent({ ...raw, products: (raw.products ?? []).filter(p => p?.name), motion: !!raw.motion }, sheet.brief.text);
const mine = library.filter(m => (sheet.media ?? []).includes(m.id));
const seen = existsSync(join(ROOT, 'data', 'media-understanding.json')) ? JSON.parse(readFileSync(join(ROOT, 'data', 'media-understanding.json'), 'utf8')) : {};
const unread = mine.filter(m => !seen[m.file] && !/^data:image\/svg|\.svg$/i.test(m.file));
const u = await understand(mine.map(m => ({ id: m.id, file: m.file, name: m.name })), []);
calls += Math.ceil(unread.length / 40);
const lifestyle = u.reads.filter(r => r.kind === 'lifestyle'), shots = u.reads.filter(r => r.kind === 'product').length;

// The captures, by node id.
const caps = new Map<string, Captured>();
for (const f of readdirSync(DATA)) { const d = JSON.parse(readFileSync(join(DATA, f), 'utf8')) as Captured & { nodeId: string }; caps.set(d.nodeId, d); }
const familyOf = (d: (typeof DESIGNS)[number]) => d.format === 'email-section' ? (d.sections?.[0]?.kind === 'secondary' ? 'secondary' : 'hero') : d.format;
const FAMILIES = ['email-body', 'hero', 'secondary', 'lp-desktop', 'lp-mobile', 'plp-card-desktop', 'plp-card-mobile'];
const have = new Set(sheet.assets.map(a => a.format));
const want = FAMILIES.filter(fam => fam === 'hero' || fam === 'secondary' ? have.has('email-body') : have.has(fam));

const designs = DESIGNS.filter(d => want.includes(familyOf(d)) && caps.has(d.node));
const facts = new Map<string, Facts>(designs.map(d => [`${d.format}/${d.id}`, factsOf(caps.get(d.node)!)]));
const tagged = await conceptsFor(designs.map(d => ({ slug: caps.get(d.node)!.slug, name: d.name, words: wordsIn(caps.get(d.node)!), facts: facts.get(`${d.format}/${d.id}`)! })),
  { images: flags.includes('--images') });
calls += tagged.calls;
if (tagged.failed) console.error('concepts:', tagged.failed);

const brief = { content, lifestyle: lifestyle.map(r => r.orientation), shots, tags: briefTags(content, lifestyle.length, shots) };
console.log(`SESSION ${session}: ${sheet.name}`);
console.log(`brief: ${content.brand}; ${content.products.length} products (${content.products.map(p => p.name).join('; ')}); ${lifestyle.length} lifestyle photos, ${shots} product shots, ${mine.length} files; motion ${content.motion}`);
console.log(`brief tags: ${brief.tags.join(', ')}\n`);
for (const fam of want) {
  const ds = designs.filter(d => familyOf(d) === fam);
  const cands: Candidate[] = ds.map(d => ({ id: d.id, facts: facts.get(`${d.format}/${d.id}`)!, tags: tagged.tags[caps.get(d.node)!.slug] ?? [],
    preferred: fam === 'lp-desktop' && d.id === 'design-2', placeholder: fam === 'lp-desktop' && d.id === 'design-1' }));
  if (!cands.length) { console.log(`${fam}: no captured design\n`); continue; }
  const p = pickDesign(fam, brief, cands);
  const nm = (id?: string) => id ? `${id} (${ds.find(d => d.id === id)!.name})` : '-';
  console.log(`${fam}: PICK ${nm(p.best?.id)}${p.forced ? '  [FORCED: every design fails the filter]' : ''}; runner-up ${nm(p.runnerUp?.id)}`);
  for (const v of [...p.verdicts].sort((a, b) => +b.kept - +a.kept || b.score - a.score))
    console.log(`   ${v.kept ? 'kept   ' : 'dropped'} ${v.id}${v.kept ? ` ${v.score.toFixed(2)}` : ''}: ${v.reasons.join('; ')}`);
  console.log();
}
console.log(`Claude calls this run: ${calls}`);
