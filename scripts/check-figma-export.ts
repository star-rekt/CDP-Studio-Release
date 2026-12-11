import assert from 'node:assert/strict';
import { bundledImage, figmaDocument } from '../server/export.ts';
import { createRequire } from 'node:module';

const paths = [
  '/reference/flash-hero-photo.png',
  '/photos/hike-07.jpg',
  '/logos/sac-logo.png',
  '/graphics/circle-1.svg',
  // A compiled template's own board image (a CDP board's).
  '/figma-assets/cdp-campaigns/01d160fb8ee193b94b5932c14648050a17be45ea.png',
];
const layers = paths.map(src => bundledImage({ type: 'image', src }));
assert.deepEqual(layers.map(l => l.src), paths.map(src => `media${src}`));

const brief = { build: [{ frame: '01-smoke', assetId: 'smoke', width: 1080,
  height: 1080, layers }] };
const doc = await figmaDocument('smoke', 'Smoke', 'test', [], 'http://localhost:5178', brief);
const variants = doc.variants as { id: string; layers: { src: string }[] }[];
const assets = doc.assets as Record<string, string>;
const vectors = doc.vectors as Record<string, string>;
assert.deepEqual(variants.map(v => v.id), ['smoke']);
for (const layer of layers) {
  const src = layer.src as string;
  assert.ok(assets[src] || vectors[src], `${src} was not embedded`);
}
assert.equal(Object.keys(assets).length + Object.keys(vectors).length, paths.length);

await assert.rejects(figmaDocument('smoke', 'Smoke', 'test', [], 'http://localhost:5178',
  { build: [{ ...brief.build[0], layers: [{ type: 'image', src: 'media/reference/not-here.png' }] }] }),
  /Export image not found/);

// Figma takes only PNG, JPEG and GIF in RGB ("Image type is unsupported"): a CMYK JPEG (a brief's print logo), a WebP
// and a 16-bit PNG each go as an 8-bit sRGB JPEG or PNG.
const sharp = createRequire(import.meta.url)('sharp') as typeof import('sharp');
const base = () => sharp({ create: { width: 40, height: 20, channels: 3, background: { r: 200, g: 30, b: 40 } } });
const odd = {
  cmyk: await base().toColourspace('cmyk').jpeg().toBuffer(),
  webp: await base().webp().toBuffer(),
  png16: await base().toColourspace('rgb16').png().toBuffer(),
};
assert.equal((await sharp(odd.cmyk).metadata()).space, 'cmyk');
assert.equal((await sharp(odd.png16).metadata()).depth, 'ushort');
const mime = { cmyk: 'image/jpeg', webp: 'image/webp', png16: 'image/png' } as const;
const oddDoc = await figmaDocument('smoke', 'Smoke', 'test', [], 'http://localhost:5178', { build: [{ ...brief.build[0],
  layers: Object.entries(odd).map(([k, b]) => ({ type: 'image', src: `data:${mime[k as keyof typeof mime]};base64,${b.toString('base64')}` })) }] });
const sent = Object.values(oddDoc.assets as Record<string, string>);
assert.equal(sent.length, 3);
for (const b64 of sent) {
  const m = await sharp(Buffer.from(b64, 'base64')).metadata();
  assert.ok(['png', 'jpeg'].includes(m.format!) && m.space === 'srgb' && m.depth === 'uchar', `sent as ${m.format} ${m.space} ${m.depth}`);
}
console.log('Figma export: one frame, exact used media, missing media fails; CMYK, WebP and 16-bit pictures sent as sRGB');
