/** A GIF from a recipe: the engine's one entry point.
 *
 *  A recipe says which pictures, in what order, and how they move; this draws
 *  each moment on the render page in one open Chrome page, photographs it, and
 *  hands the frames to ffmpeg. Nothing here knows where the pictures came from
 *  or where Chrome and ffmpeg live: the app passes in its own page helper
 *  (`openPage`), a way to find a picture's file, the folder holding the render
 *  page, and the ffmpeg binary. The GIF is exactly the recipe's canvas, never
 *  scaled: a designer's frame is the size it is.
 *
 *  The render page loads its pictures over HTTP (a video cannot be seeked
 *  otherwise, which needs Range), so each render runs a small server on a
 *  throwaway 127.0.0.1 port. It serves the three page files and the pictures
 *  the recipe names, and nothing else. */
import { createServer, type Server } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { Page } from '../shot.ts';
import { hasAlpha } from './files.ts';
import { validate, type Recipe } from './validate.mjs';
import { schedule } from './timeline.mjs';
import { encodeGif, inspectGif, type GifInfo } from './encode.mjs';

export type RenderGifOpts = {
  /** The app's `openPage`: one Chrome page, photographed once per frame. */
  page: (url: string, w: number, h: number) => Promise<Page>;
  /** A recipe `src` (the app's name for a picture) to the file that holds it. */
  files: (src: string) => string;
  /** The folder holding `render/index.html`, `render/main.js` and `timeline.mjs`. */
  assets: string;
  /** The ffmpeg binary: a path, or a bare name found on PATH. */
  ffmpeg: string;
};

/** The only files of `assets` the render page asks for. */
const PAGE_FILES = ['render/index.html', 'render/main.js', 'timeline.mjs'];

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
};

/** `/f?p=<name>` serves a picture the recipe named; any other path serves one
 *  of PAGE_FILES. Chrome will not seek a video it cannot request ranges of. */
function serve(assets: string, pictures: Map<string, string>): Promise<Server> {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const page = url.pathname.slice(1);
    const file = url.pathname === '/f' ? pictures.get(url.searchParams.get('p') ?? '')
      : PAGE_FILES.includes(page) ? join(assets, page) : undefined;
    let size = 0;
    try { size = file ? statSync(file).size : 0; } catch { /* a missing file is a 404 */ }
    if (!file || !size) { res.writeHead(404); return res.end(); }
    const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
    const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
    if (range) {
      const a = range[1] ? Number(range[1]) : 0, b = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': b - a + 1,
        'content-range': `bytes ${a}-${b}/${size}` });
      return createReadStream(file, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': size });
    createReadStream(file).pipe(res);
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server)));
}

const BOOT = 'new Promise(r => { const t = () => document.documentElement.dataset.booted ? r(true) : setTimeout(t, 30); t(); })';

/** Photograph every moment of a recipe and encode the frames. A cut-out is the
 *  picture with its background already keyed out (a PNG with alpha, made in the
 *  browser first): one that is not is refused rather than drawn with its
 *  background. A transparent canvas is refused too: the page helper has no
 *  transparent capture, and rendering one opaque would be wrong. */
export async function renderGif(recipe: unknown, opts: RenderGifOpts): Promise<{ gif: Buffer; info: GifInfo; ms: number }> {
  const started = Date.now();
  const r = validate(recipe);
  for (const i of r.images) if (i.background === 'cutout' && !hasAlpha(opts.files(i.src)))
    throw new Error(`renderGif: ${i.src} is a cut-out but has no alpha: key its background out first`);
  if (r.canvas.background.type === 'none') throw new Error('renderGif: a transparent canvas is not available in the app');

  // The render page asks for pictures by name; the recipe's own names stay out of its URLs.
  const pictures = new Map<string, string>();
  const named = (src: string) => {
    const name = `${pictures.size}${extname(src).toLowerCase()}`;
    pictures.set(name, opts.files(src));
    return name;
  };
  const drawn: Recipe = {
    ...r,
    canvas: { ...r.canvas, background: r.canvas.background.type === 'image'
      ? { ...r.canvas.background, value: named(r.canvas.background.value) } : r.canvas.background },
    images: r.images.map(i => ({ ...i, src: named(i.src) })),
    static: r.static.map(s => s.src ? { ...s, src: named(s.src) } : s),
  };

  const server = await serve(opts.assets, pictures);
  let page: Page | null = null;
  try {
    const port = (server.address() as { port: number }).port;
    page = await opts.page(`http://127.0.0.1:${port}/render/index.html`, r.canvas.w, r.canvas.h);
    await page.eval(BOOT, { ms: 10_000, what: 'the render page did not start' });
    await page.eval(`window.load(${JSON.stringify(drawn)}).then(() => true)`,
      { ms: 60_000, what: 'images or video did not load' });

    const frames: { png: Buffer; delayCs: number }[] = [];
    for (const f of schedule(r)) {
      await page.eval(`window.draw(${f.t}).then(() => true)`, { ms: 15_000, what: `frame at ${f.t}s did not draw` });
      frames.push({ png: await page.screenshot({ ms: 15_000, what: `frame at ${f.t}s was not captured` }), delayCs: f.delayCs });
    }
    const gif = encodeGif(frames, { loop: r.motion.loop, dither: r.dither, ffmpeg: opts.ffmpeg });
    return { gif, info: inspectGif(gif), ms: Date.now() - started };
  } catch (e) {
    const said = page?.stderr().trim().split('\n').slice(-1)[0];
    throw new Error((e instanceof Error ? e.message : String(e)) + (said ? ` — ${said}` : ''));
  } finally {
    await page?.close();
    server.close();
  }
}

/** The recipe for a stack of slides: Figma draws a GIF as sibling frames at one
 *  position, so each PNG fills the whole box, one after another. `box` is the
 *  GIF's own size, whatever it is and wherever it sits in an email. Timing is
 *  not in Figma, so the default is a cut every 1.2 s, looping. Dither is on:
 *  a designer's frames are photographs and gradients, which band without it. */
export function slidesRecipe(pngs: string[], box: { w: number; h: number },
    motion: Partial<Pick<Recipe['motion'], 'transition' | 'hold' | 'move' | 'loop' | 'fps' | 'direction' | 'ease'>> = {}) {
  return {
    name: 'slides', dither: true,
    canvas: { w: box.w, h: box.h, background: { type: 'color', value: '#ffffff' } },
    form: 'header', slot: { x: 0, y: 0, w: box.w, h: box.h },
    images: pngs.map(src => ({ src, background: 'retain', fit: 'cover' })),
    motion: { transition: 'cut', hold: 1.2, move: 0, loop: true, ...motion },
  };
}
