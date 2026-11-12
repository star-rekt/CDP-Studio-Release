/** Time, as pure functions of a validated recipe.
 *
 *  A loop is N holds with N-1 transitions between them; the restart from the
 *  last image back to the first is a cut, which is what the Figma carousel's
 *  stepped translateX does. `stateAt` is what the renderer draws at time t and
 *  `schedule` is the list of times capture photographs, with each frame's GIF
 *  delay. Neither touches the clock, so a frame is reproducible. */

export const EASE = {
  linear: p => p,
  easeInOut: p => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2),
};

/** Cell i's hold: its own, else the recipe's shared one. */
export const holdOf = (r, i) => r.images[i].hold ?? r.motion.hold;

/** When cell i's hold begins: the earlier holds and moves summed. */
export const startOf = (r, i) => {
  let t = 0;
  for (let k = 0; k < i; k++) t += holdOf(r, k) + r.motion.move;
  return t;
};

export const durationOf = r => {
  const n = r.images.length;
  return startOf(r, n - 1) + holdOf(r, n - 1);
};

/** What is on screen at t (seconds, wrapped into the loop). `progress` is
 *  already eased; 0 means `from` alone, 1 means `to` alone. */
export function stateAt(r, t) {
  const { move, ease } = r.motion, n = r.images.length;
  const D = durationOf(r);
  const at = ((t % D) + D) % D;
  // A moment that is meant to be the start of a clip can land a hair before it
  // (3 * 1.2 is 3.5999999999999996), which would show the clip before it.
  let i = 0;
  while (i < n - 1 && at + 1e-9 >= startOf(r, i + 1)) i++;
  const into = at - startOf(r, i), hold = holdOf(r, i);
  if (i === n - 1 || into < hold || move === 0) return { from: i, to: i, progress: 0, index: i };
  const p = EASE[ease]((into - hold) / move);
  return { from: i, to: i + 1, progress: p, index: p >= 0.5 ? i + 1 : i };
}

export const hasVideo = r => r.images.some(i => i.kind === 'video');

/** Seconds the clip in cell i has been playing at time t: zero until its hold
 *  begins (the incoming tween shows its first frame), then running through the
 *  hold and out through its outgoing tween. The renderer adds the clip's own
 *  `start` and wraps or clamps to its length. */
export function clipElapsed(r, i, t) {
  const D = durationOf(r), at = ((t % D) + D) % D;
  return Math.max(0, at - startOf(r, i));
}

/** Frames to capture. A still recipe: one frame per hold, and (move * fps - 1) between each
 *  pair so the last tween sample is the next hold itself. Delays are whole
 *  centiseconds (a GIF cannot say otherwise); rounding error is carried
 *  forward instead of accumulating, so the loop's length stays true.
 *  A recipe with a video is sampled at every 1/fps instead. */
export function schedule(r) {
  const { move, fps } = r.motion, n = r.images.length;
  if (hasVideo(r)) {
    const count = Math.round(durationOf(r) * fps);
    let carry = 0;
    return Array.from({ length: count }, (_, k) => {
      const want = 100 / fps + carry, cs = Math.max(2, Math.round(want));
      carry = want - cs;
      return { t: k / fps, delayCs: cs };
    });
  }
  const steps = move === 0 ? 0 : Math.max(1, Math.round(move * fps));
  const frames = [];
  for (let i = 0; i < n; i++) {
    const t0 = startOf(r, i), hold = holdOf(r, i), tweens = i < n - 1 && steps > 0;
    // A hold that leads into a tween also covers the tween's first interval
    // (the tween's own frames start at interval 1), so the spans add up to
    // hold + move exactly.
    frames.push({ t: t0, span: hold + (tweens ? move / steps : 0) });
    if (tweens) for (let j = 1; j < steps; j++)
      frames.push({ t: t0 + hold + (move * j) / steps, span: move / steps });
  }
  // Spans are seconds; a GIF wants whole centiseconds, so round and carry
  // the error forward.
  let carry = 0;
  return frames.map(f => {
    const want = f.span * 100 + carry;
    const cs = Math.max(2, Math.round(want));
    carry = want - cs;
    return { t: f.t, delayCs: cs };
  });
}

export const totalCs = r => schedule(r).reduce((a, f) => a + f.delayCs, 0);
