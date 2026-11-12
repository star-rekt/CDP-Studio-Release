import type { Recipe } from './validate.mjs';

export const EASE: Record<'linear' | 'easeInOut', (p: number) => number>;
/** Cell i's hold: its own, else the recipe's shared one. */
export const holdOf: (r: Recipe, i: number) => number;
/** When cell i's hold begins: the earlier holds and moves summed. */
export const startOf: (r: Recipe, i: number) => number;
export const durationOf: (r: Recipe) => number;
export function stateAt(r: Recipe, t: number): { from: number; to: number; progress: number; index: number };
export const hasVideo: (r: Recipe) => boolean;
export function clipElapsed(r: Recipe, i: number, t: number): number;
/** The moments to photograph, each with its GIF delay in whole centiseconds. */
export function schedule(r: Recipe): { t: number; delayCs: number }[];
export const totalCs: (r: Recipe) => number;
