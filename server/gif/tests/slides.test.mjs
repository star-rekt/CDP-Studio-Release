// Needs Chrome and ffmpeg; skipped (not failed) on a machine without them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { slidesRecipe } from '../index.ts';
import { validate } from '../validate.mjs';
import { delays, frameHashes, render, skipRender } from './support.mjs';

/** Four distinct gradients at the size of a Figma hero slide. */
function slides(dir, n, w, h) {
  return Array.from({ length: n }, (_, i) => {
    const name = `slide-${i + 1}.png`;
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `gradients=s=${w}x${h}:c0=0x${['d1495b', '2e86ab', 'f6ae2d', '3b8b5a'][i % 4]}:c1=0x1a1a2e:seed=${i + 1}:duration=1:rate=1`,
      '-frames:v', '1', join(dir, name)]);
    assert.equal(r.status, 0, String(r.stderr));
    return name;
  });
}

test('slidesRecipe is a valid recipe: header, whole canvas, cover, cut, 1.2 s, loop', () => {
  const r = validate(slidesRecipe(['a.png', 'b.png'], { w: 600, h: 300 }));
  assert.equal(r.form, 'header');
  assert.deepEqual(r.slot, { x: 0, y: 0, w: 600, h: 300 });
  assert.deepEqual(r.canvas, { w: 600, h: 300, background: { type: 'color', value: '#ffffff' } });
  assert.ok(r.images.every(i => i.fit === 'cover' && i.background === 'retain'));
  assert.deepEqual([r.motion.transition, r.motion.hold, r.motion.move, r.motion.loop], ['cut', 1.2, 0, true]);
  assert.deepEqual(r.motion.transitions, ['cut']);
});

test('a GIF box is never clamped below a designer\'s frame', () => {
  assert.deepEqual(validate(slidesRecipe(['a.png'], { w: 1200, h: 3000 })).canvas.h, 3000);
});

test('four slides of the BC Basic hero make a four-frame, full-size, looping GIF at 1.2 s', { skip: skipRender, timeout: 180000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gif-slides-'));
  try {
    const gif = await render(slidesRecipe(slides(dir, 4, 1200, 1863), { w: 1200, h: 1863 }), dir);
    assert.equal(gif.info.frames, 4);
    assert.equal(gif.info.width, 1200); assert.equal(gif.info.height, 1863);   // never downscaled
    assert.equal(gif.info.loops, true);
    assert.deepEqual(delays(gif.gif), [1.2, 1.2, 1.2, 1.2]);
    assert.equal(new Set(frameHashes(gif.gif)).size, 4, 'each slide is its own picture');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a GIF box smaller than its slides crops them to fill it, and loop:false is honoured', { skip: skipRender, timeout: 180000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gif-slides-'));
  try {
    const gif = await render(slidesRecipe(slides(dir, 2, 800, 600), { w: 400, h: 300 }, { loop: false, hold: 0.5 }), dir);
    assert.equal(gif.info.width, 400); assert.equal(gif.info.height, 300);
    assert.equal(gif.info.loops, false);
    assert.deepEqual(delays(gif.gif), [0.5, 0.5]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
