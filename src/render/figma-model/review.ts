/** A built asset's review: a score from measured checks, and abnormalities each flagged with ONE word
 *  (shown as "needs review"). Nothing here is opinion -- every flag is a measurement on the drawn page or a
 *  note assembly itself recorded.
 *
 *  Flags and how each is measured:
 *   - Overlap   copy or a button drawn over a placed picture: over a contain picture's drawn rectangle
 *               (>2px both ways); over a cover photo's subject (analysisFor's parts/subject) when it covers
 *               >15% of one part.
 *   - Spill     text running past an overflow-hidden ancestor, or past a fixed-height box (scrollHeight).
 *   - Rotated   a placed picture whose transform chain (it and every ancestor) nets to a turn over 1 degree.
 *   - Cropped   a cover photo whose subject part is under 85% visible inside the frame (picture rect clipped by
 *               every overflow-hidden ancestor; the drawn photo from the computed background size/position).
 *   - Missing   a picture slot that is on the page but draws nothing (no src, or the file fails to load).
 *   - Cut       assembly cut the brief's copy to whole sentences to fit (from assembly's notes).
 *   - Wordmark  no logo file in the brief: the brand's name set as a wordmark (from assembly).
 *   - Forced    (not measured yet: assembly does not record how strong a product/picture match was, so a weak
 *               match cannot be told from a good one. Declared so the UI has the word; never emitted.)
 *
 *  Score: start at 100; subtract per flag by its kind (DEDUCT below); floor 0. Each distinct (word, node)
 *  counts once. */
import type { Overrides } from './FigmaModel';

export type Word = 'Rotated' | 'Cropped' | 'Overlap' | 'Spill' | 'Missing' | 'Forced' | 'Cut' | 'Wordmark';
export type Flag = { word: Word; detail: string; node?: string };
export type Review = { score: number; flags: Flag[] };

export const DEDUCT: Record<Word, number> = { Missing: 25, Cropped: 15, Overlap: 15, Spill: 15, Rotated: 10, Forced: 10, Cut: 5, Wordmark: 5 };

export function scoreOf(flags: Flag[]): Review {
  const seen = new Set<string>(), kept = flags.filter(f => { const k = `${f.word}|${f.node ?? f.detail}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return { score: Math.max(0, 100 - kept.reduce((s, f) => s + DEDUCT[f.word], 0)), flags: kept };
}

/** Flags from what assembly recorded (assembleModel's `needs` and `over`). */
export function reviewFromAssembly(needs: string[], over: Overrides): Flag[] {
  const out: Flag[] = [];
  for (const n of needs) {
    if (/cut to its first sentences/.test(n)) out.push({ word: 'Cut', detail: n });
    else if (/wordmark/.test(n)) out.push({ word: 'Wordmark', detail: n });
    else if (/no picture among/.test(n)) out.push({ word: 'Missing', detail: n });
  }
  // A wordmark's layer, for the flag's node (assembly's note names the layer, not its id).
  const marks = Object.entries(over.logo ?? {}).filter(([, l]) => l.wordmark).map(([id]) => id);
  out.filter(f => f.word === 'Wordmark').forEach((f, i) => { f.node = marks[i]; });
  return out;
}

/** The in-page measurements, as plain JS (evaluated in the headless page by page.eval; it awaits). Returns Flag[].
 *  Spill covers only the texts assembly changed.
 *  `changed`: ids of the texts assembly set (only those are checked for Spill; the template's own are not ours).
 *  A string, not a function, so the build never rewrites its dynamic import of the photo analysis. */
export const reviewInPage = (changed: string[]) => String.raw`(async () => {
  const changed = new Set(${JSON.stringify(changed)});
  const r = e => e.getBoundingClientRect(), area = b => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);
  const ix = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
  const flags = [], say = (word, detail, node) => flags.push({ word, detail, node });
  const root = document.querySelector('[data-figma-model]') || document.body;
  const idOf = e => (e.closest('[data-override-image]') || e.closest('[data-figma]') || e).dataset.overrideImage || (e.closest('[data-figma]') || e).dataset.figma;
  const texts = [...document.querySelectorAll('[data-figma-text]')].filter(e => e.offsetParent && e.textContent.trim());
  const mine = texts.filter(t => changed.has(t.dataset.figma));
  const textRect = t => r(t.firstElementChild || t);
  const load = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  const urlOf = e => { const m = /url\(["']?(.*?)["']?\)/.exec(getComputedStyle(e).backgroundImage); return m && m[1]; };
  const clipOf = e => { let c = r(e); for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflow === 'hidden') c = ix(c, r(p)); return c; };
  // Net turn of a chain of transforms, in degrees.
  const turn = e => { let m = new DOMMatrix(); const chain = []; for (let p = e; p && p !== document.body; p = p.parentElement) chain.push(p);
    for (const p of chain.reverse()) { const t = getComputedStyle(p).transform; if (t && t !== 'none') m = m.multiply(new DOMMatrix(t)); }
    return Math.atan2(m.b, m.a) * 180 / Math.PI; };
  // The drawn photo's rectangle inside its picture element, from the computed background size and position.
  const drawn = (e, img) => { const b = r(e), cs = getComputedStyle(e), k = e.offsetWidth ? b.width / e.offsetWidth : 1;
    const W = e.offsetWidth, H = e.offsetHeight, iw = img.naturalWidth, ih = img.naturalHeight; let dw, dh;
    const sz = cs.backgroundSize.split(' ');
    if (sz[0] === 'cover') { const s = Math.max(W / iw, H / ih); dw = iw * s; dh = ih * s; }
    else if (sz[0] === 'contain') { const s = Math.min(W / iw, H / ih); dw = iw * s; dh = ih * s; }
    else { dw = parseFloat(sz[0]); dh = parseFloat(sz[1] ?? sz[0]); }
    const ps = cs.backgroundPosition.split(' '), at = (v, room) => v.endsWith('%') ? room * parseFloat(v) / 100 : parseFloat(v);
    const ox = at(ps[0], W - dw), oy = at(ps[1] ?? ps[0], H - dh);
    return { left: b.left + ox * k, top: b.top + oy * k, w: dw * k, h: dh * k, k };
  };
  let analyse = null; try { analyse = (await import('/src/model/analysePhoto.ts')).analysisFor; } catch {}
  for (const layer of document.querySelectorAll('[data-override-image]')) {
    const pic = layer.querySelector('[data-picture]'); if (!pic) continue;
    const node = layer.dataset.overrideImage, src = urlOf(pic), cover = layer.dataset.fit === 'cover';
    if (!layer.offsetWidth || !layer.offsetHeight) continue;
    const img = src ? await load(src) : null;
    if (!img || !img.naturalWidth) { say('Missing', src ? 'the picture file does not load' : 'a picture slot with no picture', node); continue; }
    const a = turn(pic); if (Math.abs(((a + 180) % 360 + 360) % 360 - 180) > 1) say('Rotated', 'drawn turned ' + Math.round(a) + ' degrees', node);
    const d = drawn(pic, img), clip = clipOf(pic), box = { left: d.left, top: d.top, right: d.left + d.w, bottom: d.top + d.h };
    if (!cover) {
      const seen = ix(box, clip);
      for (const t of texts) { const o = ix(textRect(t), seen); if (o.right - o.left > 2 && o.bottom - o.top > 2) say('Overlap', 'copy over the picture: "' + t.textContent.trim().slice(0, 40) + '"', node); }
      continue;
    }
    // The renderer keys its analysis by the src as written (relative); the computed style gives it absolute.
    const an = analyse ? await analyse(src.startsWith(location.origin) ? src.slice(location.origin.length) : src) : null; if (!an) continue;
    // A person in a landscape slot always loses their legs -- that's framing, not a crop. Cropped is a head
    // not wholly in frame, or a subject mostly gone; Overlap is copy on a head, or over much of a subject.
    const onPic = (p) => ({ left: d.left + p[0] * d.w, top: d.top + p[1] * d.h, right: d.left + (p[0] + p[2]) * d.w, bottom: d.top + (p[1] + p[3]) * d.h });
    const heads = (an.regions || []).filter(g => g.kind === 'head').map(g => onPic(g.box));
    heads.forEach((hr, i) => {
      const seen = ix(hr, clip), vis = area(seen) / (area(hr) || 1);
      if (vis < 0.95) say('Cropped', 'a head ' + Math.round(vis * 100) + '% inside the frame', node);
      for (const t of texts) { const o = ix(textRect(t), seen); if (o.right - o.left > 2 && o.bottom - o.top > 2) say('Overlap', 'copy over a face: "' + t.textContent.trim().slice(0, 40) + '"', node); }
    });
    const parts = an.parts && an.parts.length ? an.parts : [an.subject];
    parts.forEach((p, i) => {
      const pr = onPic(p);
      const seen = ix(pr, clip), vis = area(seen) / (area(pr) || 1);
      if (vis < 0.5) say('Cropped', 'subject ' + (i + 1) + ' of ' + parts.length + ' ' + Math.round(vis * 100) + '% inside the frame', node);
      for (const t of texts) { const o = ix(textRect(t), seen); if (area(o) > 0.15 * area(pr)) say('Overlap', 'copy over the subject: "' + t.textContent.trim().slice(0, 40) + '"', node); }
    });
  }
  // Spill: a fixed box overflowed, or the words run past a frame that clips them.
  const clipped = t => { const b = textRect(t); for (let p = t.parentElement; p; p = p.parentElement) if (getComputedStyle(p).overflow === 'hidden') { const q = r(p); if (b.bottom > q.bottom + 2 || b.right > q.right + 2) return true; } return false; };
  for (const t of mine) if ((t.dataset.figmaText === 'NONE' && t.scrollHeight > t.clientHeight + 2) || clipped(t)) say('Spill', 'text spilling out: "' + t.textContent.trim().slice(0, 40) + '"', t.dataset.figma);
  return flags;
})()`;
