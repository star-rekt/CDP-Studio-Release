/** The transitions a GIF can use between two clips, and the pick a Shuffle makes. The renderer draws them, the recipe checker validates against this
 *  list, and the UI imports it, so a shuffled recipe is always one the
 *  renderer understands. */

export const TRANSITIONS = ['slide', 'push', 'fade', 'cut', 'zoom'];

/** Another transition than `current`, picked at random. 'cut' is left out (it
 *  is the absence of a transition). `rand` is injectable for tests. */
export function nextTransition(current, rand = Math.random) {
  const pool = TRANSITIONS.filter(t => t !== 'cut' && t !== current);
  return pool[Math.floor(rand() * pool.length)];
}
