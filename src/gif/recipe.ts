/** A photo slot as a GIF: the gif-lab's recipe without what the slot supplies.
 *
 *  The slot is the canvas: its own box, whatever its size and wherever it sits
 *  (a module, a whole header, a small block). So a slot keeps only its images,
 *  how they move and its accent; `toRecipe` adds the box and the result is a
 *  gif-lab recipe (server/gif/validate.mjs) for the preview, the .gif and the
 *  Figma Motion export alike. Field names and values are the gif-lab's own. */
import type { Recipe } from '../../server/gif/validate.mjs';

export type GifImage = {
  /** What's drawn: a library photo (/photos/…), a stored file (/api/gif/file/…). */
  src: string;
  /** A video clip (socials only): it plays from `start` (its in point, seconds) for `length`
   *  seconds, its own hold in place of the GIF's; `duration` is the whole video's, for the sliders. */
  kind?: 'video';
  start?: number;
  length?: number;
  duration?: number;
  /** Before its background was keyed out: what a re-key starts from. */
  source?: string;
  background?: Recipe['images'][number]['background'];
  bgColor?: string;
  shadow?: Recipe['images'][number]['shadow'];
  /** Its shadow's strength and shape (the gif-lab's; opacity is the strength). */
  shadowOpts?: Partial<Recipe['images'][number]['shadowOpts']>;
  fit?: Recipe['images'][number]['fit'];
  scale?: number;
  /** Its subject, 0-1 across and down: a crop keeps it in the middle at any
   *  size of GIF (set from the photo's analysis, or by hand). */
  focus?: { x: number; y: number };
  /** Moved by hand within the GIF, as fractions of its box (a picture shown whole), and
   *  zoomed: both kept as proportions, so a resized GIF keeps them. */
  shift?: { x: number; y: number };
  zoom?: number;
};

export type GifRecipe = {
  images: GifImage[];
  /** A Video slot (socials): one clip, nothing else moving. Absent: a GIF. */
  as?: 'video';
  motion?: Partial<Omit<Recipe['motion'], 'fps'>>;
  indicator?: Partial<Recipe['indicator']>;
  /** The Shuffle look it came from (src/gif/looks.ts), its pieces' ids. */
  look?: string;
  /** Remove background: on, every image is a cut-out (its original in `source`),
   *  an image added later too. Not a gif-lab field: the cut-outs are. */
  cutOut?: boolean;
  /** Its place in the slot, as fractions of the slot (absent: the whole slot). */
  box?: GifBox;
  /** What's behind it in the slot: nothing (the design shows through), a picture,
   *  or another GIF, which fills the slot and loops on its own. */
  behind?: { kind: 'image'; src: string } | { kind: 'gif'; gif: GifRecipe };
};

export type GifBox = { x: number; y: number; w: number; h: number };
export const WHOLE: GifBox = { x: 0, y: 0, w: 1, h: 1 };

/** The full gif-lab recipe for a GIF this size (its own box: the slot, or its place in it). */
export const toRecipe = ({ cutOut: _c, box: _b, behind: _h, as: _a, ...gif }: GifRecipe, box: { w: number; h: number },
  name = 'slot'): unknown => ({
  name,
  canvas: { w: Math.round(box.w), h: Math.round(box.h), background: { type: 'color', value: '#ffffff' } },
  // A slot clips what moves in it: the photo it replaces never spilled out either.
  form: 'frame',
  slot: { x: 0, y: 0, w: Math.round(box.w), h: Math.round(box.h) },
  // A picture's move and zoom in this box's pixels, as the gif-lab draws them.
  images: gif.images.map(({ source: _s, shift, zoom, length, duration: _d, ...image }) => ({ ...image,
    // A clip's length is its own hold (server/gif/timeline.mjs holdOf).
    ...(length ? { hold: length } : null),
    ...(zoom ? { scale: (image.scale ?? 1) * zoom } : null),
    ...(shift ? { dx: shift.x * box.w, dy: shift.y * box.h } : null) })),
  motion: gif.motion ?? {},
  indicator: gif.indicator ?? {},
  dither: gif.images.some(i => (i.background ?? 'retain') === 'retain'),
});
