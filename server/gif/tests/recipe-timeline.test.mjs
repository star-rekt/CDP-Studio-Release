import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, framesFor } from '../validate.mjs';
import { stateAt, schedule, durationOf, totalCs, EASE } from '../timeline.mjs';

const img = src => ({ src });
const goggles = () => ({
  name: 'goggles', canvas: { w: 800, h: 1050 }, form: 'frame',
  slot: { x: 153, y: 380, w: 494, h: 494 },
  images: [1, 2, 3, 4, 5].map(i => img(`goggle-${i}.png`)),
  motion: { transition: 'slide', direction: 'left', hold: 1.15, move: 0.3, fps: 12.5 },
  indicator: { type: 'dots' },
});

test('defaults are filled and numbers clamped', () => {
  const r = validate({ canvas: { w: 800, h: 600 }, images: [img('a.png')],
    motion: { hold: 99, fps: 100 } });
  assert.equal(r.form, 'frame');
  assert.equal(r.motion.hold, 10);
  assert.equal(r.motion.fps, 20);
  assert.equal(r.images[0].background, 'retain');
  assert.deepEqual(r.slot, { x: 0, y: 0, w: 800, h: 600 });
});

test('a typo is an error, not a silent default', () => {
  assert.throws(() => validate({ canvas: { w: 800, h: 600 }, images: [img('a.png')],
    motion: { transtion: 'fade' } }), /motion\.transtion: unknown field/);
  assert.throws(() => validate({ canvas: { w: 800, h: 600 }, images: [img('a.png')],
    motion: { transition: 'wipe' } }), /motion\.transition: must be one of/);
});

test('a shadow on a retained photo is refused', () => {
  assert.throws(() => validate({ canvas: { w: 800, h: 600 },
    images: [{ src: 'a.png', background: 'retain', shadow: 'drop' }] }), /needs background/);
  assert.doesNotThrow(() => validate({ canvas: { w: 800, h: 600 },
    images: [{ src: 'a.png', background: 'cutout', shadow: 'drop' }] }));
});

test('swatches need one colour per image; a slot must fit the canvas', () => {
  assert.throws(() => validate({ canvas: { w: 800, h: 600 }, images: [img('a'), img('b')],
    indicator: { type: 'swatches', colors: ['#ff0000'] } }), /one colour per image/);
  assert.throws(() => validate({ canvas: { w: 800, h: 600 }, images: [img('a')],
    slot: { x: 500, y: 0, w: 400, h: 100 } }), /does not fit/);
});

test('too many frames is refused', () => {
  assert.throws(() => validate({ canvas: { w: 800, h: 600 }, images: Array.from({ length: 12 }, () => img('a')),
    motion: { move: 2, fps: 20 } }), /limit 120/);
});

test('cut has no travel time', () => {
  const r = validate({ canvas: { w: 800, h: 600 }, images: [img('a'), img('b')],
    motion: { transition: 'cut', move: 1 } });
  assert.equal(r.motion.move, 0);
  assert.equal(schedule(r).length, 2);
});

test('goggles loop: 5 holds + 4 transitions of 3 intermediates = 17 frames, 6.95 s', () => {
  const r = validate(goggles());
  assert.equal(framesFor(r), 17);
  assert.equal(schedule(r).length, 17);
  assert.ok(Math.abs(durationOf(r) - 6.95) < 1e-9);
  // Whole-centisecond rounding must not drift the loop by more than a cs.
  assert.ok(Math.abs(totalCs(r) - 695) <= 1, `total ${totalCs(r)} cs`);
});

test('every delay is a legal GIF delay (>= 2 cs)', () => {
  for (const f of schedule(validate(goggles()))) assert.ok(f.delayCs >= 2);
});

test('stateAt: hold, mid-transition, landing, wrap', () => {
  const r = validate(goggles());
  assert.deepEqual(stateAt(r, 0), { from: 0, to: 0, progress: 0, index: 0 });
  assert.deepEqual(stateAt(r, 1.0), { from: 0, to: 0, progress: 0, index: 0 });
  const mid = stateAt(r, 1.15 + 0.15);
  assert.equal(mid.from, 0); assert.equal(mid.to, 1);
  assert.ok(Math.abs(mid.progress - 0.5) < 1e-9);
  assert.equal(stateAt(r, 1.45).from, 1);                    // landed on image 1
  assert.equal(stateAt(r, durationOf(r) - 0.01).from, 4);     // last hold
  assert.deepEqual(stateAt(r, durationOf(r) + 0.01), stateAt(r, 0.01));   // wraps as a cut
});

test('every scheduled time lands in a coherent state', () => {
  const r = validate(goggles());
  for (const { t } of schedule(r)) {
    const s = stateAt(r, t);
    assert.ok(s.progress >= 0 && s.progress <= 1);
    assert.ok(s.to === s.from || s.to === s.from + 1);
  }
});

test('easeInOut is symmetric and bounded; linear is identity', () => {
  assert.equal(EASE.easeInOut(0), 0);
  assert.equal(EASE.easeInOut(1), 1);
  assert.equal(EASE.easeInOut(0.5), 0.5);
  assert.ok(EASE.easeInOut(0.25) < 0.25);
  assert.equal(EASE.linear(0.3), 0.3);
});

test('every clip gets its own moment, whatever the hold (1.2 s: 3 * 1.2 is not 3.6 in floating point)', () => {
  for (const hold of [1.2, 1.15, 0.7, 0.3, 1.1]) for (const n of [2, 3, 4, 5, 7]) {
    const r = validate({ canvas: { w: 100, h: 100 }, images: Array.from({ length: n }, (_, i) => ({ src: `${i}.png` })),
      motion: { transition: 'cut', hold } });
    assert.deepEqual(schedule(r).map(f => stateAt(r, f.t).index), Array.from({ length: n }, (_, i) => i), `hold ${hold}, ${n} clips`);
  }
});
