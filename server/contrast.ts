/** The first pass's colour check (the user, 2026-12-10: "automatic switching should happen at first pass, dont need a
 *  new button"): one asset drawn as it stands, then again with every line of copy hidden, and each line's colour read
 *  against what's really behind it -- a fill, a scrim, a gradient or a photo alike. A line that doesn't hold where black
 *  or white would is told to switch; the studio writes that as an ordinary colour edit (src/studio/contrastPass.ts).
 *
 *  The bar is the web's: 4.5:1, 3:1 for big type (40 px and up, or 24 px bold). What counts is the worst case under the
 *  line's glyph boxes, not the average: the share of its area where the colour holds, and under 90% (the 10th
 *  percentile pixel under the bar) fails. A shadow doesn't excuse it. The line goes to whichever colour holds best of the
 *  template's own text colours (the other lines of the asset), black and white -- a template colour first on a tie. Where
 *  none holds over 90% the verdict says `stuck`, and the line still goes to the colour that holds clearly more (10 points
 *  or over) than its own does -- better read, if not enough -- else stays as designed.
 *  No Claude: the page, a screenshot and arithmetic. */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ROOT } from './paths.ts';
import { openPage, SETTLED } from './shot.ts';

const sharpOf = (): typeof import('sharp') => createRequire(join(process.env.SAC_STUDIO_NATIVE ?? join(ROOT, 'node_modules'), 'noop.js'))('sharp');

export const INK = '#121212', PAPER = '#FFFFFF';
/** A line's verdict: switch to `to`, or keep (it holds, or no colour would: then `stuck`, with the share it holds). */
export type Verdict = { switch: boolean; to: string; stuck?: boolean; held?: number;
  /** Words no colour reads: a panel behind them (black or white at `alpha`, the least that reaches the bar) and the words in `to`. */
  scrim?: { color: string; alpha: number };
  /** The least panel each pairing needs (null: none will do): what words shared by several assets are settled on. */
  options?: Record<string, number | null>;
  /** The line has a panel the check made, and reads without it: take it off. */
  unscrim?: boolean;
  /** How far a panel reaches past the line's box (px), to cover its words' lines with some room. */
  pad?: number };

/** A few pages kept open (one Chrome each, at most four at a time): the studio takes seconds to load in a browser and well under
 *  one to draw another asset in one that has it loaded. A page unused for a minute is closed. */
type Kept = { origin: string; page: Awaited<ReturnType<typeof openPage>>; busy: boolean; idle?: ReturnType<typeof setTimeout> };
const KEPT: Kept[] = [];
const waiting: (() => void)[] = [];
const LIMIT = 4;
let opening = 0;
async function lease(origin: string, session: string, asset: { id: string; size: [number, number] }) {
  for (;;) {
    const free = KEPT.find(k => !k.busy);
    if (free) {
      free.busy = true; clearTimeout(free.idle);
      if (free.origin !== origin) { await free.page.close().catch(() => {}); KEPT.splice(KEPT.indexOf(free), 1); continue; }
      try {
        await free.page.resize(asset.size[0], Math.min(asset.size[1] || 1000, 1400));
        await free.page.eval(`window.__shotAgain(${JSON.stringify(asset.id)}, ${JSON.stringify(session)})`, { ms: 15_000 });
        return free;
      } catch { await free.page.close().catch(() => {}); KEPT.splice(KEPT.indexOf(free), 1); continue; }
    }
    if (KEPT.length + opening < LIMIT) {
      opening++;
      try {
        const page = await openPage(`${origin}/?shot=${encodeURIComponent(asset.id)}&s=${encodeURIComponent(session)}`,
          asset.size[0], Math.min(asset.size[1] || 1000, 1400), true);
        const k: Kept = { origin, page, busy: true }; KEPT.push(k); return k;
      } finally { opening--; }
    }
    await new Promise<void>(r => waiting.push(r));
  }
}
function release(k: Kept, broken: boolean) {
  if (broken) { void k.page.close().catch(() => {}); KEPT.splice(KEPT.indexOf(k), 1); }
  else { k.busy = false; k.idle = setTimeout(() => { if (!k.busy) { void k.page.close().catch(() => {}); KEPT.splice(KEPT.indexOf(k), 1); } }, 60_000); }
  waiting.shift()?.();
}

