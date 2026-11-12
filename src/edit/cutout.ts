/** A product cut out of its photo, stored in the file store: a cut-out layer's picture, or a photo slot's. By the
 *  background remover (server/cutout.ts: BiRefNet, once setup has fetched its model), kept by its source so it's made
 *  once, ever; until then by the colour keyer here (key.ts) -- not kept, so it's made properly once the model is in.
 *  A picture neither can cut is kept as it is. */
import { keyOut } from '../gif/key';

const done = new Map<string, Promise<string>>();

const store = (body: Blob) => fetch('/api/gif/file', { method: 'POST', body })
  .then(r => r.ok ? r.json() as Promise<{ src: string }> : r.json().then(e => { throw new Error(e.error ?? r.statusText); }))
  .then(r => r.src);

/** Work still under way on this page -- a cut-out being made, a photo being placed round its subject:
 *  the export waits for none (server/shot.ts SETTLED), or it photographs a slot half done. */
export const pending = (by: number) => { const w = globalThis as { __cutting?: number }; w.__cutting = (w.__cutting ?? 0) + by; };

/** The cut-out's address, or the picture's own when it can't be cut out. */
export function cutOut(src: string): Promise<string> {
  if (!done.has(src)) {
    pending(1);
    done.set(src, make(src).catch(() => src).finally(() => pending(-1)));
  }
  return done.get(src)!;
}

const keyOf = async (src: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(src)))]
  .slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');

async function make(src: string): Promise<string> {
  const r = await fetch('/api/cutout', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ src, key: await keyOf(src) }) }).catch(() => null);
  if (r?.ok) return (await r.json() as { src: string }).src;
  return keyOut(src).then(store);
}
