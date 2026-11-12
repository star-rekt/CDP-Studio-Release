// Recipe -> Figma Motion keyframes: pure, so no Chrome and no ffmpeg.
import test from 'node:test';
import assert from 'node:assert/strict';
import { motionTracks } from '../../../src/gif/motion.ts';
import { toRecipe } from '../../../src/gif/recipe.ts';
import { validate } from '../validate.mjs';

const recipe = (n, motion, box = { w: 742, h: 742 }) =>
  validate(toRecipe({ images: Array.from({ length: n }, (_, i) => ({ src: `/photos/p${i}.jpg` })), motion }, box));
const track = (m, frame, field) => m.frames[frame].tracks.find(t => t.field === field);
const times = t => t.keyframes.map(k => k.t);
const values = t => t.keyframes.map(k => k.value);

test('the POC goggles: 5 images, push left, hold 1.2, move 0.3, linear, in the designers\' times', () => {
  const m = motionTracks(recipe(5, { transition: 'push', direction: 'left', hold: 1.2, move: 0.3, ease: 'linear' }));
  assert.equal(m.duration, 7.2);
  assert.equal(m.frames.length, 5);
  // Frame 1 (bottom): in place, then pushed out to the left at 1.2-1.5; it never comes back.
  assert.deepEqual(times(track(m, 0, 'TRANSLATION_X')), [0, 1.2, 1.5]);
  assert.deepEqual(values(track(m, 0, 'TRANSLATION_X')), [0, 0, -742]);
  // Frame 2: waits off to the right, slides in at 1.2-1.5, holds, and leaves at 2.7-3.0.
  assert.deepEqual(times(track(m, 1, 'TRANSLATION_X')), [0, 1.2, 1.5, 2.7, 3]);
  assert.deepEqual(values(track(m, 1, 'TRANSLATION_X')), [742, 742, 0, 0, -742]);
  assert.deepEqual(times(track(m, 2, 'TRANSLATION_X')), [0, 2.7, 3, 4.2, 4.5]);
  assert.deepEqual(times(track(m, 3, 'TRANSLATION_X')), [0, 4.2, 4.5, 5.7, 6]);
  // The last one comes in and stays: the loop back to image 1 is a cut.
  assert.deepEqual(times(track(m, 4, 'TRANSLATION_X')), [0, 5.7, 6]);
  assert.deepEqual(values(track(m, 4, 'TRANSLATION_X')), [742, 742, 0]);
  assert.ok(m.frames.every(f => f.tracks.filter(t => t.field === 'TRANSLATION_X').every(t => t.keyframes.every(k => k.easing === 'LINEAR'))));
  // At rest only the first shows: each later one is hidden until it starts in, and again once pushed out.
  assert.equal(m.frames[0].tracks.find(t => t.field === 'OPACITY'), undefined);
  assert.deepEqual([times(track(m, 1, 'OPACITY')), values(track(m, 1, 'OPACITY'))], [[0, 1.2, 3], [0, 1, 0]]);
  assert.deepEqual([times(track(m, 4, 'OPACITY')), values(track(m, 4, 'OPACITY'))], [[0, 5.7], [0, 1]]);
  assert.ok(track(m, 1, 'OPACITY').keyframes.every(k => k.easing === 'HOLD'));
});

test('direction picks the axis and the sign; easeInOut is EASE_IN_AND_OUT', () => {
  const r = (direction) => motionTracks(recipe(2, { transition: 'push', direction, ease: 'easeInOut' }, { w: 600, h: 400 }));
  assert.deepEqual(values(track(r('right'), 1, 'TRANSLATION_X')), [-600, -600, 0]);
  assert.deepEqual(values(track(r('up'), 0, 'TRANSLATION_Y')), [0, 0, -400]);
  assert.deepEqual(values(track(r('down'), 1, 'TRANSLATION_Y')), [-400, -400, 0]);
  assert.equal(r('left').frames[1].tracks[0].keyframes[2].easing, 'EASE_IN_AND_OUT');
});

test('slide: only the incoming image moves', () => {
  const m = motionTracks(recipe(3, { transition: 'slide', hold: 1, move: 0.5 }));
  assert.equal(m.duration, 4);
  assert.deepEqual(m.frames[0].tracks, []);
  assert.deepEqual(times(track(m, 1, 'TRANSLATION_X')), [0, 1, 1.5]);
  assert.deepEqual(times(track(m, 2, 'TRANSLATION_X')), [0, 2.5, 3]);
});

