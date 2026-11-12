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
import { NODE_BIN, needed as needsRuntime, status as runtimeStatus } from './nodeRuntime.ts';
import { spawn, type ChildProcess } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

type Ort = typeof import('onnxruntime-node');
type Sharp = typeof import('sharp');
const S = 1024, MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225], MARGIN = 8, LONG = 2400;

const native = () => process.env.SAC_STUDIO_NATIVE ?? join(ROOT, 'node_modules');
const nativeRequire = () => createRequire(join(native(), 'noop.js'));

/** The model's run on a 1 x 3 x S x S input: its mask's logits. In the desktop app, in a plain Node process (the
 *  worker: Electron's V8 refuses onnxruntime's native buffers); anywhere else, here. */
type Infer = (input: Float32Array) => Promise<Float32Array>;
let runtime: Promise<{ sharp: Sharp; infer: Infer }> | null = null;
const load = () => runtime ??= (async () => {
  const sharp = nativeRequire()('sharp') as Sharp;
  if (needsRuntime()) return { sharp, infer: await workerInfer() };
  const ort = nativeRequire()('onnxruntime-node') as Ort;
  const session = await ort.InferenceSession.create(MODEL);
  const infer: Infer = async input => {
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, S, S]) });
    return out[session.outputNames[0]].data as Float32Array;
  };
  return { sharp, infer };
})().catch(e => { runtime = null; throw e; });

/** The worker (cutoutWorker.ts, built beside this file), started once with the app's unpacked native modules -- plain
 *  Node can't read inside app.asar -- and the model; requests by id, as raw frames over its stdin/stdout. Gone (it
 *  crashed, or was killed), the next cut-out starts another. */
let worker: ChildProcess | null = null;
async function workerInfer(): Promise<Infer> {
  const unpacked = native().replace(/app\.asar(?=[\\/]|$)/, 'app.asar.unpacked');
  const script = join(dirname(fileURLToPath(import.meta.url)), 'cutout-worker.mjs');
  const child = spawn(NODE_BIN, [script, unpacked, MODEL], { stdio: ['pipe', 'pipe', 'inherit'] });
  worker = child;
  const pending = new Map<number, { ok: (d: Float32Array) => void; bad: (e: Error) => void }>();
  let next = 0, held = Buffer.alloc(0), started: (() => void) | null = null;
  child.stdout!.on('data', (chunk: Buffer) => {
    held = Buffer.concat([held, chunk]);
    while (held.length >= 12 && held.length >= 12 + held.readUInt32LE(8)) {
      const id = held.readUInt32LE(0), ok = held.readUInt32LE(4) === 1, n = held.readUInt32LE(8);
      const body = held.subarray(12, 12 + n);
      held = held.subarray(12 + n);
      if (id === 0xffffffff) { started?.(); continue; }
      const p = pending.get(id); if (!p) continue;
      pending.delete(id);
      if (ok) p.ok(new Float32Array(body.buffer.slice(body.byteOffset, body.byteOffset + n)));
      else p.bad(new Error(body.toString('utf8') || 'the remover failed'));
    }
  });
  const gone = new Promise<never>((_, bad) => {
    child.once('error', bad);
    child.once('exit', code => {
      const e = new Error(`the remover\u2019s worker stopped (${code})`);
      for (const p of pending.values()) p.bad(e);
      pending.clear(); if (worker === child) { worker = null; runtime = null; }
      bad(e);
    });
  });
  gone.catch(() => {});
  await Promise.race([new Promise<void>(ok => { started = ok; }), gone]);
  return input => new Promise((ok, bad) => {
    const id = next++, head = Buffer.alloc(8);
    head.writeUInt32LE(id, 0); head.writeUInt32LE(input.byteLength, 4);
    pending.set(id, { ok, bad });
    child.stdin!.write(head); child.stdin!.write(new Uint8Array(input.buffer, input.byteOffset, input.byteLength));
  });
}
process.on('exit', () => worker?.kill());

/** Whether cut-outs can be made here: the model fetched, in the desktop app its Node runtime too (nodeRuntime.ts),
 *  and the runtime loadable. */
export async function ready(): Promise<boolean> {
  if (!status().ready || !runtimeStatus().ready) return false;
  try { await load(); return true; } catch { return false; }
}

export async function cutOut(bytes: Buffer): Promise<Buffer> {
  const { sharp, infer } = await load();
  const meta = await sharp(bytes).metadata();
  const fit = Math.min(1, LONG / Math.max(meta.width ?? 1, meta.height ?? 1));
  const W = Math.round((meta.width ?? 1) * fit), H = Math.round((meta.height ?? 1) * fit);
  const rgb = await sharp(bytes).rotate().flatten({ background: '#ffffff' }).resize(W, H).removeAlpha().raw().toBuffer();

  // The model's input: 1024 x 1024, normalised, channels first.
  const px = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } }).resize(S, S, { fit: 'fill' }).raw().toBuffer();
  const data = new Float32Array(3 * S * S);
  for (let p = 0; p < S * S; p++) for (let c = 0; c < 3; c++) data[c * S * S + p] = (px[p * 3 + c] / 255 - MEAN[c]) / STD[c];
  const logits = await infer(data);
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
