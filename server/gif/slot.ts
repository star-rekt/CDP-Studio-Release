/** A photo slot as one `.gif`, the way the page shows it: everything in the slot
 *  together, whatever is behind it included.
 *
 *  A slot can hold a GIF over another GIF, and a clear cut-out shows the design
 *  behind the slot. The gif-lab's page draws neither, so this photographs the
 *  export page itself: it opens the asset once, finds the slot's box and the
 *  GIFs inside it (`[data-recipe]`, the validated gif-lab recipes), and for each
 *  moment asks the page to set every GIF to that time (`window.__gifTime`) and
 *  photographs the slot. The GIFs each loop on their own; the file runs for the
 *  loops' common multiple (loop.mjs), so it joins up.
 *
 *  A slot holding a clip (a Video, or a GIF with a clip in it) is an `.mp4`, not a `.gif`: it is
 *  photographed every 1/30 s over the same length, and encoded as H.264 (encodeMp4). A GIF of stills
 *  can be asked for as an `.mp4` too (`as: 'mp4'`, for socials, which take video and not GIFs).
 *  The result has `gif` or `mp4`, never both; a slot of stills not asked for as video is exactly the
 *  `.gif` it always was. */
import type { Page } from '../shot.ts';
import { openPage, SETTLED } from '../shot.ts';
import { durationOf, schedule, hasVideo } from './timeline.mjs';
import { loopLength, moments } from './loop.mjs';
import { encodeGif, encodeMp4 } from './encode.mjs';
import type { Recipe } from './validate.mjs';
import { FFMPEG, oneAtATime } from './route.ts';

export type SlotOpts = {
  /** The studio the page is served from. */
  origin: string;
  /** The asset's own size, which the page is opened at (not what is photographed: that is the slot). */
  size?: [number, number];
  /** An `.mp4` even when the slot is all stills (a slot with a clip is always one). */
  as?: 'mp4';
};
/** An MP4's rate: frames a second. */
const MP4_FPS = 30;
export type SlotGif = {
  /** The slot as a `.gif` (stills), or as an `.mp4` (a clip in it, or asked for): one of the two. */
  gif?: Buffer; mp4?: Buffer;
  /** How long it runs, seconds; `capped` when the loops' common multiple was past 30 s and it is twice the longest loop instead (they no longer all end together). */
  seconds: number; capped: boolean;
  frames: number;
  /** The slot, in the page's px: the picture's size. */
  box: { x: number; y: number; w: number; h: number };
};
/** What the render reaches out to, so a test can stand in for Chrome. */
export type SlotDeps = { page: (url: string, w: number, h: number) => Promise<Page> };

/** The slot's box and the recipes of every GIF in it, from the page. */
const read = (slot: string) => `(() => {
  const el = document.querySelector('[data-id=' + ${JSON.stringify(JSON.stringify(slot))} + ']');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const x = Math.floor(r.left + scrollX), y = Math.floor(r.top + scrollY);
  return { box: { x, y, w: Math.ceil(r.right + scrollX) - x, h: Math.ceil(r.bottom + scrollY) - y },
    recipes: [...el.querySelectorAll('[data-recipe]')].map(e => JSON.parse(e.dataset.recipe)) };
})()`;

/** One at a time, behind every other GIF. */
export const gifOfSlot = (session: string, assetId: string, slotId: string, opts: SlotOpts,
                          deps: SlotDeps = { page: openPage }): Promise<SlotGif> =>
  oneAtATime(async () => {
    const [w, h] = opts.size ?? [1200, 900];
    const url = `${opts.origin}/?shot=${encodeURIComponent(assetId)}&s=${encodeURIComponent(session)}`;
    const page = await deps.page(url, w, h);
    try {
      const measured = await page.eval(SETTLED, { ms: 30_000, what: 'the page never finished rendering' }) as { failed?: string } | null;
      if (measured?.failed) throw new Error(measured.failed);
      const found = await page.eval(read(slotId)) as { box: SlotGif['box']; recipes: Recipe[] } | null;
      if (!found) throw new Error(`no slot ${slotId} on the page`);
      if (!found.recipes.length) throw new Error(`no GIF in ${slotId}`);
      // A one-picture GIF is a still: it sets no loop and needs no frames of its own.
      const moving = found.recipes.filter(r => r.images.length > 1 || hasVideo(r));
      if (!moving.length) throw new Error(`every GIF in ${slotId} is one picture: a still, not a GIF`);

      const { seconds, capped } = loopLength(moving.map(durationOf));
      const { x, y, w: width, h: height } = found.box;
      if (opts.as === 'mp4' || moving.some(hasVideo)) {
        // Video: the slot every 1/30 s, start to end of the same length.
        const pngs: { png: Buffer }[] = [];
        for (let k = 0, n = Math.max(1, Math.round(seconds * MP4_FPS)); k < n; k++) {
          const t = Math.round((k / MP4_FPS) * 1e4) / 1e4;
          await page.eval(`window.__gifTime(${t}).then(() => true)`, { ms: 15_000, what: `the page did not set the slot to ${t}s` });
          pngs.push({ png: await page.screenshot({ clip: { x, y, width, height, scale: 1 }, ms: 15_000, what: `frame at ${t}s was not captured` }) });
        }
        return { mp4: encodeMp4(pngs, { fps: MP4_FPS, ffmpeg: FFMPEG }), seconds, capped, frames: pngs.length, box: found.box };
      }
      const when = moments(moving.map(r => ({ duration: durationOf(r), times: schedule(r).map(f => f.t) })), seconds);
      const frames: { png: Buffer; delayCs: number }[] = [];
      for (const m of when) {
        await page.eval(`window.__gifTime(${m.t}).then(() => true)`, { ms: 15_000, what: `the page did not set the GIFs to ${m.t}s` });
        frames.push({ png: await page.screenshot({ clip: { x, y, width, height, scale: 1 }, ms: 15_000, what: `frame at ${m.t}s was not captured` }),
          delayCs: m.delayCs });
      }
      const dither = found.recipes.some(r => r.images.some(i => i.background === 'retain'));
      return { gif: encodeGif(frames, { loop: true, dither, ffmpeg: FFMPEG }), seconds, capped, frames: frames.length, box: found.box };
    } catch (e) {
      const said = page.stderr().trim().split('\n').slice(-1)[0];
      throw new Error((e instanceof Error ? e.message : String(e)) + (said ? ` — ${said}` : ''));
    } finally {
      await page.close();
    }
  });
