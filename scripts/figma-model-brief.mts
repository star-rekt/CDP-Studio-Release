/** A brief rendered into a captured Figma frame: its content (one Claude call, verbatim), its files (read
 *  once, cached), assembled by the frame's own structure (src/render/figma-model/assemble.ts), drawn by
 *  the Figma-model renderer, and checked in the page: copy over a product picture, text spilling out of
 *  its box. Writes public/figma-model/<slug>/runs/<run>.json and <run>.png, <run>-compare.png (the brief |
 *  the untouched template).
 *
 *    node scripts/vite-run.mjs scripts/figma-model-brief.mts <slug> <session> <run> [origin]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { assembleModel, type File } from '../src/render/figma-model/assemble.ts';
import { checkContent, type Content } from '../src/model/briefContent.ts';
import type { Captured } from '../src/render/figma-model/FigmaModel.tsx';
import type { FileRead, Sheet } from '../src/sheet/types.ts';
import { openPage, SETTLED } from '../server/shot.ts';
import { reviewInPage, reviewFromAssembly, scoreOf, type Flag } from '../src/render/figma-model/review.ts';

const [slug, session, run, origin = 'http://localhost:5188'] = process.argv.slice(2);
const ROOT = process.cwd(), DIR = join(ROOT, 'public', 'figma-model', slug);
const data = JSON.parse(readFileSync(join(ROOT, 'src', 'render', 'figma-model', 'data', `${slug}.json`), 'utf8')) as Captured;
const sheet = JSON.parse(readFileSync(join(ROOT, 'data', 'sessions', `${session}.json`), 'utf8')) as Sheet;
const lib = JSON.parse(readFileSync(join(ROOT, 'data', 'media-library.json'), 'utf8'));
const library = (Array.isArray(lib) ? lib : lib.items) as { id: string; file: string; name: string }[];
const post = async <T,>(path: string, body: unknown): Promise<T> => {
  const r = await fetch(origin + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error ?? r.status); return j as T;
};
const mine = library.filter(m => (sheet.media ?? []).includes(m.id));
let t = Date.now();
const u = await post<{ reads: FileRead[] }>('/ai/understand', { files: mine.map(m => ({ id: m.id, file: m.file, name: m.name })), products: [] });
console.log(`files: ${u.reads.length} read in ${((Date.now() - t) / 1000).toFixed(1)}s`);
t = Date.now();
const raw = (await post<{ content: Content }>('/ai/content', { brief: sheet.brief.text })).content;
const { content, dropped } = checkContent({ ...raw, products: (raw.products ?? []).filter(p => p?.name), motion: !!raw.motion }, sheet.brief.text);
console.log(`content: ${((Date.now() - t) / 1000).toFixed(1)}s; ${content.products.length} products${dropped.length ? `; dropped (not in the brief): ${dropped.join(' | ')}` : ''}`);
const reads = Object.fromEntries(u.reads.map(r => [r.id, r]));
const files: File[] = mine.filter(m => reads[m.id]).map(m => ({ id: m.id, src: m.file, name: m.name, read: reads[m.id],
  catalogue: ((m as { tags?: string[] }).tags ?? []).includes('from:catalogue') }));
const a = assembleModel(data, content, files);
mkdirSync(join(DIR, 'runs'), { recursive: true });
writeFileSync(join(DIR, 'runs', `${run}.json`), JSON.stringify({ over: a.over, needs: a.needs, content, sections: a.sections }, null, 1));
console.log('sections:', a.sections.map(s => `${s.name}=${s.kind}`).join(', '));

// Drawn, and checked in the page.
const W = data.document.absoluteBoundingBox!.width;
const page = await openPage(`${origin}/?model=${encodeURIComponent(slug)}&run=${encodeURIComponent(run)}`, W, 2000);
const out = join(DIR, 'runs', `${run}.png`);
let checks: { overlaps: string[]; overflows: string[] }, measured: Flag[];
try {
  const m = await page.eval(SETTLED, { ms: 60_000, what: 'the run never finished rendering' }) as { w: number; h: number; failed?: string };
  if (m?.failed) throw new Error(m.failed);
  checks = await page.eval(`(() => {
    const r = e => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2;
    const changed = new Set(${JSON.stringify(Object.keys(a.over.text ?? {}))});
    const texts = [...document.querySelectorAll('[data-figma-text]')].filter(e => e.offsetParent && e.textContent.trim() && changed.has(e.dataset.figma));
    const pics = [...document.querySelectorAll('[data-override-image][data-fit="contain"] [data-picture]')];
    const overlaps = [];
    for (const p of pics) for (const t of texts) if (hit(r(t.firstElementChild ?? t), r(p)) && !/^shop/i.test(t.textContent.trim())) overlaps.push(t.textContent.trim().slice(0, 40));
    // Spilling out: a fixed box overflowed, or the words run past a frame that clips them.
    const clipped = t => { const b = r(t.firstElementChild ?? t); for (let p = t.parentElement; p; p = p.parentElement) { if (getComputedStyle(p).overflow === 'hidden') { const q = r(p); if (b.bottom > q.bottom + 2 || b.right > q.right + 2) return true; } } return false; };
    const overflows = texts.filter(t => (t.dataset.figmaText === 'NONE' && t.scrollHeight > t.clientHeight + 2) || clipped(t)).map(t => t.textContent.trim().slice(0, 40));
    return { overlaps, overflows };
  })()`) as typeof checks;
  measured = await page.eval(reviewInPage(Object.keys(a.over.text ?? {})), { ms: 60_000, what: 'the review never finished' }) as Flag[];
  writeFileSync(out, await page.screenshot({ clip: { x: 0, y: 0, width: m.w, height: m.h, scale: 1 }, ms: 60_000, what: 'no screenshot' }));
} finally { await page.close(); }
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', out, '-i', join(DIR, 'figma.png'), '-filter_complex',
  '[0]scale=600:-2[a];[1]scale=600:-2[b];[a]pad=1200:max(ih\\,3200):0:0:white[p];[p][b]overlay=600:0', join(DIR, 'runs', `${run}-compare.png`)]);
console.log(`checks: ${checks.overlaps.length} copy over a product picture${checks.overlaps.length ? ` (${checks.overlaps.join(' | ')})` : ''}; ${checks.overflows.length} text spilling out${checks.overflows.length ? ` (${checks.overflows.join(' | ')})` : ''}`);
console.log('needs a look:', a.needs);
const review = scoreOf([...measured, ...reviewFromAssembly(a.needs, a.over)]);
writeFileSync(join(DIR, 'runs', `${run}.review.json`), JSON.stringify(review, null, 1));
console.log(`review: ${review.score}/100${review.flags.length ? ' (needs review)' : ''}`);
for (const f of review.flags) console.log(`  ${f.word}: ${f.detail}${f.node ? ` [${f.node}]` : ''}`);
console.log(`files: ${join(DIR, 'runs', `${run}-compare.png`)} (the brief | the template), ${out}`);
