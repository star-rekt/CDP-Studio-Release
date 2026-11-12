/** What the gif tests share: a PNG writer (so the app needs no image library),
 *  the Chrome and ffmpeg checks (the tests skip, not fail, without them), and
 *  ffmpeg's own reading of a GIF's frames and delays. */
import { spawnSync } from 'node:child_process';
import { crc32, deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chrome, openPage } from '../../shot.ts';
import { renderGif } from '../index.ts';

export const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FIXTURES = join(ASSETS, 'fixtures');

const has = cmd => spawnSync(cmd, ['-version']).status === 0;
export const skipChrome = chrome() ? false : 'no Chrome on this machine';
export const skipFfmpeg = has('ffmpeg') && has('ffprobe') ? false : 'no ffmpeg/ffprobe on PATH';
export const skipRender = skipChrome || skipFfmpeg;

/** An RGBA PNG, one `pixel(x, y) -> [r, g, b, a]` at a time. */
export function png(width, height, pixel) {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * (width * 4 + 1) + 1 + x * 4;
    pixel(x, y).forEach((v, k) => { rows[at + k] = v; });
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head),
    chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** One hash per frame, as ffmpeg decodes the GIF: equal hashes, equal pictures. */
export const frameHashes = gif =>
  spawnSync('ffmpeg', ['-v', 'error', '-i', '-', '-f', 'framemd5', '-'], { input: gif, encoding: 'utf8', maxBuffer: 1 << 26 })
    .stdout.split('\n').filter(l => l && !l.startsWith('#')).map(l => l.split(',').pop().trim());

/** The GIF's decoded frames as RGB bytes, one Buffer per frame. */
export function rawFrames(gif, w, h) {
  const all = spawnSync('ffmpeg', ['-v', 'error', '-i', '-', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { input: gif, maxBuffer: 1 << 28 }).stdout;
  const size = w * h * 3;
  return Array.from({ length: all.length / size }, (_, i) => all.subarray(i * size, (i + 1) * size));
}

/** Mean absolute difference per byte between two frames (0 to 255). The GIF has
 *  one palette for all its frames, so a change in one place nudges colours
 *  everywhere: compare with a tolerance, not for equality. */
export function meanDiff(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

/** Each frame's delay in seconds, as ffprobe reads it. */
export const delays = gif =>
  spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'packet=duration_time', '-of', 'csv=p=0', '-i', 'pipe:0'],
    { input: gif, encoding: 'utf8' }).stdout.trim().split('\n').map(Number);

/** renderGif the way the app calls it: its own page helper, files under `dir`. */
export const render = (recipe, dir = FIXTURES) =>
  renderGif(recipe, { page: openPage, files: src => join(dir, src), assets: ASSETS, ffmpeg: 'ffmpeg' });
