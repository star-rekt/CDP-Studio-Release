/** A Node runtime for the background remover, inside the desktop app: Electron's own V8 refuses onnxruntime's native
 *  buffers (its memory cage -- the app died on the first cut-out), so the model runs in a plain Node process instead
 *  (cutoutWorker.ts). Like the model, it's no part of the installer: fetched once as a step of setting up, into the
 *  data folder, so an update never fetches it again. One pinned release, checked against nodejs.org's published
 *  SHA-256 before it's kept; only its `node` binary is unpacked. macOS only (the studio's designers are all on it). */
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { chmod, mkdir, rm, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { DATA } from './paths.ts';

const VERSION = 'v24.21.0';
const NAME = `node-${VERSION}-darwin-${process.arch === 'arm64' ? 'arm64' : 'x64'}`;
const BASE = `https://nodejs.org/dist/${VERSION}`;
const DIR = join(DATA, 'runtime', NAME);
export const NODE_BIN = join(DIR, 'node');

type State = { ready: boolean; downloading: boolean; received: number; total: number; error?: string };
let state: State = { ready: existsSync(NODE_BIN), downloading: false, received: 0, total: 0 };

/** Only the desktop app on a Mac needs it; anywhere else it counts as ready (the remover runs in-process). */
export const needed = () => !!process.versions.electron && process.platform === 'darwin';
export const status = (): State => ({ ...state, ready: !needed() || existsSync(NODE_BIN) });

/** Starts the download (once); `status` follows it. */
export function download(): State {
  if (!needed() || existsSync(NODE_BIN) || state.downloading) return status();
  state = { ready: false, downloading: true, received: 0, total: 0 };
  void (async () => {
    const part = join(DATA, 'runtime', `${NAME}.tar.gz.part`);
    try {
      const sums = await fetch(`${BASE}/SHASUMS256.txt`).then(r => r.ok ? r.text() : Promise.reject(new Error(`checksums ${r.status}`)));
      const want = sums.split('\n').map(l => l.trim().split(/\s+/)).find(([, f]) => f === `${NAME}.tar.gz`)?.[0];
      if (!want) throw new Error(`no published checksum for ${NAME}`);
      await mkdir(join(DATA, 'runtime'), { recursive: true });
      const res = await fetch(`${BASE}/${NAME}.tar.gz`);
      if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
      state.total = Number(res.headers.get('content-length')) || 0;
      const hash = createHash('sha256'), out = createWriteStream(part);
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        hash.update(chunk); state.received += chunk.length;
        if (!out.write(chunk)) await new Promise(ok => out.once('drain', ok));
      }
      await new Promise<void>((ok, bad) => out.end((e?: Error | null) => e ? bad(e) : ok()));
      if (hash.digest('hex') !== want) throw new Error('the downloaded runtime did not match its published checksum');
      // Only bin/node, into its own folder.
      await rm(DIR, { recursive: true, force: true });
      await mkdir(DIR, { recursive: true });
      await new Promise<void>((ok, bad) => execFile('tar', ['-xzf', part, '-C', DIR, '--strip-components', '2', `${NAME}/bin/node`],
        e => e ? bad(e) : ok()));
      await chmod(NODE_BIN, 0o755);
      if (!(await stat(NODE_BIN)).size) throw new Error('the runtime came out empty');
      await rm(part, { force: true });
      state = { ...state, ready: true, downloading: false };
    } catch (e) {
      await rm(part, { force: true });
      state = { ...state, downloading: false, error: e instanceof Error ? e.message : String(e) };
    }
  })();
  return status();
}
