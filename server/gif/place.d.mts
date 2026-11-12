import type { Recipe } from './validate.mjs';
import type { Transition } from './transitions.mjs';

type Box = { x: number; y: number; w: number; h: number };
type At = { x: number; y: number; o: number; s: number };
export function boxOf(nw: number, nh: number, cellW: number, cellH: number,
  spec: Pick<Recipe['images'][number], 'fit' | 'scale' | 'dx' | 'dy'> & { focus?: { x: number; y: number } }): Box;
export function place(kind: Transition, dir: Recipe['motion']['direction'], p: number, W: number, H: number): { out: At; in: At };
