import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, framesFor } from '../validate.mjs';
import { stateAt, schedule, durationOf, holdOf, startOf, clipElapsed, totalCs } from '../timeline.mjs';
import { motionTracks } from '../../../src/gif/motion.ts';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const mixed = () => validate({
  canvas: { w: 800, h: 600 },
  images: [{ src: 'a.mp4', hold: 2 }, { src: 'b.png' }, { src: 'c.mp4', hold: 3 }],
  motion: { transition: 'push', direction: 'left', hold: 1.2, move: 0.3, fps: 10 },
});

test('a cell has its own hold, and the shared one when it has none', () => {
  const r = mixed();
  assert.deepEqual([0, 1, 2].map(i => holdOf(r, i)), [2, 1.2, 3]);
  assert.equal(r.images[1].hold, undefined);
  [0, 2.3, 3.8].forEach((t, i) => near(startOf(r, i), t));
  near(durationOf(r), 6.8);
});

test('a hold outside the limits is clamped, and a typo is refused', () => {
  assert.equal(validate({ canvas: { w: 8, h: 8 }, images: [{ src: 'a.png', hold: 99 }] }).images[0].hold, 10);
  assert.throws(() => validate({ canvas: { w: 8, h: 8 }, images: [{ src: 'a.png', holds: 2 }] }), /unknown field/);
});

test('stateAt follows the cells\' own holds', () => {
  const r = mixed();
  assert.deepEqual(stateAt(r, 1.0), { from: 0, to: 0, progress: 0, index: 0 });
  const mid = stateAt(r, 2.15);
  assert.equal(mid.from, 0); assert.equal(mid.to, 1); near(mid.progress, 0.5);
  assert.deepEqual(stateAt(r, 2.4), { from: 1, to: 1, progress: 0, index: 1 });
  assert.deepEqual(stateAt(r, 3.8), { from: 2, to: 2, progress: 0, index: 2 });
  assert.deepEqual(stateAt(r, 6.5), { from: 2, to: 2, progress: 0, index: 2 });
  assert.deepEqual(stateAt(r, 6.8 + 1.0), { from: 0, to: 0, progress: 0, index: 0 });
});

test('clipElapsed counts from the start of the cell\'s own hold', () => {
  const r = mixed();
  near(clipElapsed(r, 2, 4.0), 0.2);
  assert.equal(clipElapsed(r, 2, 3.0), 0);
});

test('the video schedule is every 1/fps over the new duration', () => {
  const r = mixed(), s = schedule(r);
  assert.equal(s.length, 68);
  assert.equal(framesFor(r), 68);
  assert.equal(totalCs(r), 680);
});

test('a still schedule gives one frame per hold with its own delay, and sums to the duration', () => {
  const r = validate({
    canvas: { w: 800, h: 600 },
    images: [{ src: 'a.png', hold: 2 }, { src: 'b.png' }, { src: 'c.png', hold: 3 }],
    motion: { transition: 'push', hold: 1.2, move: 0.3, fps: 10 },
  });
  const s = schedule(r);
  assert.equal(totalCs(r), Math.round(durationOf(r) * 100));
  assert.equal(s.length, framesFor(r));
  assert.deepEqual([s[0].t, s[3].t, s[6].t].map(t => Math.round(t * 100) / 100), [0, 2.3, 3.8]);
  assert.equal(s[0].delayCs, 210); // the 2 s hold plus the first tween interval
  assert.equal(s[6].delayCs, 300);
});

test('motionTracks arrives at each cell\'s own hold', () => {
  const r = mixed(), m = motionTracks(r);
  assert.equal(m.duration, 6.8);
  const arrive = i => m.frames[i].tracks.find(t => t.field === 'TRANSLATION_X').keyframes.find(k => k.value === 0 && k.t > 0).t;
  near(arrive(1) - 0.3, 2.0);
  near(arrive(2) - 0.3, 3.5);
  const first = (i, field) => m.frames[i].tracks.find(t => t.field === field).keyframes;
  assert.equal(first(2, 'OPACITY')[1].t, 3.5);
});

test('a recipe without hold is as before', () => {
  const r = validate({ canvas: { w: 800, h: 600 }, images: [{ src: 'a.png' }, { src: 'b.png' }, { src: 'c.png' }],
    motion: { hold: 1.2, move: 0.3 } });
  assert.ok(r.images.every(i => !('hold' in i)));
  near(durationOf(r), 3 * 1.2 + 2 * 0.3);
  [0, 1.5, 3.0].forEach((t, i) => near(startOf(r, i), t));
});
