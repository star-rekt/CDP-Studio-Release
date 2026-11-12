/** The background remover's model: BiRefNet lite (MIT), half precision, 115 MB -- not shipped in the app, fetched once
 *  as a step of setting it up (desktop/setup.html; in development, `npm run model:cutout`), into the data folder so an
 *  update never fetches it again. Pinned to one revision and checked against its published SHA-256 before it's kept.
 *  Cut-outs run in the page (src/edit/segment.ts); each is kept here by its source, so it's made once, ever. */
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { serial, writeJson } from './jsonStore.ts';
import { join } from 'node:path';
import { DATA } from './paths.ts';

const REVISION = 'de15b22ba131738a16dff04aab8bdf8dc32e3ac1';
const URL_ = `https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/${REVISION}/onnx/model_fp16.onnx`;
const SIZE = 114_538_221;
const SHA256 = 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402';
export const MODEL = join(DATA, 'models', 'birefnet-lite-fp16.onnx');

type State = { ready: boolean; downloading: boolean; received: number; total: number; error?: string };
let state: State = { ready: existsSync(MODEL), downloading: false, received: 0, total: SIZE };

export const status = (): State => ({ ...state, ready: existsSync(MODEL) });

/** Starts the download (once); `status` follows it. */
export function download(): State {
  if (existsSync(MODEL) || state.downloading) return status();
  state = { ready: false, downloading: true, received: 0, total: SIZE };
  void (async () => {
    const part = `${MODEL}.part`;
    try {
      await mkdir(join(DATA, 'models'), { recursive: true });
      const res = await fetch(URL_);
      if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
      const hash = createHash('sha256'), out = createWriteStream(part);
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        hash.update(chunk); state.received += chunk.length;
        if (!out.write(chunk)) await new Promise(ok => out.once('drain', ok));
      }
      await new Promise<void>((ok, bad) => out.end((e?: Error | null) => e ? bad(e) : ok()));
      const got = hash.digest('hex');
      if (got !== SHA256 || (await stat(part)).size !== SIZE) throw new Error('the downloaded model did not match its published checksum');
      await rename(part, MODEL);
      state = { ...state, ready: true, downloading: false };
    } catch (e) {
      await rm(part, { force: true });
      state = { ...state, downloading: false, error: e instanceof Error ? e.message : String(e) };
    }
  })();
  return status();
}

/** Cut-outs already made, by a hash of their source: the stored picture. */
const CACHE = join(DATA, 'cutouts.json');
const load = async (): Promise<Record<string, string>> => { try { return JSON.parse(await readFile(CACHE, 'utf8')); } catch { return {}; } };
export async function cached(key: string): Promise<string | undefined> { return (await load())[key]; }
export async function remember(key: string, stored: string) {
  await serial(CACHE, async () => { const all = await load(); all[key] = stored; await writeJson(CACHE, all); });
}
