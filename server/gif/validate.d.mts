import type { Transition } from './transitions.mjs';

/** A recipe after `validate`: every default filled, every number clamped. */
export type Recipe = {
  name: string;
  dither: boolean;
  canvas: { w: number; h: number; background: { type: 'color' | 'image' | 'none'; value: string } };
  form: 'header' | 'frame' | 'cutout';
  slot: { x: number; y: number; w: number; h: number };
  images: {
    src: string; kind: 'image' | 'video'; start: number; loop: boolean;
    background: 'retain' | 'cutout' | 'color'; bgColor: string;
    shadow: 'none' | 'contact' | 'drop';
    shadowOpts: { opacity: number; blur: number; offsetY: number; spread: number };
    fit: 'contain' | 'cover'; scale: number; dx: number; dy: number;
    /** The point (0-1) a cover crop keeps in the middle, as near as the picture's edges allow. */
    focus: { x: number; y: number };
    /** This cell's own hold in seconds (within `LIMITS.hold`); absent means `motion.hold`. */
    hold?: number;
  }[];
  motion: {
    transition: Transition; transitions: Transition[];
    direction: 'left' | 'right' | 'up' | 'down'; ease: 'linear' | 'easeInOut';
    hold: number; move: number; loop: boolean; fps: number;
  };
  indicator: { type: 'none' | 'dots' | 'swatches'; colors: string[]; position: 'below-slot' | 'above-slot' };
  static: { type: string; src?: string; [key: string]: unknown }[];
};

export const VIDEO_EXT: RegExp;
export const LIMITS: {
  images: [number, number]; hold: [number, number]; move: [number, number]; fps: [number, number];
  frames: number; canvas: [number, number]; shadowBlur: [number, number]; shadowOffset: [number, number];
};
/** Throws an Error naming the field (`recipe.motion.hold: ...`) when the recipe is wrong. */
export function validate(raw: unknown): Recipe;
export function framesFor(r: Recipe): number;
