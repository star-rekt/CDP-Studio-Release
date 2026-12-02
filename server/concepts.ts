/** A template's concept tags, read by Claude from its words and facts (the nearest-concept pick,
 *  src/render/figma-model/pick.ts). One call for every template not yet read (batched, no tools --
 *  or Read on a thumbnail of the frame when `images` is asked for), kept by slug + a hash of the facts in
 *  data/figma-model-concepts.json: a template is read once, again only if its structure changes.
 *  A brief's content (content.ts) is kept in the same file by a hash of the brief, so re-picking costs
 *  nothing. */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rename, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { DATA, PUBLIC } from './paths.ts';
import { ask, firstJson } from './claude.ts';
import { briefContent, CONTENT_VERSION } from './content.ts';
import type { Facts } from '../src/render/figma-model/facts.ts';

const run = promisify(execFile);
const FILE = join(DATA, 'figma-model-concepts.json');

/** The vocabulary: a template's tags and a brief's tags (pick.ts briefTags) are drawn from the same list. */
export const TAGS = ['launch', 'new-arrivals', 'lifestyle-led', 'product-led', 'single-product', 'multi-product', 'collection',
  'technical', 'sale', 'brand-story', 'seasonal', 'editorial', 'motion'] as const;

type Cache = { templates: Record<string, { hash: string; tags: string[] }>; briefs: Record<string, unknown> };
const load = async (): Promise<Cache> => {
  try { const j = JSON.parse(await readFile(FILE, 'utf8')); return { templates: j.templates ?? {}, briefs: j.briefs ?? {} }; } catch { return { templates: {}, briefs: {} }; }
};
const save = async (c: Cache) => {
  await mkdir(dirname(FILE), { recursive: true });
  await writeFile(`${FILE}.tmp`, JSON.stringify(c, null, 1));
  await rename(`${FILE}.tmp`, FILE);
};
const sha = (x: unknown) => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex').slice(0, 16);

export type TemplateIn = { slug: string; name: string; words: string; facts: Facts };

const summary = (f: Facts) => `${f.family}, ${f.w}x${f.h}; ${f.products} product rows; picture slots: ${f.photos} photo, ${f.cutouts} cut-out, ${f.cards} card`
  + `${f.gifs ? `; ${f.gifs} GIF` : ''} (shapes: ${[...new Set(f.pictures.filter(p => p.wants !== 'thumb').map(p => p.shape))].join('/') || 'none'}); `
  + `headline room ${f.copy.find(c => c.role === 'headline')?.room ?? '-'} chars`;

const PROMPT = (rows: string[], withImages: boolean) => `You are tagging the designer-made templates of a marketing tool by CONCEPT -- the mood and use each one was drawn for -- so a brief can be matched to its nearest one.
For each template below choose 2 to 4 tags, ONLY from: ${TAGS.join(', ')}.
Meaning: launch = introducing one new thing; new-arrivals = a run of new products; lifestyle-led = big people/scenery photography carries it; product-led = product shots carry it; single-product / multi-product / collection (4+ products or a grid); technical = features and specs explained; sale = discounts, percentages, deals; brand-story = heritage / the brand's world; seasonal = a season or holiday; editorial = long-form words; motion = built around an animated (GIF) picture.
Judge by what the words and the structure say the template is FOR, not by the lorem or brand placeholder in it.
${withImages ? 'Each template has a thumbnail: open it with the Read tool.\n' : ''}
${rows.join('\n\n')}

Reply with ONLY JSON: {"templates":{"<slug>":["tag","tag"], …}} -- every slug.`;

/** Each template's concept tags: from the cache, else read now (one call for everything unread). */
export async function conceptsFor(templates: TemplateIn[], opts: { images?: boolean } = {}):
    Promise<{ tags: Record<string, string[]>; calls: number; failed?: string }> {
  const cache = await load(), out: Record<string, string[]> = {};
  const todo: TemplateIn[] = [];
  for (const t of templates) {
    const known = cache.templates[t.slug];
    if (known && known.hash === sha(t.facts)) out[t.slug] = known.tags; else todo.push(t);
  }
  if (!todo.length) return { tags: out, calls: 0 };
  const dir = await mkdtemp(join(tmpdir(), 'concepts-'));
  try {
    const rows: string[] = [];
    for (const [i, t] of todo.entries()) {
      let thumb = '';
      const png = join(PUBLIC, 'figma-model', t.slug, 'figma.png');
      if (opts.images && existsSync(png)) {
        thumb = join(dir, `${i + 1}.png`);
        try { await run('sips', ['-Z', '1400', '-s', 'format', 'png', png, '--out', thumb], { timeout: 60_000 }); } catch { thumb = ''; }
      }
      rows.push(`${i + 1}. slug: ${t.slug}\n   name: ${t.name}\n   structure: ${summary(t.facts)}\n   words: ${t.words.slice(0, 1500)}${thumb ? `\n   thumbnail: ${thumb}` : ''}`);
    }
    const r = await ask(PROMPT(rows, !!opts.images), opts.images ? 'Read' : '', todo.length + 4, 600_000);
    const said = r.ok ? firstJson<{ templates: Record<string, string[]> }>(r.text) : null;
    if (!said?.templates) return { tags: out, calls: 1, failed: r.ok ? 'Claude replied without the tags' : r.error };
    for (const t of todo) {
      const tags = (said.templates[t.slug] ?? []).filter(x => (TAGS as readonly string[]).includes(x));
      if (!tags.length) continue;
      cache.templates[t.slug] = { hash: sha(t.facts), tags };
      out[t.slug] = tags;
    }
    await save(cache);
    return { tags: out, calls: 1 };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

/** A brief's content (content.ts), read once per brief text and kept. */
export async function contentCached(brief: string): Promise<{ content?: Record<string, unknown>; calls: number; error?: string }> {
  // Keyed by the form's version too: a brief read with an older form is read again.
  const cache = await load(), key = sha(`v${CONTENT_VERSION}|${brief}`);
  if (cache.briefs[key]) return { content: cache.briefs[key] as Record<string, unknown>, calls: 0 };
  // Once more on a failure (a run that ends without the form happens now and then, more with several at once): only
  // after two does Create fall back to reading the brief by its labels.
  let r = await briefContent(brief), calls = 1;
  if (!r.content) { console.error(`Brief reading failed (${r.error}); trying once more`); r = await briefContent(brief); calls = 2; }
  if (!r.content) console.error(`Brief reading failed again (${r.error}): the brief is read by its labels`);
  if (!r.content) return { error: r.error, calls };
  cache.briefs[key] = r.content;
  await save(cache);
  return { content: r.content, calls };
}
