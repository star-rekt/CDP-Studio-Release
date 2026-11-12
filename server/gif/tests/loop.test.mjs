// The shared timeline of GIFs that each loop on their own: pure, no Chrome and no ffmpeg.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAP, cycles, loopLength, moments } from '../loop.mjs';
import { schedule, durationOf } from '../timeline.mjs';
import { toRecipe } from '../../../src/gif/recipe.ts';
import { validate } from '../validate.mjs';

/** A cut GIF of n pictures: n holds of `hold` seconds. */
const cuts = (n, hold) => validate(toRecipe({ images: Array.from({ length: n }, (_, i) => ({ src: `/photos/p${i}.jpg` })),
  motion: { transition: 'cut', hold, move: 0 } }, { w: 100, h: 100 }));
const loopOf = r => ({ duration: durationOf(r), times: schedule(r).map(f => f.t) });
const sum = ms => ms.reduce((a, m) => a + m.delayCs, 0);

test('loops of 2.4 s and 3.0 s share 12.0 s', () => {
  assert.deepEqual(loopLength([2.4, 3.0]), { seconds: 12, capped: false });
  assert.deepEqual(loopLength([3.6]), { seconds: 3.6, capped: false });
  assert.deepEqual(loopLength([2.8, 2.8]), { seconds: 2.8, capped: false });
  assert.deepEqual(loopLength([]), { seconds: 0, capped: false });
});

test('durations are taken to 0.01 s, so float noise does not make a huge common multiple', () => {
  assert.deepEqual(loopLength([1.2 * 3, 3.6000000000000005]), { seconds: 3.6, capped: false });
  assert.equal(loopLength([2.4, 3.0000000001]).seconds, 12);
});

test('past 30 s the length is twice the longest loop, and it says so', () => {
  assert.equal(CAP, 30);
  assert.deepEqual(loopLength([7, 11]), { seconds: 22, capped: true });
  assert.deepEqual(loopLength([2.4, 3.0, 7]), { seconds: 14, capped: true });
  // Exactly at the cap is not past it.
  assert.deepEqual(loopLength([6, 10]), { seconds: 30, capped: false });
});

test('a loop starts ceil(length / duration) times', () => {
  assert.equal(cycles(2.4, 12), 5);
  assert.equal(cycles(3, 12), 4);
  assert.equal(cycles(14, 14), 1);
  assert.equal(cycles(14, 22), 2);
  assert.equal(cycles(5, 3), 1);
});

test('moments from both loops, repeated across 12.0 s, delays summing to 12.0', () => {
  const a = cuts(2, 1.2), b = cuts(2, 1.5);
  const ms = moments([loopOf(a), loopOf(b)], 12);
  const times = ms.map(m => m.t);
  for (const t of [0, 1.2, 2.4, 3.6, 10.8, 1.5, 3, 4.5, 10.5]) assert.ok(times.includes(t), `has ${t}`);
  assert.equal(times.length, new Set(times).size, 'merged: no moment twice');
  assert.deepEqual(times, [...times].sort((p, q) => p - q));
  assert.ok(times.every(t => t >= 0 && t < 12));
  assert.equal(sum(ms), 1200);
  // 0, 1.2, 1.5, 2.4, 3.0, 3.6, 4.5, 4.8 ...: the delay is the gap to the next moment.
  assert.deepEqual(ms.slice(0, 6).map(m => m.delayCs), [120, 30, 90, 60, 60, 90]);
});

test('every delay is at least 2 cs and the rounding is carried, so the total stays true', () => {
  const ms = moments([{ duration: 1, times: [0, 0.004, 0.5] }, { duration: 1, times: [0.503] }], 3);
  assert.ok(ms.every(m => m.delayCs >= 2));
  assert.ok(Math.abs(sum(ms) - 300) <= 2, String(sum(ms)));
});

test('one loop on its own is its own schedule, delays and all', () => {
  const r = cuts(3, 1.2);
  assert.deepEqual(moments([loopOf(r)], 3.6), schedule(r));
});
