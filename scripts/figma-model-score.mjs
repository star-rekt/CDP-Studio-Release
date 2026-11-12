// A captured Figma frame, drawn by the Figma-model renderer (?model=<slug>), scored against Figma's own
// render with the template lab's scorer -- the same number the lab reports for its frames. Writes
// ours.png, the side-by-side compare.png and heat.png into public/figma-model/<slug>/score/.
//
//   node scripts/figma-model-score.mjs <slug> [studio origin]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { openPage, SETTLED } from '../server/shot.ts';

const [slug, origin = 'http://localhost:5188'] = process.argv.slice(2);
const LAB = join(process.cwd(), '..', 'SAC_Sale_Template_Automation', 'template-lab');
const { PNG } = await import(join(LAB, 'node_modules', 'pngjs', 'lib', 'png.js'));
const { score } = await import(join(LAB, 'lib.mjs'));
const dir = join(process.cwd(), 'public', 'figma-model', slug), out = join(dir, 'score');
mkdirSync(out, { recursive: true });

const figma = PNG.sync.read(readFileSync(join(dir, 'figma.png')));
const page = await openPage(`${origin}/?model=${encodeURIComponent(slug)}`, figma.width, figma.height);
let drawn;
try {
  const m = await page.eval(SETTLED, { ms: 60_000, what: 'the model page never finished rendering' });
  if (m?.failed) throw new Error(m.failed);
  drawn = { w: Math.round(m?.w ?? figma.width), h: Math.round(m?.h ?? figma.height) };
  writeFileSync(join(out, 'ours-full.png'), await page.screenshot({ clip: { x: 0, y: 0, width: drawn.w, height: drawn.h, scale: 1 }, ms: 60_000, what: 'no screenshot' }));
} finally { await page.close(); }

// Scored at Figma's size (ours cropped or padded to it); a different height is reported, not hidden.
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(out, 'ours-full.png'), '-vf', `pad=${figma.width}:max(ih\\,${figma.height}):0:0:white,crop=${figma.width}:${figma.height}:0:0`, join(out, 'ours.png')]);
const ours = PNG.sync.read(readFileSync(join(out, 'ours.png')));
const s = score(ours, figma, {});
writeFileSync(join(out, 'heat.png'), PNG.sync.write(s.heat));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(out, 'ours.png'), '-i', join(dir, 'figma.png'), '-filter_complex', '[0][1]hstack', join(out, 'compare.png')]);
console.log(`${slug}: ${s.accuracy}% match to Figma's render (drawn ${drawn.w}x${drawn.h}, Figma ${figma.width}x${figma.height})`);
console.log(`files: ${join(out, 'compare.png')} (ours | Figma), ${join(out, 'heat.png')}`);