test('fade: the incoming fades up while the outgoing fades down', () => {
  const m = motionTracks(recipe(2, { transition: 'fade', hold: 1.2, move: 0.4 }));
  assert.equal(m.duration, 2.8);
  assert.deepEqual([times(track(m, 0, 'OPACITY')), values(track(m, 0, 'OPACITY'))], [[0, 1.2, 1.6], [1, 1, 0]]);
  assert.deepEqual([times(track(m, 1, 'OPACITY')), values(track(m, 1, 'OPACITY'))], [[0, 1.2, 1.6], [0, 0, 1]]);
});

test('cut: the next image is there from the start of its hold, with a HOLD easing', () => {
  const m = motionTracks(recipe(3, { transition: 'cut', hold: 1.2, move: 0 }));
  assert.equal(m.duration, 3.6);
  assert.deepEqual(m.frames[0].tracks, []);
  const t = track(m, 1, 'OPACITY');
  assert.deepEqual(t.keyframes, [{ t: 0, value: 0, easing: 'HOLD' }, { t: 1.2, value: 1, easing: 'HOLD' }]);
  assert.deepEqual(times(track(m, 2, 'OPACITY')), [0, 2.4]);
});

test('with no move time every gap is a cut, whatever transition it was given', () => {
  const m = motionTracks(recipe(2, { transition: 'push', hold: 1.2, move: 0 }));
  assert.deepEqual(m.frames[1].tracks.map(t => t.field), ['OPACITY']);
  assert.equal(m.frames[1].tracks[0].keyframes[1].easing, 'HOLD');
});

test('zoom: opacity and scale, 0.85 to 1 in and 1 to 1.15 out', () => {
  const m = motionTracks(recipe(3, { transition: 'zoom', hold: 1, move: 0.5 }));
  assert.deepEqual(values(track(m, 1, 'SCALE_XY')).slice(0, 3), [{ x: 0.85, y: 0.85 }, { x: 0.85, y: 0.85 }, { x: 1, y: 1 }]);
  // Frame 2 enters at 1-1.5 and leaves at 2.5-3: opacity up then down, scale 0.85 -> 1 -> 1.15.
  assert.deepEqual(times(track(m, 1, 'OPACITY')), [0, 1, 1.5, 2.5, 3]);
  assert.deepEqual(values(track(m, 1, 'OPACITY')), [0, 0, 1, 1, 0]);
  assert.deepEqual(values(track(m, 1, 'SCALE_XY')).at(-1), { x: 1.15, y: 1.15 });
  assert.deepEqual(values(track(m, 0, 'SCALE_XY')), [{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1.15, y: 1.15 }]);
  assert.equal(m.frames[2].tracks.length, 2, 'the last image only comes in');
});

test('per-gap transitions are respected, and a track mixes them', () => {
  const m = motionTracks(recipe(3, { transitions: ['push', 'fade'], hold: 1, move: 0.5 }));
  // Frame 2 arrives by push (x) and leaves by fade (opacity); frame 3 only fades in.
  assert.deepEqual(m.frames[1].tracks.map(t => t.field).sort(), ['OPACITY', 'TRANSLATION_X']);
  assert.deepEqual(times(track(m, 1, 'TRANSLATION_X')), [0, 1, 1.5]);
  // Hidden at rest until it starts in at 1, then the fade out at 2.5-3.
  assert.deepEqual(times(track(m, 1, 'OPACITY')), [0, 1, 2.5, 3]);
  assert.deepEqual(values(track(m, 1, 'OPACITY')), [0, 1, 1, 0]);
  assert.deepEqual(m.frames[2].tracks.map(t => t.field), ['OPACITY']);
});

test('every track starts at 0 so the loop restarts clean, and times only go forward', () => {
  for (const transition of ['push', 'slide', 'fade', 'zoom', 'cut'])
    for (const n of [2, 3, 5]) {
      const m = motionTracks(recipe(n, { transition, hold: 1.2, move: 0.3 }));
      for (const f of m.frames) for (const t of f.tracks) {
        assert.equal(t.keyframes[0].t, 0, `${transition} x${n}`);
        t.keyframes.slice(1).forEach((k, i) => assert.ok(k.t > t.keyframes[i].t, `${transition} x${n}: ${times(t)}`));
        assert.ok(t.keyframes.at(-1).t <= m.duration);
      }
    }
});

test('one image has nothing to move', () => {
  const m = motionTracks(recipe(1, {}));
  assert.deepEqual(m.frames, [{ index: 0, tracks: [] }]);
});