// Each visible line of copy (not the ones in `skip`: the store's and the email's own nav, footer and notes): its
// colour, size, weight, shadow and line boxes on the sheet.
const READ = (skip: string[]) => `(() => {
  const sheet = document.querySelector('.sheet'); if (!sheet) return null; const s = sheet.getBoundingClientRect();
  const skips = ${JSON.stringify(skip)}, out = [];
  for (const e of sheet.querySelectorAll('.ed[data-id]')) {
    // (A skipped line is the field itself or one of its words: field/0, field/1.)
    if (skips.some(k => e.dataset.id === k || e.dataset.id.startsWith(k + '/')) || !e.innerText.trim()) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    // (The boxes of its words' own lines, text node by text node: not a wrapper's box, which is wider than the glyphs.)
    const rects = [], w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { if (!n.textContent.trim()) continue; const g = document.createRange(); g.selectNodeContents(n);
      for (const r of g.getClientRects()) if (r.width > 1 && r.height > 1) rects.push([r.left - s.left, r.top - s.top, r.width, r.height]); }
    const eb = e.getBoundingClientRect();
    if (rects.length) out.push({ id: e.dataset.id, box: [eb.left - s.left, eb.top - s.top, eb.width, eb.height], color: (cs.color.match(/[\\d.]+/g) || []).map(Number), size: parseFloat(cs.fontSize),
      weight: +cs.fontWeight || 400, shadow: cs.textShadow !== 'none', rects,
      panel: (() => { const n = cs.backgroundColor.match(/[\\d.]+/g); return !!n && (n.length < 4 || +n[3] > 0.02); })() || cs.backgroundImage !== 'none' });
  }
  return { w: s.width, h: s.height, lines: out };
})()`;
// (CSS background pictures aren't in document.images: each loaded and decoded before anything is read.)
const BACKDROPS = `(async () => {
  const urls = new Set();
  for (const e of document.querySelectorAll('.sheet, .sheet *')) for (const m of getComputedStyle(e).backgroundImage.matchAll(/url\\(["']?([^"')]+)["']?\\)/g)) urls.add(m[1]);
  await Promise.all([...urls].map(u => new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = u; })));
  await Promise.all([...document.images].map(i => i.complete ? null : i.decode().catch(() => null)));
  await document.fonts.ready; await new Promise(r => setTimeout(r, 200)); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
})()`;
const HIDE = `(() => { const st = document.createElement('style'); st.setAttribute('data-contrast', ''); st.textContent =
  '.sheet .ed, .sheet .ed * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }';
  document.head.appendChild(st); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`;

const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const INK_L = lum([0x12, 0x12, 0x12]), PAPER_L = 1;

/** One sampling step for all of a line's boxes (~4000 points over the line): each box counts by its size -- a step of its own
 *  would give a sliver of a box as many points as a whole line of words. */
const stepOf = (boxes: number[][]) => Math.max(1, Math.round(Math.sqrt(boxes.reduce((s, [, , w, h]) => s + Math.max(0, w - 2) * Math.max(0, h - 2), 0) / 4000)));
/** Each pixel's luminance behind the boxes (inset off their anti-aliased edges; a big line sampled, ~4000 points). */
function behind(px: Buffer, W: number, H: number, boxes: number[][], y0s = 0) {
  const ls: number[] = [], step = stepOf(boxes);
  for (const [x, y0box, w, h] of boxes) {
    const y = y0box - y0s;
    const x0 = Math.max(0, Math.round(x + 1)), y0 = Math.max(0, Math.round(y + 1)), x1 = Math.min(W, Math.round(x + w - 1)), y1 = Math.min(H, Math.round(y + h - 1));
    for (let j = y0; j < y1; j += step) for (let i = x0; i < x1; i += step) { const k = (j * W + i) * 4; ls.push(lum([px[k], px[k + 1], px[k + 2]])); }
  }
  return ls;
}
/** The same pixels as rgb triples, for what a panel over them would make of them. */
function behindRgb(px: Buffer, W: number, H: number, boxes: number[][], y0s = 0) {
  const out: number[][] = [], step = stepOf(boxes);
  for (const [x, y0box, w, h] of boxes) {
    const y = y0box - y0s;
    const x0 = Math.max(0, Math.round(x + 1)), y0 = Math.max(0, Math.round(y + 1)), x1 = Math.min(W, Math.round(x + w - 1)), y1 = Math.min(H, Math.round(y + h - 1));
    for (let j = y0; j < y1; j += step) for (let i = x0; i < x1; i += step) { const k = (j * W + i) * 4; out.push([px[k], px[k + 1], px[k + 2]]); }
  }
  return out;
}
/** The 10th-percentile contrast of a colour over the luminances. */
const p10 = (l: number, ls: number[]) => { const r = ls.map(b => ratio(l, b)).sort((a, b) => a - b); return r[Math.floor(r.length * 0.1)] ?? 0; };
/** The least panel (black or white, in steps of 5%) that brings the words to the bar over 95% of the pixels (a margin on the
 *  90% asked, for the steps and the sampling), for each pairing -- light words on black, dark words on white -- null where even
 *  90% won't. */
