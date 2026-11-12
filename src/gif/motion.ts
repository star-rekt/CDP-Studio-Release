/** A GIF recipe as Figma Motion keyframes: the frames stacked, image 1 at the
 *  bottom, each one moved or faded in on the timeline exactly as the render
 *  page (server/gif/render/main.js `place()`) draws it. Pure: a validated
 *  recipe in, numbers out; the plugin turns them into `applyManualKeyframeTrack`
 *  calls.
 *
 *  A loop is N holds with N-1 transitions between them, and the restart from
 *  the last image to the first is a cut (Figma loops the timeline, so every
 *  track says where it starts at 0). A recipe with `move: 0` is all cuts. */
import { durationOf, holdOf, startOf } from '../../server/gif/timeline.mjs';
import type { Recipe } from '../../server/gif/validate.mjs';

/** The properties used here, by the names Figma's `KeyframePropertyFieldName` gives them. */
export type MotionField = 'TRANSLATION_X' | 'TRANSLATION_Y' | 'OPACITY' | 'SCALE_XY';
export type MotionValue = number | { x: number; y: number };
export type MotionKeyframe = { t: number; value: MotionValue; easing: 'LINEAR' | 'EASE_IN_AND_OUT' | 'HOLD' };
export type MotionTrack = { field: MotionField; keyframes: MotionKeyframe[] };
export type Motion = { duration: number; frames: { index: number; tracks: MotionTrack[] }[] };

/** The seconds, without the float noise of adding 1.2 and 0.3 a few times. */
const sec = (t: number) => Math.round(t * 1e4) / 1e4;

export function motionTracks(recipe: Recipe): Motion {
  const { move, direction, ease } = recipe.motion;
  const { w, h } = recipe.slot;
  const n = recipe.images.length;
  const easing = ease === 'easeInOut' ? 'EASE_IN_AND_OUT' : 'LINEAR';
  const vertical = direction === 'up' || direction === 'down';
  const field: MotionField = vertical ? 'TRANSLATION_Y' : 'TRANSLATION_X';
  // How far the outgoing image travels (and the incoming one starts from, on the other side).
  const travel = { left: -w, right: w, up: -h, down: h }[direction];

  const tracks: Map<MotionField, MotionKeyframe[]>[] = Array.from({ length: n }, () => new Map());
  /** Take `frame`'s `prop` from where it is to `to` between t0 and t1, holding until t0 (t0 = t1 is a step).
   *  The track starts at 0 with `initial`; each keyframe carries the gap's easing, so a still stays
   *  still whichever end of a segment Figma reads it from. */
  const go = (frame: number, prop: MotionField, initial: MotionValue, t0: number, t1: number, to: MotionValue, how: MotionKeyframe['easing']) => {
    const keys = tracks[frame].get(prop) ?? [{ t: 0, value: initial, easing: how }];
    tracks[frame].set(prop, keys);
    const last = keys[keys.length - 1];
    if (sec(t0) > last.t && t1 > t0) keys.push({ t: sec(t0), value: typeof last.value === 'number' ? last.value : { ...last.value }, easing: how });
    keys.push({ t: sec(t1), value: to, easing: how });
  };

  for (let g = 0; g < n - 1; g++) {
    const out = g, into = g + 1;
    const t0 = startOf(recipe, g) + holdOf(recipe, g), t1 = t0 + move;
    // With no time to move in, every gap is a cut, whatever it was called (as stateAt draws it).
    const kind = move === 0 ? 'cut' : recipe.motion.transitions[g];
    switch (kind) {
      case 'push':
      case 'slide': {
        go(into, field, -travel, t0, t1, 0, easing);
        // A slide leaves the outgoing image where it is, under the incoming one.
        if (kind === 'push') go(out, field, 0, t0, t1, travel, easing);
        break;
      }
      case 'fade':
        go(into, 'OPACITY', 0, t0, t1, 1, easing);
        go(out, 'OPACITY', 1, t0, t1, 0, easing);
        break;
      case 'zoom':
        go(into, 'OPACITY', 0, t0, t1, 1, easing);
        go(out, 'OPACITY', 1, t0, t1, 0, easing);
        go(into, 'SCALE_XY', { x: 0.85, y: 0.85 }, t0, t1, { x: 1, y: 1 }, easing);
        go(out, 'SCALE_XY', { x: 1, y: 1 }, t0, t1, { x: 1.15, y: 1.15 }, easing);
        break;
      default:
        // A cut: the next image is there from the start of its own hold, the outgoing one stays under it.
        go(into, 'OPACITY', 0, t1, t1, 1, 'HOLD');
    }
  }

  // At rest -- Figma's canvas when the timeline isn't playing -- a frame is where its layer
  // is and as opaque as its layer, not where its keyframes put it at 0. So a frame after the
  // first is hidden until it starts coming in, and hidden again once a push or a slide has
  // taken it out of view; the plugin sets each layer's own opacity to its track's value at 0,
  // so at rest only the first picture shows, as it does at 0.
  for (let i = 1; i < n; i++) {
    const arrive = sec(startOf(recipe, i - 1) + holdOf(recipe, i - 1));
    const keys = tracks[i].get('OPACITY');
    if (keys && keys[0].value === 0) continue;
    const shown: MotionKeyframe[] = [{ t: 0, value: 0, easing: 'HOLD' }, { t: arrive, value: 1, easing: 'HOLD' }];
    if (keys) { tracks[i].set('OPACITY', [...shown, ...keys.filter(k => k.t > arrive)]); continue; }
    const leaves = i < n - 1 && move > 0 && ['push', 'slide'].includes(recipe.motion.transitions[i]);
    tracks[i].set('OPACITY', leaves ? [...shown, { t: sec(startOf(recipe, i) + holdOf(recipe, i) + move), value: 0, easing: 'HOLD' }] : shown);
  }

  return {
    duration: sec(durationOf(recipe)),
    frames: tracks.map((byField, index) => ({ index, tracks: [...byField].map(([prop, keyframes]) => ({ field: prop, keyframes })) })),
  };
}
