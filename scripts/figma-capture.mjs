// A Figma frame captured whole, for the Figma-model renderer (src/render/figma-model): its node tree
// as Figma's REST API gives it -- auto layout, constraints, fill stacks, text styles, instances --
// with its images, an SVG of every vector shape, and Figma's own render of the frame (the answer key
// a render is scored against). Nothing is interpreted here.
//
//   node scripts/figma-capture.mjs <file key> <node id> <slug>
//
// Writes src/render/figma-model/data/<slug>.json and public/figma-model/<slug>/ (img/, svg/, figma.png).
import { mkdirSync, writeFileSync, readFileSync, existsSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const [fileKey, nodeId, slug] = process.argv.slice(2);
if (!fileKey || !nodeId || !slug) { console.error('usage: figma-capture.mjs <file key> <node id> <slug>'); process.exit(2); }
const ROOT = process.cwd();
const token = (() => {
  if (process.env.FIGMA_TOKEN) return process.env.FIGMA_TOKEN.trim();
  for (const f of [join(ROOT, '.env'), join(ROOT, '..', 'SAC_Sale_Template_Automation', '.env')]) {
    if (!existsSync(f)) continue;
    const m = readFileSync(f, 'utf8').match(/^\s*FIGMA_TOKEN\s*=\s*(.+)$/m);
    if (m) return m[1].trim();
  }
  throw new Error('No Figma token (FIGMA_TOKEN in .env)');
})();
const api = async path => {
  for (let tries = 0; ; tries++) {
    const r = await fetch(`https://api.figma.com/v1/${path}`, { headers: { 'X-Figma-Token': token } });
    if (r.status === 429 && tries < 5) { await new Promise(res => setTimeout(res, 2000 * (tries + 1))); continue; }
    if (!r.ok) throw new Error(`Figma ${r.status} on ${path.split('?')[0]}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
  }
};
const download = async (url, file) => { const r = await fetch(url); if (!r.ok) throw new Error(`download ${r.status}`); writeFileSync(file, Buffer.from(await r.arrayBuffer())); return r.headers.get('content-type') ?? ''; };

const OUT = join(ROOT, 'public', 'figma-model', slug), DATA = join(ROOT, 'src', 'render', 'figma-model', 'data');
for (const d of [OUT, join(OUT, 'img'), join(OUT, 'svg'), DATA]) mkdirSync(d, { recursive: true });

const doc = (await api(`files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}&geometry=paths`)).nodes[nodeId].document;
// The vectors are drawn from their SVGs: their path data is left out.
(function strip(n) { delete n.fillGeometry; delete n.strokeGeometry; delete n.vectorNetwork; (n.children ?? []).forEach(strip); })(doc);

// What has to be fetched: the image fills' bitmaps, and every vector shape as Figma draws it.
const refs = new Set(), vectors = [];
const VECTOR = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'LINE', 'REGULAR_POLYGON']);
(function walk(n) {
  for (const p of [...(n.fills ?? []), ...(n.strokes ?? [])]) if (p.type === 'IMAGE' && p.imageRef) refs.add(p.imageRef);
  if (VECTOR.has(n.type) && n.visible !== false) vectors.push(n.id);
  // A vector's insides are drawn by its SVG.
  if (!VECTOR.has(n.type)) (n.children ?? []).forEach(walk);
})(doc);

const images = (await api(`files/${fileKey}/images`)).meta.images;
const imageFiles = {};
for (const ref of refs) {
  if (!images[ref]) { console.warn(`  image ${ref}: Figma gave no url`); continue; }
  const tmp = join(OUT, 'img', ref);
  const type = await download(images[ref], tmp);
  const ext = /png/.test(type) ? 'png' : /gif/.test(type) ? 'gif' : 'jpg';
  renameSync(tmp, `${tmp}.${ext}`);
  // Kept at most 2400 px on its long side (twice the widest frame), as the lab keeps its images.
  if (ext !== 'gif') execFileSync('sips', ['-Z', '2400', `${tmp}.${ext}`], { stdio: 'ignore' });
  imageFiles[ref] = `/figma-model/${slug}/img/${ref}.${ext}`;
}
const svgFiles = {};
for (let i = 0; i < vectors.length; i += 80) {
  const batch = vectors.slice(i, i + 80);
  const urls = (await api(`images/${fileKey}?ids=${batch.map(encodeURIComponent).join(',')}&format=svg&svg_include_id=false&svg_outline_text=true`)).images;
  for (const id of batch) {
    if (!urls[id]) continue;
    const name = id.replace(/[^\w-]/g, '_') + '.svg';
    await download(urls[id], join(OUT, 'svg', name));
    svgFiles[id] = `/figma-model/${slug}/svg/${name}`;
  }
}
// The answer key: Figma's own render of the frame, at 1x.
const key = (await api(`images/${fileKey}?ids=${encodeURIComponent(nodeId)}&format=png&scale=1`)).images[nodeId];
await download(key, join(OUT, 'figma.png'));

writeFileSync(join(DATA, `${slug}.json`), JSON.stringify({ fileKey, nodeId, slug, images: imageFiles, svgs: svgFiles, document: doc }));
console.log(`${slug}: ${refs.size} images, ${vectors.length} vectors, frame ${Math.round(doc.absoluteBoundingBox.width)}x${Math.round(doc.absoluteBoundingBox.height)}`);
