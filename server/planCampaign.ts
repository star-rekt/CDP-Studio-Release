/** Which picture goes where in a campaign, chosen by Claude as a classifier (one call per brief and files, no tools, no
 *  prose back): ids and true/false only, in one fixed shape. Kept by its inputs (data/plan-cache.json), so the same
 *  brief and files always get the same plan. The app checks every id before using it (src/sheet/cdpFill.ts); what's
 *  missing or wrong falls back to the rules. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { serial, writeJson } from './jsonStore.ts';
import { join } from 'node:path';
import { ask, firstJson } from './claude.ts';
import { DATA } from './paths.ts';

export type PlanFile = { id: string; kind: 'lifestyle' | 'product'; product?: string; orientation?: string; about?: string };
export type PlanIn = { products: string[]; featured: number; stories: number; formats: string[]; files: PlanFile[] };
export type Plan = {
  email: { header: string; rows: string[][]; grid: boolean };
  social: string; story: string[]; lp: string; plp: string; billboard: string;
};

const PROMPT = (x: PlanIn) => `Assign a marketing campaign's pictures to its slots. You are a classifier: answer with ids only.

Files (L = lifestyle photo, P = product shot):
${x.files.map((f, i) => `${i}. ${f.kind === 'product' ? 'P' : 'L'} ${f.orientation ?? '?'}${f.product ? ` product="${f.product}"` : ''}${f.about ? ` shows="${f.about.slice(0, 80)}"` : ''}`).join('\n')}

Products, in order: ${x.products.map((p, i) => `${i}="${p}"`).join(', ') || 'none'}
Featured SKUs for the email: ${x.featured}. Story frames: ${x.stories}. Deliverables: ${x.formats.join(', ')}.

Rules:
- header: the email's hero, an L file, landscape if any, showing the campaign's product worn or in use.
- rows: for each product in order, up to 3 file numbers that show THAT product (its P shots first, then L files of it). Never another product's.
- grid: true if featured SKUs >= 2 or there are more than 3 products, else false.
- social, lp, plp, billboard: one L file each; billboard and lp and plp landscape if any; social square or portrait if any. Use a different file from header for each where there are enough L files; lp and plp may share one.
- story: ${x.stories} L files, portrait if any, all different, none the header where there are enough.
- -1 where nothing fits.

Reply with ONLY this JSON, numbers only:
{"header":0,"rows":[[0]],"grid":false,"social":0,"story":[0],"lp":0,"plp":0,"billboard":0}`;

const CACHE = join(DATA, 'plan-cache.json');
const load = async (): Promise<Record<string, Plan>> => { try { return JSON.parse(await readFile(CACHE, 'utf8')); } catch { return {}; } };

export async function planCampaign(x: PlanIn): Promise<{ plan?: Plan; calls: number; error?: string }> {
  const files = x.files.slice(0, 80);
  const key = createHash('sha256').update(JSON.stringify({ ...x, files })).digest('hex').slice(0, 24);
  const cache = await load();
  if (cache[key]) return { plan: cache[key], calls: 0 };
  const r = await ask(PROMPT({ ...x, files }), '', 1, 180_000);
  if (!r.ok) return { calls: 1, error: r.error };
  const raw = firstJson<Record<string, unknown>>(r.text);
  if (!raw) return { calls: 1, error: 'no plan in the reply' };
  // Numbers back to file ids; anything not a listed file number is dropped.
  const id = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < files.length ? files[n].id : '';
  const ids = (a: unknown) => Array.isArray(a) ? a.map(id).filter(Boolean) : [];
  const plan: Plan = {
    email: { header: id(raw.header), rows: Array.isArray(raw.rows) ? raw.rows.map(ids) : [], grid: raw.grid === true },
    social: id(raw.social), story: ids(raw.story), lp: id(raw.lp), plp: id(raw.plp), billboard: id(raw.billboard),
  };
  cache[key] = plan;
  await serial(CACHE, async () => writeJson(CACHE, { ...(await load()), ...cache }));
  return { plan, calls: 1 };
}
