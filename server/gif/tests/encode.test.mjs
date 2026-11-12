import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { encodeGif, inspectGif } from '../encode.mjs';
import { png, delays, skipFfmpeg } from './support.mjs';

/** A 96x96 gradient with an optional solid block, an optional clear corner, optional noise. */
const frame = ({ block, shift = 0, clear, noise } = {}) => {
  let v = 1;
  return png(96, 96, (x, y) => {
    if (clear && x < 20 && y < 20) return [0, 0, 0, 0];
    if (block && x >= 10 && x < 30 && y >= 10 && y < 30) return [250, 40, 40, 255];
    if (noise) { v = (v * 16807) % 2147483647; return [v & 255, (v >> 8) & 255, (v >> 16) & 255, 255]; }
    return [(x * 2 + shift) % 256, y * 2, 120, 255];
  });
};
const A = frame(), B = frame({ block: true });
const f = (buf, delayCs = 10) => ({ png: buf, delayCs });
const opts = { skip: skipFfmpeg };

test('header, size, loop block and frame count come out right', opts, () => {
  const info = inspectGif(encodeGif([f(A), f(B), f(A)]));
  assert.equal(info.header, 'GIF89a');
  assert.equal(info.width, 96); assert.equal(info.height, 96);
  assert.equal(info.loops, true);
  assert.equal(info.frames, 3);
});

test('loop:false writes no loop block', opts, () => {
  assert.equal(inspectGif(encodeGif([f(A), f(B)], { loop: false })).loops, false);
});

test('an unchanged frame costs almost nothing; a changed one does not', opts, () => {
  const still = inspectGif(encodeGif([f(A), f(A)])).bytes;
  const one = inspectGif(encodeGif([f(A)])).bytes;
  assert.ok(still - one < 200, `unchanged frame added ${still - one} bytes`);
  const moved = inspectGif(encodeGif([f(A), f(B)])).bytes;
  assert.ok(moved - one > still - one, 'a changed block should cost more than an unchanged frame');
});

test('a changed sequence is bigger than a still one', opts, () => {
  assert.ok(encodeGif([f(A), f(B), f(A)]).length > encodeGif([f(A), f(A), f(A)]).length);
});

test('frames must agree on size', () => {
  assert.throws(() => encodeGif([f(A), f(png(10, 10, () => [0, 0, 0, 255]))]), /expected 96x96/);
});

test('no frames is an error', () => {
  assert.throws(() => encodeGif([]), /no frames/);
});

test('the ffmpeg to run is a parameter, and a missing one says so', () => {
  assert.throws(() => encodeGif([f(A)], { ffmpeg: '/nonexistent/ffmpeg' }), /cannot run ffmpeg \(\/nonexistent\/ffmpeg\)/);
});

test('dither changes the pixels of a gradient but still lets a still frame diff away', opts, () => {
  const plain = encodeGif([f(A), f(A)]), dith = encodeGif([f(A), f(A)], { dither: true });
  assert.notDeepEqual(plain, dith);
  const one = inspectGif(encodeGif([f(A)], { dither: true })).bytes, two = inspectGif(dith).bytes;
  assert.ok(two < one * 1.05, `a repeated dithered frame should cost almost nothing (${one} -> ${two})`);
});

test('the frame count is read from the GIF structure, not guessed from bytes', opts, () => {
  const frames = Array.from({ length: 6 }, () => f(frame({ noise: true })));
  assert.equal(inspectGif(encodeGif(frames, { dither: true })).frames, 6);
});

test('each frame keeps its own delay', opts, () => {
  assert.deepEqual(delays(encodeGif([f(A, 10), f(B, 20), f(A, 30)])), [0.1, 0.2, 0.3]);
});

test('transparent: a clear pixel stays clear and a solid one stays solid', opts, () => {
  const gif = encodeGif([f(frame({ clear: true })), f(frame({ clear: true, block: true }))], { transparent: true });
  const out = spawnSync('ffmpeg', ['-v', 'error', '-i', '-', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { input: gif, maxBuffer: 1 << 24 });
  const alphaAt = (x, y) => out.stdout[(y * 96 + x) * 4 + 3];
  assert.equal(alphaAt(5, 5), 0);
  assert.equal(alphaAt(50, 50), 255);
});
