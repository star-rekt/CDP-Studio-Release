/** Take the flat background off a product shot (white or grey ecom photos).
 *
 *  `keyOut` is the browser's part: decode, draw, and hand the pixels over. The
 *  work is `keyPixels`, which only sees an RGBA buffer, so it runs (and is
 *  tested) in Node as well.
 *
 *  The key colour is read off the corners and the border has to agree with it:
 *  a photo with a busy edge has no background to key, and guessing would eat
 *  the picture. The background is what the border floods into within
 *  `tolerance` (a Lab distance, ΔE): the same colour inside the product is
 *  never reached, so a white logo on a dark shell stays. The edge is a soft
 *  band `feather` px wide whose colour is copied from just inside it, so the
 *  key colour never leaves a halo on a dark page. The result is cropped to
 *  the product plus a margin, so `fit: contain` and a contact shadow frame
 *  the product, not the photographer's empty space. */

export type KeyOptions = {
  /** Lab distance (ΔE) from the key colour that still counts as background. */
  tolerance?: number;
  /** Width in px of the soft edge. 0 is a hard edge. */
  feather?: number;
};

/** A white goggle on a white page keeps its rim at this, and a flat studio backdrop is well inside it. */
const DEFAULT_TOLERANCE = 5;
/** Empty space kept around the product after the crop, in px. */
const MARGIN = 8;
/** A border pixel is flat if it is within tolerance × this of the key colour. */
const BORDER_SLACK = 1.5;
/** The share of the border ring that must be flat; a product may touch the edge, a photo fills it. */
const FLAT_SHARE = 0.85;
const NO_FLAT = 'no flat background to key';

export type Keyed = {
  /** RGBA, `w` x `h`: the product, cropped. */
  data: Uint8ClampedArray<ArrayBuffer>; w: number; h: number;
  /** Where the crop sits in the source image. */
  box: { x: number; y: number; w: number; h: number };
};

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const lab = (t: number) => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;

/** CIE Lab (D65) of every pixel, three floats each. */
function toLab(rgba: Uint8ClampedArray, n: number): Float32Array {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = LINEAR[rgba[i * 4]], g = LINEAR[rgba[i * 4 + 1]], b = LINEAR[rgba[i * 4 + 2]];
    const fx = lab((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
    const fy = lab(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
    const fz = lab((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
    out[i * 3] = 116 * fy - 16; out[i * 3 + 1] = 500 * (fx - fy); out[i * 3 + 2] = 200 * (fy - fz);
  }
  return out;
}

const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];

export function keyPixels(rgba: Uint8ClampedArray, w: number, h: number, opts: KeyOptions = {}): Keyed {
  const tolerance = opts.tolerance ?? DEFAULT_TOLERANCE;
  const feather = Math.max(0, opts.feather ?? 2);
  const n = w * h;
  const L = toLab(rgba, n);

  // The key: the median of the four corner patches, which must agree with each other.
  const patch = Math.max(2, Math.min(24, Math.round(Math.min(w, h) * 0.03)));
  const corners = [[0, 0], [w - patch, 0], [0, h - patch], [w - patch, h - patch]].map(([x0, y0]) => {
    const c: number[][] = [[], [], []];
    for (let y = y0; y < y0 + patch; y++) for (let x = x0; x < x0 + patch; x++)
      for (let k = 0; k < 3; k++) c[k].push(L[(y * w + x) * 3 + k]);
    return c.map(median);
  });
  const key = [0, 1, 2].map(k => median(corners.map(c => c[k])));
  const dist = (i: number) => Math.hypot(L[i * 3] - key[0], L[i * 3 + 1] - key[1], L[i * 3 + 2] - key[2]);
  if (corners.some(c => Math.hypot(c[0] - key[0], c[1] - key[1], c[2] - key[2]) > tolerance * BORDER_SLACK)) throw new Error(NO_FLAT);

  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  if (border.filter(i => dist(i) <= tolerance * BORDER_SLACK).length < border.length * FLAT_SHARE) throw new Error(NO_FLAT);

  // Flood in from the border: the background is what it reaches.
  const bg = new Uint8Array(n);
  const stack: number[] = [];
  for (const i of border) if (!bg[i] && dist(i) <= tolerance) { bg[i] = 1; stack.push(i); }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w, y = (i - x) / w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
      if (j >= 0 && !bg[j] && dist(j) <= tolerance) { bg[j] = 1; stack.push(j); }
  }

  // Alpha ramps from the background up to `feather` px in; the edge band's colour is copied from
  // the nearest pixel past it. Both come from one breadth-first walk away from the background.
  const depth = new Uint16Array(n);      // steps from the background: 0 = background
  let wave: number[] = [];
  for (let i = 0; i < n; i++) if (bg[i]) wave.push(i); else depth[i] = 0xffff;
  const reach = Math.ceil(feather);
  const colour = Uint8ClampedArray.from(rgba);
  for (let d = 1; d <= reach && wave.length; d++) {
    const next: number[] = [];
    for (const i of wave) {
      const x = i % w, y = (i - x) / w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && depth[j] === 0xffff) { depth[j] = d; next.push(j); }
    }
    wave = next;
  }
  // What the walk did not reach is the interior. Pull its colour outward, band by band, into the pixels that touch the background.
  const source = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) if (!bg[i] && depth[i] === 0xffff) source[i] = i;
  for (let d = reach; d >= 1; d--) {
    for (let i = 0; i < n; i++) {
      if (depth[i] !== d) continue;
      const x = i % w, y = (i - x) / w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && source[j] >= 0 && (depth[j] === 0xffff || depth[j] > d)) { source[i] = source[j]; break; }
    }
  }

  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < n; i++) {
    let a: number;
    if (bg[i]) a = 0;
    else if (depth[i] === 0xffff || feather === 0) a = 255;
    else a = Math.round(255 * depth[i] / (feather + 1));
    if (a > 0 && depth[i] !== 0xffff && source[i] >= 0) {
      const s = source[i] * 4;
      colour[i * 4] = rgba[s]; colour[i * 4 + 1] = rgba[s + 1]; colour[i * 4 + 2] = rgba[s + 2];
    }
    colour[i * 4 + 3] = a;
    if (a > 0) { const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error(NO_FLAT);

  const box = { x: Math.max(0, x0 - MARGIN), y: Math.max(0, y0 - MARGIN), w: 0, h: 0 };
  box.w = Math.min(w, x1 + 1 + MARGIN) - box.x;
  box.h = Math.min(h, y1 + 1 + MARGIN) - box.y;
  const data = new Uint8ClampedArray(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++)
    data.set(colour.subarray(((box.y + y) * w + box.x) * 4, ((box.y + y) * w + box.x + box.w) * 4), y * box.w * 4);
  return { data, w: box.w, h: box.h, box };
}

/** A PNG with alpha: `src` with its flat background removed and cropped to the product. */
export async function keyOut(src: string, opts: KeyOptions = {}): Promise<Blob> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const keyed = keyPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, opts);

  const out = document.createElement('canvas');
  out.width = keyed.w; out.height = keyed.h;
  out.getContext('2d')!.putImageData(new ImageData(keyed.data, keyed.w, keyed.h), 0, 0);
  return new Promise((ok, bad) => out.toBlob(b => b ? ok(b) : bad(new Error('the browser made no PNG')), 'image/png'));
}
