/** GIFs that each loop on their own, on a Figma page frame's one timeline.
 *
 *  The timeline is as long as the loops' common multiple (server/gif/loop.mjs,
 *  the same rule the `.gif` uses), and each GIF's tracks are repeated to fill
 *  it. A still (one picture) has no loop of its own and sets none. Pure, so it
 *  runs in Node as well as in the plugin. */
import type { MotionFrameTracks, MotionKeyframe } from './brief';
import { cycles, loopLength } from '../../server/gif/loop.mjs';

type Moving = { duration: number; frames: unknown[] };

/** The timeline's length for these GIFs (a still is not one), 0 if none moves. */
export const timelineLength = (gifs: Moving[]) =>
  loopLength(gifs.filter(g => g.frames.length > 1).map(g => g.duration));

const to4 = (t: number) => Math.round(t * 1e4) / 1e4;
/** The stretch before a restart that holds the last value, so the loop cuts back instead of tweening. */
const LEAD = 0.01;

/** One GIF's tracks, played again from the start of every cycle that fits in `length`: cycle k is the
 *  times plus k × `duration`. The restart is a cut: the first keyframe of a new cycle, and a keyframe
 *  just before it that repeats the last value, are both `HOLD`, so a picture that ended off to the
 *  side or faded out stays there until the instant the cycle starts. Keyframes past `length` are
 *  dropped (a capped composite ends mid-loop). One cycle is the tracks as they were. */
export function repeatTracks(frames: MotionFrameTracks[], duration: number, length: number): MotionFrameTracks[] {
  const n = cycles(duration, length);
  if (n === 1) return frames;
  return frames.map(({ index, tracks }) => ({ index, tracks: tracks.map(({ field, keyframes }) => {
    const out: MotionKeyframe[] = [];
    for (let k = 0; k < n; k++) {
      const start = to4(k * duration);
      if (k > 0) {
        const last = out[out.length - 1];
        const lead = Math.min(LEAD, (start - last.t) / 2);
        if (lead > 0) out.push({ t: to4(start - lead), value: typeof last.value === 'number' ? last.value : { ...last.value }, easing: 'HOLD' });
      }
      keyframes.forEach((kf, i) => out.push({ ...kf, t: to4(start + kf.t), easing: k > 0 && i === 0 ? 'HOLD' : kf.easing }));
    }
    return { field, keyframes: out.filter(kf => kf.t <= length) };
  }) }));
}
