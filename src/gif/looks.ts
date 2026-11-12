/** A GIF's look, from small pieces: how the images move, and how each one is
 *  framed in the slot. Shuffle steps through designed pairs of them, the way
 *  the gif-lab's Shuffle steps through transitions -- never the one you're on.
 *  Whether an image's background is removed, and its shadow, are the user's
 *  switches (GifPanel), as in the gif-lab: a look never turns them on or off. */
import type { GifImage, GifRecipe } from './recipe';

type Motion = NonNullable<GifRecipe['motion']>;

export const MOTIONS: { id: string; name: string; motion: Motion }[] = [
  // The designers' own carousel (POC goggles, read from Figma Motion): a 1.2 s hold, a 0.3 s linear push.
  { id: 'carousel', name: 'Carousel', motion: { transition: 'push', direction: 'left', ease: 'linear', hold: 1.2, move: 0.3 } },
  { id: 'flipbook', name: 'Flipbook', motion: { transition: 'cut', hold: 1.2, move: 0 } },
  { id: 'crossfade', name: 'Crossfade', motion: { transition: 'fade', ease: 'easeInOut', hold: 1.2, move: 0.4 } },
  { id: 'slide', name: 'Slide in', motion: { transition: 'slide', direction: 'left', ease: 'easeInOut', hold: 1.2, move: 0.4 } },
  { id: 'zoom', name: 'Zoom', motion: { transition: 'zoom', ease: 'easeInOut', hold: 1.2, move: 0.4 } },
];

// The CDP emails' own off-white (Patagonia's product frames).
const OFF_WHITE = '#f3f4ef';
export const FRAMINGS: { id: string; name: string }[] = [
  { id: 'as-shot', name: 'As shot' },
  { id: 'framed', name: 'Framed' },
];

/** An image framed this way. A cut-out (its background removed: `source` kept)
 *  sits whole in the slot, on what's behind it or on the off-white, with its shadow; a
 *  photo fills the slot as shot, or sits in an off-white frame. */
function framed(i: GifImage, framing: string): GifImage {
  const base = { src: i.src, source: i.source, shadowOpts: i.shadowOpts, focus: i.focus, shift: i.shift, zoom: i.zoom,
    // A clip keeps its in point and length whatever the look.
    ...(i.kind ? { kind: i.kind, start: i.start, length: i.length, duration: i.duration } : null) };
  if (i.source) return { ...base, background: framing === 'framed' ? 'color' : 'cutout', bgColor: OFF_WHITE,
    fit: 'contain', scale: 0.8, shadow: i.shadow ?? 'contact' };
  return framing === 'framed'
    ? { ...base, background: 'color', bgColor: OFF_WHITE, fit: 'contain', scale: 0.86, shadow: 'none' }
    : { ...base, background: 'retain', fit: 'cover', scale: 1, shadow: 'none' };
}

/** The designed pairs Shuffle steps through, in order. */
const LOOKS = [['carousel', 'as-shot'], ['flipbook', 'as-shot'], ['crossfade', 'framed'], ['slide', 'framed'],
  ['zoom', 'as-shot'], ['carousel', 'framed'], ['crossfade', 'as-shot'], ['flipbook', 'framed']] as const;

const idOf = (motion: string, framing: string) => `${motion}+${framing}`;
export const lookName = (look = '') => {
  const [m, f] = look.split('+');
  return [MOTIONS.find(x => x.id === m)?.name, FRAMINGS.find(x => x.id === f)?.name].filter(Boolean).join(' · ');
};

/** The recipe in this look: its motion, and each image framed by it. */
export function withLook(gif: GifRecipe, motionId: string, framingId: string): GifRecipe {
  const motion = MOTIONS.find(x => x.id === motionId)!.motion;
  return { ...gif, look: idOf(motionId, framingId), motion: { ...motion },
    images: gif.images.map(i => framed(i, framingId)) };
}

/** The recipe's own look, as [motion, framing] (the first look's for an older one). */
export const lookOf = (gif: GifRecipe): [string, string] => {
  const [m, f] = (gif.look ?? '').split('+');
  return [MOTIONS.some(x => x.id === m) ? m : LOOKS[0][0], FRAMINGS.some(x => x.id === f) ? f : LOOKS[0][1]];
};

/** The next designed look after this one. */
export function shuffle(gif: GifRecipe): GifRecipe {
  const at = LOOKS.findIndex(([m, f]) => idOf(m, f) === gif.look);
  const [m, f] = LOOKS[(at + 1) % LOOKS.length];
  return withLook(gif, m, f);
}

/** A new GIF for a slot: its own photo first, in the first look. */
export const startGif = (images: GifImage[]): GifRecipe => withLook({ images }, ...LOOKS[0]);
