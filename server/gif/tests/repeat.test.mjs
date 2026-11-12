// The plugin's timeline: each GIF's tracks repeated to the loops' common length. Pure, so no Figma.
import test from 'node:test';
import assert from 'node:assert/strict';
import { repeatTracks, timelineLength } from '../../../plugin/src/repeat.ts';
import { motionTracks } from '../../../src/gif/motion.ts';
import { toRecipe } from '../../../src/gif/recipe.ts';
import { validate } from '../validate.mjs';

const motion = (n, hold, move, transition) => motionTracks(validate(toRecipe({
  images: Array.from({ length: n }, (_, i) => ({ src: `/photos/p${i}.jpg` })), motion: { transition, hold, move } }, { w: 200, h: 100 })));
const track = (m, frame, field) => m.frames[frame].tracks.find(t => t.field === field);
const times = t => t.keyframes.map(k => k.t);

test('the timeline is the loops\' common multiple, a still sets none, nothing moving is 0', () => {
  const gif = (n, hold) => ({ duration: n * hold, frames: Array(n).fill(0) });
  assert.deepEqual(timelineLength([gif(2, 1.2), gif(2, 1.5)]), { seconds: 12, capped: false });
  assert.deepEqual(timelineLength([gif(1, 1.15), gif(2, 1.2)]), { seconds: 2.4, capped: false });
  assert.deepEqual(timelineLength([gif(1, 1.15)]), { seconds: 0, capped: false });
  assert.deepEqual(timelineLength([gif(2, 3.5), gif(2, 5.5)]), { seconds: 22, capped: true });
});

test('one cycle is the tracks as they were', () => {
  const m = motion(3, 1.2, 0.3, 'push');
  assert.equal(repeatTracks(m.frames, m.duration, m.duration), m.frames);
});

test('a cut GIF of 2.4 s fills 12 s with five cycles, each restart a HOLD cut back to its first picture', () => {
  const m = motion(2, 1.2, 0, 'cut');
  const t = track({ frames: repeatTracks(m.frames, m.duration, 12) }, 1, 'OPACITY');
  // The second picture: out until 1.2, in until the cycle ends; and again from 2.4.
  assert.deepEqual(times(t), [0, 1.2, 2.39, 2.4, 3.6, 4.79, 4.8, 6, 7.19, 7.2, 8.4, 9.59, 9.6, 10.8]);
  assert.deepEqual(t.keyframes.map(k => k.value), [0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1]);
  // At each restart the picture is still in until the instant it is out, with no tween between.
  const nearRestart = x => Math.abs(x % 2.4) < 0.001 && x > 0 || x % 2.4 > 2.389;
  assert.ok(t.keyframes.filter(k => nearRestart(k.t)).every(k => k.easing === 'HOLD'));
  assert.equal(m.frames[0].tracks.length, 0, 'the first picture needs no track');
});

test('a pushing GIF repeats its moves; its first keyframe of a cycle and the one before it hold', () => {
  const m = motion(2, 1.2, 0.3, 'push');                 // 2.7 s
  const out = repeatTracks(m.frames, m.duration, 5.4);
  const x = track({ frames: out }, 0, 'TRANSLATION_X');
  assert.deepEqual(times(x), [0, 1.2, 1.5, 2.69, 2.7, 3.9, 4.2]);
  assert.deepEqual(x.keyframes.map(k => k.value), [0, 0, -200, -200, 0, 0, -200]);
  // The move itself keeps its easing; only the restart is a hold.
  assert.deepEqual(x.keyframes.map(k => k.easing), ['LINEAR', 'LINEAR', 'LINEAR', 'HOLD', 'HOLD', 'LINEAR', 'LINEAR']);
});

test('every repeated track starts at 0, only goes forward and never passes the timeline', () => {
  for (const transition of ['push', 'slide', 'fade', 'zoom', 'cut'])
    for (const [hold, move, length] of [[1.2, 0.3, 12], [1, 0.4, 14], [2.4, 0, 30]]) {
      const m = motion(3, hold, transition === 'cut' ? 0 : move, transition);
      for (const f of repeatTracks(m.frames, m.duration, length)) for (const t of f.tracks) {
        assert.equal(t.keyframes[0].t, 0);
        t.keyframes.slice(1).forEach((k, i) => assert.ok(k.t > t.keyframes[i].t, `${transition} ${length}: ${times(t)}`));
        assert.ok(t.keyframes.at(-1).t <= length);
      }
    }
});

test('a capped timeline ends mid-loop: cycles that start inside it, keyframes past it dropped', () => {
  const m = motion(2, 3.5, 0, 'cut');                    // 7 s, in a 22 s timeline
  const t = track({ frames: repeatTracks(m.frames, m.duration, 22) }, 1, 'OPACITY');
  assert.ok(times(t).includes(21) && times(t).every(x => x <= 22));
  assert.ok(!times(t).includes(24.5));
});
