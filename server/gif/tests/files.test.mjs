// Stored pictures: what the keyed cut-outs are kept as, how a recipe finds them, and a GIF drawn
// from one. The data dir is set before the app's modules load (they read it once).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const data = mkdtempSync(join(tmpdir(), 'gif-files-'));
process.env.SAC_STUDIO_DATA_DIR = data;
const { storeFile, fileFor, hasAlpha, storedFile } = await import('../files.ts');
const { png, ASSETS, delays, skipRender } = await import('./support.mjs');
const { renderGif } = await import('../index.ts');
const { openPage } = await import('../../shot.ts');
const { keyPixels } = await import('../../../src/gif/key.ts');
const { inspectGif } = await import('../encode.mjs');
test.after(() => rmSync(data, { recursive: true, force: true }));

const solid = (w, h, c) => png(w, h, () => [...c, 255]);

test('a PNG is kept under its content hash, once, and found again by its src', () => {
  const bytes = solid(8, 8, [10, 20, 30]);
  const a = storeFile(bytes), b = storeFile(bytes);
  assert.deepEqual(a, b);
  assert.match(a.src, /^\/api\/gif\/file\/[0-9a-f]{16}\.png$/);
  assert.deepEqual(readFileSync(fileFor(a.src)), bytes);
  assert.notEqual(storeFile(solid(8, 8, [11, 20, 30])).src, a.src);
});

test('a JPEG is kept as a .jpg; anything else is refused by its bytes, not its name', () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
  assert.match(storeFile(jpeg).src, /\.jpg$/);
  assert.throws(() => storeFile(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), /only PNG and JPEG pictures/);
  assert.throws(() => storeFile(Buffer.alloc(0)), TypeError);
});

test('a video is kept as .mp4, .mov or .webm by its bytes; nothing is refused for its size', () => {
  const iso = brand => Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftyp' + brand, 'latin1'), Buffer.alloc(64)]);
  assert.match(storeFile(iso('isom')).src, /\.mp4$/);
  assert.match(storeFile(iso('qt  ')).src, /\.mov$/);
  assert.match(storeFile(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64)])).src, /\.webm$/);
  const big = Buffer.alloc(21 * 1024 * 1024);
  assert.match(storeFile(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), big])).src, /\.jpg$/);
  assert.match(storeFile(Buffer.concat([iso('isom'), big])).src, /\.mp4$/);
});

test('only names this module made are served, and a src cannot climb out of the photo folder', () => {
  assert.equal(storedFile('../../etc/passwd'), null);
  assert.equal(storedFile('0123456789abcdef.png'), null, 'well-formed but never stored');
  assert.throws(() => fileFor('/api/gif/file/..%2f..%2fx.png'), /no stored picture/);
  assert.throws(() => fileFor('/photos/../../server/index.ts'), /not a library photo/);
  assert.match(fileFor('/photos/brand-04.jpg'), /public\/photos\/brand-04\.jpg$/);
  assert.equal(fileFor('/tmp/slide-1.png'), '/tmp/slide-1.png', 'a path the route made itself passes through');
});

test('hasAlpha reads the PNG header: RGBA yes (the flat case is in render.test.mjs)', () => {
  const file = fileFor(storeFile(solid(8, 8, [1, 2, 3])).src);
  assert.equal(hasAlpha(file), true, 'RGBA');
});

test('a keyed product and a plain photo make a two-frame GIF at the slot\'s size', { skip: skipRender, timeout: 120000 }, async () => {
  const w = 300, h = 200;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    px.set((((x - 150) / 70) ** 2 + ((y - 100) / 40) ** 2 <= 1 ? [20, 20, 30, 255] : [255, 255, 255, 255]), (y * w + x) * 4);
  const k = keyPixels(px, w, h);
  const keyed = storeFile(png(k.w, k.h, (x, y) => [...k.data.subarray((y * k.w + x) * 4, (y * k.w + x) * 4 + 4)]));
  const recipe = {
    name: 'slot', dither: false, canvas: { w: 400, h: 300, background: { type: 'color', value: '#ffffff' } },
    form: 'frame', slot: { x: 0, y: 0, w: 400, h: 300 },
    images: [{ src: keyed.src, background: 'cutout', shadow: 'drop', fit: 'contain' },
             { src: storeFile(solid(64, 64, [200, 60, 60])).src, background: 'retain' }],
    motion: { transition: 'cut', hold: 1.2, move: 0, loop: true },
  };
  const { gif } = await renderGif(recipe, { page: openPage, files: fileFor, assets: ASSETS, ffmpeg: 'ffmpeg' });
  const info = inspectGif(gif);
  assert.deepEqual([info.width, info.height, info.frames, info.loops], [400, 300, 2, true]);
  assert.deepEqual(delays(gif).map(d => Math.round(d * 10) / 10), [1.2, 1.2]);
  assert.ok(existsSync(join(data, 'gif-cache')));
});
