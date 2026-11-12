/** Several GIFs that each loop on their own, laid on one timeline.
 *
 *  A slot can hold two (a GIF over another GIF). The `.gif` and Figma's
 *  timeline are both one clock, so it runs for the loops' common multiple, and
 *  every loop repeats inside it until it ends. Pure and plain ESM: the server
 *  and the Figma plugin both import it. */

/** The longest a composite runs on purpose (seconds). */
export const CAP = 30;

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** How long the shared timeline is, from each loop's own duration. Durations
 *  are taken to 0.01 s. One loop (or loops of one length) is that length. Else
 *  the common multiple; past CAP, twice the longest loop, and `capped` says
 *  the loops no longer all end together there. */
export function loopLength(durations) {
  const cs = durations.map(d => Math.max(1, Math.round(d * 100)));
  if (!cs.length) return { seconds: 0, capped: false };
  if (cs.every(c => c === cs[0])) return { seconds: cs[0] / 100, capped: false };
  const multiple = cs.reduce((a, c) => (a / gcd(a, c)) * c);
  if (multiple <= CAP * 100) return { seconds: multiple / 100, capped: false };
  return { seconds: (Math.max(...cs) * 2) / 100, capped: true };
}

/** How many times a loop of `duration` starts inside `length`. */
export const cycles = (duration, length) => Math.max(1, Math.ceil(length / duration - 1e-9));

const to4 = t => Math.round(t * 1e4) / 1e4;

/** Every moment to photograph: each loop's own `times` (seconds into its loop),
 *  repeated to fill `length`, merged. A moment's delay is the time to the next
 *  one (the last runs to `length`), in whole centiseconds with the rounding
 *  carried forward so the total stays true, never under 2 cs (a GIF that asks
 *  for less is played at 10). */
export function moments(loops, length) {
  const at = new Set([0]);
  for (const { duration, times } of loops)
    for (let k = 0; k < cycles(duration, length); k++)
      for (const t of times) {
        const when = to4(k * duration + t);
        if (when < length - 1e-9) at.add(when);
      }
  const ts = [...at].sort((a, b) => a - b);
  let carry = 0;
  return ts.map((t, i) => {
    const want = ((i + 1 < ts.length ? ts[i + 1] : length) - t) * 100 + carry;
    const delayCs = Math.max(2, Math.round(want));
    carry = want - delayCs;
    return { t, delayCs };
  });
}
