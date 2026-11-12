/** The pictures a GIF is drawn from that are not in the photo library: a keyed
 *  cut-out the browser made, an upload, or a video clip (socials), stored once
 *  by its content under `gif-cache/`.
 *  Also how a recipe's `src` finds its file. */
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { DATA, PUBLIC } from '../paths.ts';

export const CACHE = join(DATA, 'gif-cache');
/** No size limit, pictures or videos: full resolution is the point. (A
 *  Figma video fill takes 100 MB at most; that's Figma's limit, met there.) */
const URL_PREFIX = '/api/gif/file/';
const NAME = /^[0-9a-f]{16}\.(png|jpg|mp4|mov|webm)$/;

/** What the bytes are by their first bytes, not by what the client called them. */
const kindOf = (b: Buffer) =>
  b.length > 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'png'
    : b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpg'
    // An ISO media file (MP4, or QuickTime by its brand) and Matroska's WebM.
    : b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp' ? (b.toString('latin1', 8, 10) === 'qt' ? 'mov' : 'mp4')
    : b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3 ? 'webm' : null;

export const isVideo = (name: string) => /\.(mp4|mov|webm)$/.test(name);

/** The request's body as bytes. */
export const readBytes = (req: IncomingMessage) => new Promise<Buffer>((ok, bad) => {
  const parts: Buffer[] = [];
  req.on('data', (c: Buffer) => parts.push(c));
  req.on('end', () => ok(Buffer.concat(parts)));
  req.on('error', bad);
});

/** Keep a PNG, JPEG or video under its own hash; the same bytes are the same file. */
export function storeFile(bytes: Buffer): { src: string } {
  const kind = kindOf(bytes);
  if (!kind) throw new TypeError('only PNG and JPEG pictures and MP4, MOV and WebM videos are kept');
  const name = `${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.${kind}`;
  mkdirSync(CACHE, { recursive: true });
  const file = join(CACHE, name);
  if (!existsSync(file)) writeFileSync(file, bytes);
  return { src: URL_PREFIX + name };
}

/** The stored file for `/api/gif/file/<name>`, or null when it is not a name this module made. */
export const storedFile = (name: string) => NAME.test(name) && existsSync(join(CACHE, name)) ? join(CACHE, name) : null;
export const storedName = (pathname: string) => pathname.startsWith(URL_PREFIX) ? pathname.slice(URL_PREFIX.length) : null;

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };

/** A stored file to the browser, in byte ranges when asked: Chrome will not seek a video it cannot request ranges of. */
export function sendStored(req: IncomingMessage, res: ServerResponse, file: string) {
  const size = statSync(file).size, type = TYPES[file.slice(file.lastIndexOf('.') + 1)];
  const head = { 'content-type': type, 'accept-ranges': 'bytes',
    'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' };
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
  if (range) {
    const a = range[1] ? Number(range[1]) : 0, b = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    res.writeHead(206, { ...head, 'content-length': b - a + 1, 'content-range': `bytes ${a}-${b}/${size}` });
    return createReadStream(file, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { ...head, 'content-length': size });
  createReadStream(file).pipe(res);
}

/** A recipe `src` to its file: a stored picture, a library photo, or (for the route's own slides) a path already. */
export function fileFor(src: string): string {
  const stored = storedName(src);
  if (stored !== null) {
    const file = storedFile(stored);
    if (!file) throw new Error(`no stored picture ${src}`);
    return file;
  }
  if (src.startsWith('/photos/')) {
    const file = normalize(join(PUBLIC, src));
    if (!file.startsWith(join(PUBLIC, 'photos') + sep)) throw new Error(`not a library photo: ${src}`);
    return file;
  }
  return src;
}

/** A PNG with a transparency channel: what a keyed cut-out must be. */
export function hasAlpha(file: string): boolean {
  const head = readFileSync(file).subarray(0, 33);
  return kindOf(head) === 'png' && (head[25] === 6 || head[25] === 4);
}
