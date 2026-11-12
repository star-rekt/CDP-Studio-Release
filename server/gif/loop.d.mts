/** The longest a composite runs on purpose (seconds). */
export const CAP: number;
/** The shared timeline's length for loops of these durations, and whether it had to be cut short of their common multiple. */
export function loopLength(durations: number[]): { seconds: number; capped: boolean };
/** How many times a loop of `duration` starts inside `length`. */
export function cycles(duration: number, length: number): number;
/** Each loop's moments repeated across `length` and merged, with the GIF delay of each in whole centiseconds. */
export function moments(loops: { duration: number; times: number[] }[], length: number): { t: number; delayCs: number }[];
