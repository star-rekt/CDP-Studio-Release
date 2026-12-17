/** The first pass's colour check (the user, 2026-12-10: "automatic switching should happen at first pass, dont need a
 *  new button"): one asset drawn as it stands, then again with every line of copy hidden, and each line's colour read
 *  against what's really behind it -- a fill, a scrim, a gradient or a photo alike. A line that doesn't hold where black
 *  or white would is told to switch; the studio writes that as an ordinary colour edit (src/studio/contrastPass.ts).
 *
 *  The bar is the web's: 4.5:1, 3:1 for big type (24 px, or 18.66 px bold). On a photo, what counts is the share of the
 *  line's area where the colour holds: under 90% fails. A line with a shadow is helped by it: it switches only when under
 *  half holds. Either way only to a colour that holds over 90% -- where neither does, the line stays as designed.
 *  No Claude: the page, a screenshot and arithmetic. */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ROOT } from './paths.ts';
import { openPage, SETTLED } from './shot.ts';

const sharpOf = (): typeof import('sharp') => createRequire(join(process.env.SAC_STUDIO_NATIVE ?? join(ROOT, 'node_modules'), 'noop.js'))('sharp');

export const INK = '#121212', PAPER = '#FFFFFF';
/** A line's verdict: switch to `to`, or keep (it holds, or neither colour would). */
export type Verdict = { switch: boolean; to: string };

// Each visible line of copy (not the ones in `skip`: the store's and the email's own nav, footer and notes): its
// colour, size, weight, shadow and line boxes on the sheet.
const READ = (skip: string[]) => `(() => {
  const sheet = document.querySelector('.sheet'); if (!sheet) return null; const s = sheet.getBoundingClientRect();
  const skip = new Set(${JSON.stringify(skip)}), out = [];
  for (const e of sheet.querySelectorAll('.ed[data-id]')) {
    if (skip.has(e.dataset.id) || !e.innerText.trim()) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    const g = document.createRange(); g.selectNodeContents(e);
    const rects = [...g.getClientRects()].filter(r => r.width > 1 && r.height > 1).map(r => [r.left - s.left, r.top - s.top, r.width, r.height]);
    if (rects.length) out.push({ id: e.dataset.id, color: (cs.color.match(/[\\d.]+/g) || []).map(Number), size: parseFloat(cs.fontSize),
      weight: +cs.fontWeight || 400, shadow: cs.textShadow !== 'none', rects });
  }
  return { w: s.width, h: s.height, lines: out };
})()`;
const HIDE = `(() => { const st = document.createElement('style'); st.textContent =
  '.sheet .ed, .sheet .ed * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }';
  document.head.appendChild(st); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`;

const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const INK_L = lum([0x12, 0x12, 0x12]), PAPER_L = 1;

/** Each pixel's luminance behind the boxes (inset off their anti-aliased edges; a big box sampled, ~4000 points). */
function behind(px: Buffer, W: number, H: number, boxes: number[][]) {
  const ls: number[] = [];
  for (const [x, y, w, h] of boxes) {
    const x0 = Math.max(0, Math.round(x + 1)), y0 = Math.max(0, Math.round(y + 1)), x1 = Math.min(W, Math.round(x + w - 1)), y1 = Math.min(H, Math.round(y + h - 1));
    const step = Math.max(1, Math.round(Math.sqrt(((x1 - x0) * (y1 - y0)) / 4000)));
    for (let j = y0; j < y1; j += step) for (let i = x0; i < x1; i += step) { const k = (j * W + i) * 4; ls.push(lum([px[k], px[k + 1], px[k + 2]])); }
  }
  return ls;
}
const share = (l: number, ls: number[], bar: number) => ls.filter(b => ratio(l, b) >= bar).length / ls.length;

/** One asset of a saved campaign, drawn by the studio at `origin`: what each of its lines should do. */
export async function contrastOf(origin: string, session: string, asset: { id: string; size: [number, number] }, skip: string[]) {
  const page = await openPage(`${origin}/?shot=${encodeURIComponent(asset.id)}&s=${encodeURIComponent(session)}`,
    asset.size[0], Math.min(asset.size[1] || 1000, 1400));
  try {
    const st = await page.eval(SETTLED, { ms: 240_000, what: `${asset.id} never finished drawing` }) as { failed?: string } | undefined;
    if (st?.failed) throw new Error(st.failed);
    const got = await page.eval(READ(skip), { ms: 30_000 }) as { w: number; h: number;
      lines: { id: string; color: number[]; size: number; weight: number; shadow: boolean; rects: number[][] }[] } | null;
    if (!got) throw new Error('nothing drawn');
    await page.eval(HIDE);
    const W = Math.round(got.w), H = Math.round(got.h);
    const png = await page.screenshot({ clip: { x: 0, y: 0, width: W, height: H, scale: 1 }, ms: 60_000 });
    const { data: px, info } = await sharpOf()(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const out: Record<string, Verdict> = {};
    for (const t of got.lines) {
      const ls = behind(px, info.width, info.height, t.rects); if (!ls.length) continue;
      const bar = t.size >= 24 || (t.size >= 18.66 && t.weight >= 700) ? 3 : 4.5;
      // (To whichever of black and white holds more of it: a red line on white goes black, not white.)
      const now = share(lum(t.color), ls, bar), onInk = share(INK_L, ls, bar), onPaper = share(PAPER_L, ls, bar);
      const to = onPaper > onInk ? PAPER : INK, then = Math.max(onInk, onPaper);
      // (The same line drawn twice -- a button's words over its own picture -- goes by its worse reading.)
      const v = { switch: now < (t.shadow ? 0.5 : 0.9) && then >= 0.9, to };
      out[t.id] = out[t.id] && !out[t.id].switch ? out[t.id] : v;
    }
    return out;
  } finally { await page.close(); }
}
