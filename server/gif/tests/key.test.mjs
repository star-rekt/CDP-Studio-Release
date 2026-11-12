// Background removal by colour key. The pixel maths (`keyPixels`) is tested in Node on decoded
// pictures; `keyOut`, the thin canvas wrapper, is run once under the app's own Chrome (`openPage`).
// Both need ffmpeg to decode a picture (skipped, not failed, without it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keyPixels } from '../../../src/gif/key.ts';
import { openPage } from '../../shot.ts';
import { png, skipChrome, skipFfmpeg } from './support.mjs';

const KEY_TS = join(dirname(fileURLToPath(import.meta.url)), '../../../src/gif/key.ts');
const GOGGLES = join(process.env.HOME, 'BC-Workspaces/SAC_Sale_Template_Automation/gif-lab/fixtures/goggles/white');
const PHOTO = join(dirname(fileURLToPath(import.meta.url)), '../../../public/photos/brand-04.jpg');
const skipGoggles = skipFfmpeg || (readable(join(GOGGLES, 'pink.png')) ? false : 'the gif-lab goggle fixtures are not on this machine');

function readable(file) { try { readFileSync(file); return true; } catch { return false; } }

/** A picture's pixels as RGBA, as ffmpeg decodes it. */
function decode(input, w, h) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', input, '-vf', `scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, String(r.stderr));
  return new Uint8ClampedArray(r.stdout);
}
const size = file => spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file], { encoding: 'utf8' })
  .stdout.trim().split('x').map(Number);
const at = (k, x, y) => k.data[(y * k.w + x) * 4 + 3];

/** A dark product (an ellipse, with a white logo in it) on a flat background of `bg`. */
function product(bg, w = 400, h = 300) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inside = ((x - 200) / 120) ** 2 + ((y - 150) / 80) ** 2 <= 1;
    const logo = x >= 170 && x < 230 && y >= 140 && y < 160;
    const c = logo ? [255, 255, 255] : inside ? [24, 26, 30] : bg;
    px.set([...c, 255], (y * w + x) * 4);
  }
  return { px, w, h };
}

test('white goggle shots: clear corners, solid middle, cropped to the product', { skip: skipGoggles }, () => {
  for (const name of ['black-orange', 'pink', 'white-blue']) {
    const file = join(GOGGLES, `${name}.png`);
    const [w, h] = size(file);
    const k = keyPixels(decode(file, w, h), w, h);
    assert.ok(k.h < h && k.w <= w, `${name} is cropped (${k.w}x${k.h} of ${w}x${h})`);
    for (const [x, y] of [[0, 0], [k.w - 1, 0], [0, k.h - 1], [k.w - 1, k.h - 1]]) assert.equal(at(k, x, y), 0, `${name} corner ${x},${y}`);
    assert.equal(at(k, (w >> 1) - k.box.x, (h >> 1) - k.box.y), 255, `${name} centre`);
  }
});

test('a white goggle on white keeps its white frame', { skip: skipGoggles }, () => {
  const file = join(GOGGLES, 'white-blue.png');
  const [w, h] = size(file);
  const k = keyPixels(decode(file, w, h), w, h);
  // The strap left of the logo is white on a white page: it is the product, reached only through the border.
  assert.equal(at(k, 830 - k.box.x, 650 - k.box.y), 255);
});

test('a white logo on a dark product stays opaque, and the background goes', () => {
  const { px, w, h } = product([255, 255, 255]);
  const k = keyPixels(px, w, h);
  assert.equal(at(k, 200 - k.box.x, 150 - k.box.y), 255, 'the logo');
  assert.equal(at(k, 200 - k.box.x, 100 - k.box.y), 255, 'the shell');
  assert.equal(at(k, 0, 0), 0);
  // 120 and 80 are the ellipse's radii; the crop is that box plus the 8 px margin.
  assert.ok(Math.abs(k.w - (240 + 16)) <= 2 && Math.abs(k.h - (160 + 16)) <= 2, `${k.w}x${k.h}`);
});

test('no white fringe: a soft edge takes the product\'s colour, not the key\'s', () => {
  const { px, w, h } = product([255, 255, 255]);
  const k = keyPixels(px, w, h, { feather: 3 });
  let soft = 0;
  for (let i = 0; i < k.w * k.h; i++) {
    const a = k.data[i * 4 + 3];
    if (a > 0 && a < 255) { soft++; assert.ok(k.data[i * 4] < 60, `edge pixel ${i} is ${k.data[i * 4]}`); }
  }
  assert.ok(soft > 100, 'there is a soft edge to check');
});

test('a grey background is keyed too, and feather 0 is a hard edge', () => {
  const { px, w, h } = product([200, 200, 200]);
  const k = keyPixels(px, w, h, { feather: 0 });
  assert.equal(at(k, 0, 0), 0);
  assert.ok([...k.data].every((v, i) => i % 4 !== 3 || v === 0 || v === 255));
});

test('a busy photo has no flat background to key', { skip: skipFfmpeg }, () => {
  const [w, h] = size(PHOTO);
  assert.throws(() => keyPixels(decode(PHOTO, w, h), w, h), /no flat background to key/);
  const noise = new Uint8ClampedArray(200 * 200 * 4).map((_, i) => i % 4 === 3 ? 255 : (i * 2654435761 >>> 24) & 255);
  assert.throws(() => keyPixels(noise, 200, 200), /no flat background to key/);
});

test('keyOut in Chrome gives the same crop as the pixel maths, as a PNG with alpha', { skip: skipChrome || skipGoggles, timeout: 60000 }, async () => {
  const file = join(GOGGLES, 'pink.png');
  const [w, h] = size(file);
  const want = keyPixels(decode(file, w, h), w, h);
  const code = stripTypeScriptTypes(readFileSync(KEY_TS, 'utf8')).replace(/^export /gm, '') + '\nwindow.keyOut = keyOut;';
  const page = await openPage(`data:text/html;charset=utf-8,${encodeURIComponent(`<script>${code}</script>`)}`, 400, 300);
  try {
    const b64 = await page.eval(`(async () => {
      const blob = await keyOut('data:image/png;base64,${readFileSync(file).toString('base64')}');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    })()`, { ms: 30_000, what: 'keyOut did not answer' });
    const out = join(process.env.TMPDIR ?? '/tmp', `keyout-${process.pid}.png`);
    (await import('node:fs')).writeFileSync(out, Buffer.from(b64, 'base64'));
    const [ow, oh] = size(out);
    assert.deepEqual([ow, oh], [want.w, want.h]);
    const got = decode(out, ow, oh);
    assert.equal(got[3], 0, 'corner is clear');
    assert.equal(got[(((oh >> 1) * ow) + (ow >> 1)) * 4 + 3], 255, 'centre is solid');
  } finally { await page.close(); }
});
