/** A product cut out of its photo by BiRefNet lite (MIT; the model fetched once at setup, cutoutModel.ts), on this
 *  machine through ONNX Runtime -- found by what the subject is, not by its colour, so a white goggle on a white page
 *  keeps its rim, and its edge is the model's own soft mask. Worked at up to 2400 px on the long side; the PNG is
 *  cropped to the product plus a margin, as the colour keyer's was (src/gif/key.ts, the page's fallback).
 *
 *  The two native modules it needs (onnxruntime-node, sharp) load only when a cut-out is asked for: from the desktop
 *  app's own package (SAC_STUDIO_NATIVE, set by desktop/main.cjs -- the content clone the server runs from has no
 *  node_modules) or the project's in development. Missing, the page cuts by colour instead. */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ROOT } from './paths.ts';
import { MODEL, status } from './cutoutModel.ts';

type Ort = typeof import('onnxruntime-node');
type Sharp = typeof import('sharp');
const S = 1024, MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225], MARGIN = 8, LONG = 2400;

let runtime: Promise<{ ort: Ort; sharp: Sharp; session: import('onnxruntime-node').InferenceSession }> | null = null;
const load = () => runtime ??= (async () => {
  const from = createRequire(join(process.env.SAC_STUDIO_NATIVE ?? join(ROOT, 'node_modules'), 'noop.js'));
  const ort = from('onnxruntime-node') as Ort, sharp = from('sharp') as Sharp;
  const session = await ort.InferenceSession.create(MODEL);
  return { ort, sharp, session };
})().catch(e => { runtime = null; throw e; });

/** Whether cut-outs can be made here: the model fetched and the runtime loadable. Not inside the desktop app's own
 *  process: Electron's memory cage refuses onnxruntime's native buffers and the whole app dies on the first cut-out
 *  (exit 133) -- there the page cuts by colour instead, until the remover runs in its own Node process. */
export async function ready(): Promise<boolean> {
  if (process.versions.electron) return false;
  if (!status().ready) return false;
  try { await load(); return true; } catch { return false; }
}

export async function cutOut(bytes: Buffer): Promise<Buffer> {
  const { ort, sharp, session } = await load();
  const meta = await sharp(bytes).metadata();
  const fit = Math.min(1, LONG / Math.max(meta.width ?? 1, meta.height ?? 1));
  const W = Math.round((meta.width ?? 1) * fit), H = Math.round((meta.height ?? 1) * fit);
  const rgb = await sharp(bytes).rotate().flatten({ background: '#ffffff' }).resize(W, H).removeAlpha().raw().toBuffer();

  // The model's input: 1024 x 1024, normalised, channels first.
  const px = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } }).resize(S, S, { fit: 'fill' }).raw().toBuffer();
  const data = new Float32Array(3 * S * S);
  for (let p = 0; p < S * S; p++) for (let c = 0; c < 3; c++) data[c * S * S + p] = (px[p * 3 + c] / 255 - MEAN[c]) / STD[c];
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', data, [1, 3, S, S]) });
  const logits = out[session.outputNames[0]].data as Float32Array;
  const mask = Buffer.alloc(S * S);
  for (let p = 0; p < S * S; p++) mask[p] = Math.round(255 / (1 + Math.exp(-logits[p])));
  // The mask drawn up to the picture's size, smoothly: its alpha.
  const alpha = await sharp(mask, { raw: { width: S, height: S, channels: 1 } }).resize(W, H, { kernel: 'lanczos3' })
    .toColourspace('b-w').extractChannel(0).raw().toBuffer();

  const rgba = Buffer.alloc(W * H * 4);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < W * H; i++) {
    rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = alpha[i];
    if (alpha[i] > 8) { const x = i % W, y = (i - x) / W; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error('no subject found');
  const left = Math.max(0, x0 - MARGIN), top = Math.max(0, y0 - MARGIN);
  return sharp(rgba, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left, top, width: Math.min(W, x1 + 1 + MARGIN) - left, height: Math.min(H, y1 + 1 + MARGIN) - top }).png().toBuffer();
}