function scrimOptions(rgb: number[][], bar: number) {
  const out: Record<string, number | null> = {};
  for (const [color, tl, c] of [['#000000', PAPER_L, 0], ['#FFFFFF', INK_L, 255]] as const) {
    out[color] = null;
    for (let a = 0; a <= 0.9001; a += 0.05) {
      const ls = rgb.map(p => lum(p.map(v => v * (1 - a) + c * a)));
      if (share(tl, ls, bar) >= 0.95) { out[color] = Math.round(a * 100) / 100; break; }
    }
  }
  return out;
}
const share = (l: number, ls: number[], bar: number) => ls.filter(b => ratio(l, b) >= bar).length / ls.length;

/** One asset of a saved campaign, drawn by the studio at `origin`: what each of its lines should do. */
export async function contrastOf(origin: string, session: string, asset: { id: string; size: [number, number] }, skip: string[], madeBg: string[] = []) {
  const T0 = Date.now(), tick = (m: string) => { if (process.env.SAC_CONTRAST_LOG) console.error('contrast', asset.id, m, Date.now() - T0, 'ms'); };
  const kept = await lease(origin, session, asset), page = kept.page;
  let broken = true;
  try {
    tick('opened');
    const st = await page.eval(SETTLED, { ms: 240_000, what: `${asset.id} never finished drawing` }) as { failed?: string } | undefined;
    if (st?.failed) throw new Error(st.failed);
    tick('settled');
    await page.eval(BACKDROPS, { ms: 60_000 });
    tick('backdrops');
    // (The panels the check made earlier are taken off while measuring: whether they're still needed is what's asked.)
    if (madeBg.length) await page.eval(`(() => { const st = document.createElement('style'); st.setAttribute('data-contrast', ''); st.textContent =
      ${JSON.stringify(madeBg.map(id => `[data-id="${id.replace(/"/g, '\\"')}"]`).join(',') + '{ background: none !important; box-shadow: none !important; }')}; document.head.appendChild(st);
      return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`);
    // (Read with the words showing: their colours, sizes and boxes; then hidden, to see what's behind.)
    const got = await page.eval(READ(skip), { ms: 30_000 }) as { w: number; h: number;
      lines: { id: string; box: number[]; color: number[]; size: number; weight: number; shadow: boolean; rects: number[][]; panel: boolean }[] } | null;
    if (!got) throw new Error('nothing drawn');
    const W = Math.round(got.w), H = Math.round(got.h);
    // (Every line, on a picture or on a fill -- a fill can show where a picture doesn't reach. Bands of the sheet, one per run
    // of lines: the screenshots are of those rows, not the whole sheet.)
    // (A line's rows on the sheet, clipped to it; one that isn't on the sheet at all is not drawn, and not in question.)
    const top = (l: { rects: number[][] }) => Math.max(0, Math.floor(Math.min(...l.rects.map(r => r[1])) - 2));
    const foot = (l: { rects: number[][] }) => Math.min(H, Math.ceil(Math.max(...l.rects.map(r => r[1] + r[3])) + 2));
    const lines = got.lines.filter(l => top(l) < foot(l));
    const spans = lines.map(l => [top(l), foot(l)]).sort((a, b) => a[0] - b[0]);
    const bands: number[][] = [];
    for (const sp of spans) { const last = bands[bands.length - 1]; if (last && sp[0] <= last[1] + 60) last[1] = Math.max(last[1], sp[1]); else bands.push([...sp]); }
    tick('read');
    await page.eval(HIDE);
    const lag = () => new Promise(r => setTimeout(r, 350));
    // (One after the other: Chrome mixes up captures asked for together.)
    const drawAll = async () => {
      const got: { y0: number; data: Buffer; width: number; height: number }[] = [];
      for (const [y0, y1] of bands) {
        const png = await page.screenshot({ clip: { x: 0, y: y0, width: W, height: Math.max(2, y1 - y0), scale: 1 }, ms: 60_000 });
        const r = await sharpOf()(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        got.push({ y0, data: r.data, width: r.info.width, height: r.info.height });
      }
      return got;
    };
    // (Measured on a picture that has stopped changing: two drawings a moment apart must agree, else once more -- never on one
    // caught mid-load.)
    let shots = bands.length ? await drawAll() : [], steady = !bands.length;
    for (let i = 0; i < 8 && !steady; i++) {
      await lag();
      const next = await drawAll();
      steady = next.every((b, j) => { let diff = 0, n = 0; const a = shots[j].data;
        for (let k = 0; k < a.length; k += 28) { n++; if (Math.abs(a[k] - b.data[k]) + Math.abs(a[k + 1] - b.data[k + 1]) + Math.abs(a[k + 2] - b.data[k + 2]) > 48) diff++; }
        return diff / n < 0.002; });
      shots = next;
    }
    tick('steady');
    if (!steady) throw new Error('the picture kept changing');
    const bandOf = (l: { rects: number[][] }) => shots[bands.findIndex(([y0, y1]) => top(l) >= y0 && top(l) <= y1)];
    const out: Record<string, Verdict> = {};
    // (The template's own text colours: every colour the asset's lines are drawn in, as the design set them.)
    const hex = (c: number[]) => '#' + c.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase();
    const cands = new Map<string, number>();
    for (const t of lines) if (t.color[3] === undefined || t.color[3] >= 0.99) cands.set(hex(t.color), lum(t.color));
    cands.set(INK, INK_L).set(PAPER, PAPER_L);
    for (const t of lines) {
      const bd = bandOf(t), ls = behind(bd.data, bd.width, bd.height, t.rects, bd.y0); if (!ls.length) continue;
      const bar = t.size >= 40 || (t.size >= 24 && t.weight >= 700) ? 3 : 4.5;
      // (To whichever colour holds most of it: the asset's own text colours, then black, then white -- a red line on white
      // goes black, not white. A tie goes to the earlier.)
      const now = share(lum(t.color), ls, bar);
      let to = '', then = 0;
      for (const [c, l] of cands) { const h = share(l, ls, bar); if (h > then + 1e-9) { then = h; to = c; } }
      const holds = now >= 0.9;
      // (Never to a colour that reads worse at its worst than the one it has.)
      const better = then >= 0.9 || (then >= now + 0.1 && p10(cands.get(to) ?? 0, ls) > p10(lum(t.color), ls));
      const v: Verdict = { switch: !holds && better, to, ...(!holds && then < 0.9 ? { stuck: true } : {}), held: Math.round(Math.max(now, then) * 100) / 100 };
      const opts = t.panel ? null : scrimOptions(behindRgb(bd.data, bd.width, bd.height, t.rects, bd.y0), bar);
      if (opts) v.options = opts;
      // (A panel is the line's own box; the words' lines can reach past it: padded to cover them, and a little more.)
      const reach = Math.max(0, t.box[0] - Math.min(...t.rects.map(r => r[0])), t.box[1] - Math.min(...t.rects.map(r => r[1])),
        Math.max(...t.rects.map(r => r[0] + r[2])) - (t.box[0] + t.box[2]), Math.max(...t.rects.map(r => r[1] + r[3])) - (t.box[1] + t.box[3]));
      v.pad = Math.ceil(reach) + 8;
      if (!holds && then < 0.9 && opts) {
        // (No colour reads it: a panel behind the words, the least that does.)
        const bk = opts['#000000'], wh = opts['#FFFFFF'], useBlack = bk !== null && (wh === null || bk <= wh), alpha = useBlack ? bk : wh;
        if (alpha !== null) { Object.assign(v, { switch: true, to: useBlack ? PAPER : INK, scrim: { color: useBlack ? '#000000' : '#FFFFFF', alpha: Math.max(alpha, 0.05) } }); delete v.stuck; }
      } else if (holds && madeBg.includes(t.id)) v.unscrim = true;
      out[t.id] = out[t.id]?.switch ? out[t.id] : v;
    }
    tick('done');
    broken = false;
    return out;
  } finally { release(kept, broken); }
}
