/** A module of an asset as a GIF, for `/api/gif/`.
 *
 *  The page draws one slide of one module at a time (`/?shot=<asset>&s=<session>
 *  &module=<module>&slide=<n>`: the page is the module, at full size). Each slide
 *  is photographed the way every export is (`shoot()`), and the PNGs become a
 *  GIF through `renderGif`. The GIF lands in the session's export folder.
 *
 *  Only one GIF is made at a time. Chrome per slide, plus the render page's
 *  own Chrome, plus a PNG export's four (see `shot.ts`), is what stalls a
 *  machine: a second request waits for the first. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPORTS, openPage, shoot } from '../shot.ts';
import { fileFor } from './files.ts';
import { renderGif, slidesRecipe, type RenderGifOpts } from './index.ts';

export type GifOpts = {
  /** The studio the page is served from: `http://localhost:5188`. */
  origin: string;
  /** How many slides the module has; the page shows them 1..n. */
  slides: number;
  /** The module's own size: what a slide's page is opened at. */
  box: { w: number; h: number };
  motion?: Parameters<typeof slidesRecipe>[2];
};

/** What the route reaches out to, so a test can stand in for Chrome. */
export type GifDeps = { shoot: typeof shoot; page: RenderGifOpts['page'] };

const GIF_DIR = dirname(fileURLToPath(import.meta.url));
export const FFMPEG = process.env.SAC_FFMPEG ?? 'ffmpeg';
const safe = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');

let queue: Promise<unknown> = Promise.resolve();
export const oneAtATime = <T>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(job);
  queue = run.catch(() => undefined);
  return run;
};

/** The GIF's path: `EXPORTS/<session>/<asset>-<module>.gif`. */
export const gifFor = (session: string, assetId: string, moduleId: string, opts: GifOpts,
                       deps: GifDeps = { shoot, page: openPage }): Promise<string> =>
  oneAtATime(async () => {
    const scratch = mkdtempSync(join(tmpdir(), 'sac-gif-'));
    try {
      const pngs: string[] = [];
      let size: { w: number; h: number } | undefined;
      for (let n = 1; n <= opts.slides; n++) {
        const url = `${opts.origin}/?shot=${encodeURIComponent(assetId)}&s=${encodeURIComponent(session)}`
          + `&module=${encodeURIComponent(moduleId)}&slide=${n}`;
        const file = join(scratch, `${n}.png`);
        let got = await deps.shoot(url, opts.box.w, opts.box.h, file, { small: false });
        if (!got.ok) got = await deps.shoot(url, opts.box.w, opts.box.h, file, { small: false });
        if (!got.ok) throw new Error(`slide ${n} of ${opts.slides}: ${got.error}`);
        // `shoot()` photographs whatever is there when the page never says it is ready (a dead origin gives
        // Chrome's error page); a module that drew has addressable parts, so none means nothing was drawn.
        if (!got.parts.length) throw new Error(`slide ${n} of ${opts.slides}: the page drew nothing (is ${opts.origin} up, and the module id right?)`);
        // The page measures itself, so the GIF is what was drawn, and every slide has to agree.
        if (size && (got.w !== size.w || got.h !== size.h))
          throw new Error(`slide ${n} drew ${got.w}x${got.h} where slide 1 drew ${size.w}x${size.h}`);
        size = { w: got.w, h: got.h };
        pngs.push(file);
      }
      if (!size) throw new Error('a GIF needs at least one slide');

      const { gif } = await renderGif(slidesRecipe(pngs, size, opts.motion),
        { page: deps.page, files: fileFor, assets: GIF_DIR, ffmpeg: FFMPEG });
      const dir = join(EXPORTS, session);
      mkdirSync(dir, { recursive: true });
      const out = join(dir, `${safe(assetId)}-${safe(moduleId)}.gif`);
      writeFileSync(out, gif);
      return out;
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });
