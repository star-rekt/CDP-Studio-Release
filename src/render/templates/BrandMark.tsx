/** A brand slot uses the brief's named logo when the library has one; a brand
 * the library doesn't stock yet keeps a real placeholder logo (the caller's
 * `fallback`, when it is one: `neutral`) rather than falling back to plain text -- a template slot the
 * designer swaps from the brand library, same as every stocked one, not a
 * dead end that reads as missing content. A board's own logo is another brand's: see below.
 *
 * An email's logo is never drawn over words or buttons, and is never sized down or moved to avoid them: where its
 * drawn box (at the size set) would reach words laid out beside it with no auto layout, those words -- and everything
 * below them in the section -- are moved down by the overlap plus the board's gap under the logo, and the frames
 * holding them grow by it (pushWords; in an auto-layout frame the flow does it: CellFit). It runs once the section has
 * settled (settled(), counted as pending so a shot or export waits for it): the words are placed by the brief's
 * copy, which only the drawn page knows, so the board's boxes alone can't say where they are. */
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Media, useWhiteSvg } from '../../edit/Media';
import { FeedCtx } from '../../edit/feed';
import { find } from '../../model/media';
import { figmaLogos, logoNeeded } from '../../model/brandLogos';
import { settled } from '../../edit/autoPlace';
import { pending } from '../../edit/cutout';
import { LogoRoom, SlotLayerId } from '../../edit/cellFit';
import { sizeOf, useEdits } from '../../edit/store';

type R = { x: number; y: number; w: number; h: number };
const hit = (a: R, b: R, g = 0) => a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;
const GAP = 8;
/** What the logo's drawn box reaches: the words and buttons it overlaps (with the gap), as the section is drawn now
 *  (the room already opened counted), and the section's y of the first of them -- the room still needed under the logo. */
function reach(img: HTMLImageElement): { y0: number; centre: number; more: number } | null {
  const frame = img.closest<HTMLElement>('[data-export-frame]'); if (!frame || !img.naturalWidth) return null;
  const fr = frame.getBoundingClientRect(), rel = (r: { left: number; top: number; width: number; height: number }): R => ({ x: r.left - fr.left, y: r.top - fr.top, w: r.width, h: r.height });
  const logo = rel(img.getBoundingClientRect());
  const words: R[] = [], tw = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
  for (let n: Node | null; (n = tw.nextNode());) {
    const el = n.parentElement; if (!el || !n.textContent?.trim() || img.contains(el)) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const q of rg.getClientRects()) if (q.width > 1 && q.height > 1) words.push(rel(q));
  }
  for (const el of frame.querySelectorAll('[data-id*="/email-buttons/"], [data-id*="hero-cta"]')) { const r = rel(el.getBoundingClientRect()); if (r.w > 1) words.push(r); }
  const hits = words.filter(w => hit(logo, w, GAP));
  if (!hits.length) return null;
  const y0 = Math.min(...hits.map(w => w.y));
  return { y0, centre: logo.y + logo.h / 2, more: Math.ceil(logo.y + logo.h + GAP - y0) };
}

/** (The campaign's brand named and nothing of it anywhere -- not the library, not the campaign's own files or the Figma
 *  logo library, which the slot is fed from -- shows a placeholder naming the brand, never the template's own logo
 *  (`fallback`, another brand's: a board's Rossignol in a Kavu campaign). No brand named: the template's, as a template.) */
export function BrandMark({ id, name, fallback, style, neutral }: {
  id: string; name?: string; fallback: string; style: React.CSSProperties;
  /** The fallback is a neutral stock logo for any brand (a brand-tiles grid's), not a board's own brand. */
  neutral?: boolean;
}) {
  const item = name ? find(name) : undefined;
  const fed = !!name && /\/brand\/\d+$/.test(id) && !!useContext(FeedCtx)?.logo(false, id);
  // Else the Figma logo library's (the tone the board's own logo is: white on a dark ground), else a placeholder naming it.
  const tone = useWhiteSvg(fallback) ? 'white' : 'black';
  const want = !!name && !item && !fed && !neutral;
  const [lib, setLib] = useState<string | undefined>();
  useEffect(() => { let live = true; setLib(undefined); if (want) void figmaLogos(name!).then(x => { if (live) setLib(x[tone]); }); return () => { live = false; }; }, [want, name, tone]);
  const src = item?.kind === 'brand' ? item.file : want ? lib ?? logoNeeded(name!) : fallback;
  const email = /^email-body\//.test(id), layer = useContext(SlotLayerId), rooms = useContext(LogoRoom), sc = sizeOf(useEdits().edits, id);
  const last = useRef(sc);
  useLayoutEffect(() => {
    if (!email || !layer || !rooms) return;
    // (Sized again: the room opened for the last size is given back and read afresh.)
    if (last.current !== sc) { last.current = sc; rooms.set(layer, undefined); return; }
    const img = document.querySelector<HTMLImageElement>(`img[data-id="${id}"]`); if (!img) return;
    let live = true; pending(1);
    void settled(img).then(() => {
      if (!live || !img.isConnected) return;
      const r = reach(img), now = rooms.applied[layer];
      // (At most two openings per size: where moving the words down doesn't clear the logo -- something that moves with
      // them is what it touches -- it stops, rather than growing the section for ever.)
      const tries = now?.tries ?? 0;
      if (!r || r.more <= 0 || tries >= 2) return;
      // (No better for the last opening -- what the logo touches moved down with the words -- that room is given back.)
      if (now?.last !== undefined && r.more >= now.last) { rooms.set(layer, { ...now, by: now.by - (now.added ?? 0), tries: 2 }); return; }
      rooms.set(layer, { y0: now?.y0 ?? r.y0, centre: now?.centre ?? r.centre, by: (now?.by ?? 0) + r.more, tries: tries + 1, last: r.more, added: r.more });
    }).finally(() => pending(-1));
    return () => { live = false; };
  });
  return <Media id={id} src={src} alt={name || 'Brand'} style={style} />;
}
