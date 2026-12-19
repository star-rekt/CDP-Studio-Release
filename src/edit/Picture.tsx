/** A photograph slot: replace it, crop it by dragging, zoom it, adjust it.
 *
 *  The crop is a pan-and-zoom over object-fit: cover, which is the same thing
 *  Figma's crop does and the same thing an <img> in an email does. Keeping to
 *  that means what is seen here is what the exported asset is, rather than a
 *  preview that has to be reproduced somewhere else. */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEdits, picOf, moveOf, sizeOf, rotOf, FRESH_PIC, type Pic } from './store';
import { SizeRow, PositionRow, RotateRow } from './Controls';
import { asDataUrl } from './Media';
import { FigmaGallery } from './FigmaGallery';
import { GalleryTabs } from './GalleryTabs';
import { ZONE_LIST, photoUrl, standIn, type Zone } from '../model/compose';
import { PHOTOS } from '../model/media';
import { galleryPhotos } from '../model/boardPhotos';
import { cutOut, pending } from './cutout';
import { Thumb } from './Thumb';
import { FeedCtx, fedGifs } from './feed';
import { canvasZoom } from './Editable';
import { SMART_PLACEMENT, PLACEMENT_VERSION } from '../model/autoFrame';
import { autoPlace, copyIdsFor, srcKey } from './autoPlace';
import { GifStack } from '../gif/GifStack';
import { TrimCell } from '../render/figma/trim';
import { GifPanel } from '../gif/GifPanel';
import { startGif } from '../gif/looks';
import type { GifRecipe } from '../gif/recipe';

const byId = new Map(ZONE_LIST.map(z => [z.id, z]));
export const SuggestedImage = createContext<string | undefined>(undefined);

/** Pictures already cut out (or tried): a cut-out slot doesn't key the same picture twice. */

export function Picture({ id, zone, style, label, focus, initialSrc,
  initialScale = 1, initialRotate = 0, zoomOrigin, slot, initialCrop }: {
  id: string; zone: Zone; style?: React.CSSProperties; label?: string;
  /** A shaped slot (a stepped window, a collage tile, a banner): smart
   *  placement frames the photo within the slot's own visible shape rather
   *  than the sheet (autoPlace.tsx). */
  slot?: boolean;
  /** Exact board asset shown until the designer chooses another photograph. */
  initialSrc?: string;
  /** Board crop before a designer makes a relative zoom edit. */
  initialScale?: number;
  zoomOrigin?: { x: number; y: number };
  /** A board photo turned inside its frame (degrees): applies to that photo
   *  only -- a swapped-in or uploaded one starts upright. */
  initialRotate?: number;
  /** The board's own placement of its photo (Figma's imageTransform: the
   *  box, 0..1, onto the image, 0..1), shown exactly while that photo is
   *  untouched -- including a placement that doesn't fill the box, which a
   *  cover crop can't draw. A swap, a pan or a zoom returns to the cover crop. */
  initialCrop?: number[][];
  /** Where to sit the crop before anyone has dragged it. Square slots take
   *  the middle; a shaped one says so, because the part of a photograph a
   *  mask keeps is not the part a centred crop shows. */
  focus?: { x: number; y: number };
}) {
  const api = useEdits();
  // A slot the board fills with a cut-out (a transparent PNG product). The first pass's product shot in it is cut out
  // too (the user, 2026-12-07: a cut-out slot's SKU image "BG removed" by default); anything placed by hand is shown as
  // it is until Remove background (the panel).
  const cutoutSlot = !!initialSrc && /\.png(\?|$)/i.test(initialSrc);
  const suggestion = useContext(SuggestedImage);
  const p = { ...picOf(api.edits, id), ...(api.edits.pic[id] ? {} : focus ?? {}) };
  const box = useRef<HTMLDivElement>(null);
  // (Its crop is read off its box's size at each draw; the box can change size after a draw -- the section grew by room
  // opened under a logo or a text -- so it draws again when it does, rather than keep the crop of the old size.)
  const [, redraw] = useState(0);
  useLayoutEffect(() => {
    const el = box.current; if (!el || typeof ResizeObserver === 'undefined') return;
    let w = el.clientWidth, h = el.clientHeight;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w || el.clientHeight !== h) { w = el.clientWidth; h = el.clientHeight; redraw(x => x + 1); } });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const [missing, setMissing] = useState(false);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const z = (p.zone && byId.get(p.zone)) || zone;
  // A photo slot, numbered or not: a grid's tiles are photo, photo-2, photo-3... (only the first was fed, the rest kept
  // the board's own pictures).
  const primary = /\/photo(-\d+)?$/.test(id) && !/\/(product|collage)\//.test(id);
  // The brief's own files (edit/feed.ts): its product, cut out, in a cut-out slot; its photo in a photo slot.
  const feed = useContext(FeedCtx);
  // A strip (a board's decorative line, 1232 x 55) is no place for a photo or a product: it keeps its own picture.
  const sw = typeof style?.width === 'number' ? style.width : 0, sh = typeof style?.height === 'number' ? style.height : 0;
  const strip = sw > 0 && sh > 0 && Math.max(sw / sh, sh / sw) > 6;
  const fedProduct = !strip && (cutoutSlot || /\/product\//.test(id)) ? feed?.product(id) : undefined;
  const fedPhoto = !fedProduct && primary && !strip ? feed?.photo(id) : undefined;
  // The first pass's product shot in a cut-out slot: cut out of its background (the local remover, kept by its source so
  // it's made once); shown as shot until it's ready, and as shot where it can't be cut.
  // (A product shot only: a lifestyle photo the fill put in a slot the board draws as a PNG -- a background -- stays whole.)
  const shot: string | undefined = fedProduct && cutoutSlot && (feed?.isProduct?.(fedProduct) ?? false) ? fedProduct : undefined;
  const [fedCut, setFedCut] = useState<{ from: string; url: string } | null>(null);
  useEffect(() => {
    if (!shot) return;
    let live = true;
    void cutOut(shot).then(url => { if (live) setFedCut({ from: shot, url }); });
    return () => { live = false; };
  }, [shot]);
  const cut = (raw: string) => fedCut?.from === raw && raw === shot ? fedCut.url : raw;
  const fed = fedProduct ? cut(fedProduct) : fedPhoto ? cut(fedPhoto) : undefined;
  // A product fed into a cut-out slot is shown whole, centred -- never cropped to fill its box like a photo
  // (glasses sliced at the slot's edge). A hand crop or swap takes over.
  // A product shot the fill chose for a photo slot (a product card's picture) is shown whole too.
  const whole = (!!fedProduct && cutoutSlot && (feed?.isProduct?.(fedProduct) ?? true) || !!fedPhoto && !!feed?.whole?.(id)) && !p.url && !p.zone && !api.edits.pic[id]
    // ... or a cut-out the designer made (Remove background): whole, still zoomed and panned by hand.
    || !!p.whole;
  const src = p.url || (p.zone ? photoUrl(z.id)
    : fed ?? (primary && suggestion ? suggestion : initialSrc || photoUrl(z.id)));
  const on = api.mode === 'edit';

  // A failed load must not be permanent.
  //
  //   This used to unmount the <img> on error and render the stand-in in its
  //   place. Anyone who opened the page before the photographs were fetched
  //   then had no <img> left to point anywhere: picking another photograph
  //   from the panel changed the src of an element that was no longer on the
  //   page, so nothing appeared and the dropdown looked broken. The image now
  //   stays mounted and simply hides, and a new src is a fresh attempt.
  // (Its size known at once where the image is already there -- a cached one can finish before any load event is
  // listened for -- else from its load. Read here, once per picture shown, never from a ref on every render: a state
  // update from a ref runs inside React's commit, and one on every commit loops until React stops the page, "Maximum
  // update depth exceeded" (#185, logged 2026-12-08 in Fine-tune).)
  const imgEl = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setMissing(false);
    const el = imgEl.current;
    setNatural(el && el.complete && el.naturalWidth && el.getAttribute('src') === src ? { w: el.naturalWidth, h: el.naturalHeight } : null);
  }, [src, p.hidden]);

  // object-position only ever pans within object-fit: cover's OWN frame,
  // which is computed before any zoom transform is applied -- a landscape
  // photo in a portrait box (the common case here) covers with zero vertical
  // slack in that frame, so Pan Y changed the percentage but the on-screen
  // crop never moved: there was nothing to pan within, no matter the value.
  // Zooming in via `transform: scale()` magnifies that same zero-slack
  // framing instead of creating new pannable room, because object-position
  // and the scale transform are two independent systems that were never
  // composed together. This computes the crop as ONE system instead: size
  // the image to its real cover dimensions, then translate + scale it so the
  // pannable range is the actual pixel overflow at the current zoom, in
  // both axes, every time.
  const bw = box.current?.clientWidth, bh = box.current?.clientHeight;
  // The designer's own turn of the picture inside its frame (the panel's Rotate).
  const turn = rotOf(api.edits, id);
  const cover = natural && bw && bh ? Math.max(bw / natural.w, bh / natural.h) : null;
  // A whole product's room: the slot's height clear of the words over it (a card's name and copy above, its button
  // below) -- measured on the page once they're laid out, words overlapping the slot by a quarter of their width or more.
  // The slot's own ground behind a whole product: the board's picture down its left edge (where a card's grey shows and
  // its own product doesn't), when that edge is one flat colour -- swapping the product keeps the card it sat on. The same
  // behind any picture zoomed below its frame (the negative zoom). A photo's edge gives no ground.
  const [ground, setGround] = useState<string | null>(null), [groundKnown, setGroundKnown] = useState(false);
  // Really smaller than its frame: below the plain cover fit (a design that starts zoomed in still covers at a zoom
  // under 0 until it passes the fit).
  // A photo that is a section's whole background (its box the section's size) always fills it: a crop carried from another
  // design's box (or the board's own, smaller crop) never leaves the section's edges bare.
  const sectionBox = box.current?.closest('[data-export-frame]');
  const bleed = !!sectionBox && !!box.current && box.current.clientWidth >= sectionBox.clientWidth * 0.98 && box.current.clientHeight >= sectionBox.clientHeight * 0.98;
  const under = p.scale * initialScale < 1 && !whole && !bleed;
  useEffect(() => {
    if (!(whole || under) || !initialSrc || (src === initialSrc && !under)) { setGround(null); setGroundKnown(true); return; }
    let live = true;
    setGroundKnown(false);
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = 4; c.height = 24;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, Math.max(1, img.naturalWidth * 0.03), img.naturalHeight, 0, 0, 4, 24);
        const d = g.getImageData(0, 0, 4, 24).data, seen: number[][] = [];
        for (let y = 0; y < 24; y += 4) { const i = (y * 4 + 1) * 4; if (d[i + 3] > 200) seen.push([d[i], d[i + 1], d[i + 2]]); }
        // Only a card's flat ground counts: an edge that varies (a photo's shade, a dark scene) would paint a gradient
        // behind the picture, so there the section's own colour shows instead.
        const flat = seen.length >= 2 && [0, 1, 2].every(c => Math.max(...seen.map(v => v[c])) - Math.min(...seen.map(v => v[c])) <= 12);
        const mean = (c: number) => Math.round(seen.reduce((t, v) => t + v[c], 0) / seen.length);
        if (live) { setGround(flat ? `rgb(${mean(0)}, ${mean(1)}, ${mean(2)})` : null); setGroundKnown(true); }
      } catch { if (live) { setGround(null); setGroundKnown(true); } }
    };
    img.src = initialSrc;
    return () => { live = false; };
  }, [whole, under, initialSrc, src]);
  const [room, setRoom] = useState<[number, number] | null>(null);
  const gaveUp = useRef<[number, number]>([0, 0]);
  useEffect(() => {
    if (!whole) { setRoom(null); return; }
    let live = true;
    const measure = () => {
      const el = box.current; if (!el || !live) return;
      const full = el.getBoundingClientRect(), mid = full.top + full.height / 2;
      // (A slot whose cell closes up round its picture (TrimCell) overlaps the room round it by what it gave up: that
      // room's words are no overlap of the picture's.)
      const [gt, gb] = gaveUp.current;
      const r = { top: full.top + gt, bottom: full.bottom - gb, left: full.left, right: full.right, height: full.height };
      const scope = el.closest('.band, .sheet') ?? document.body;
      const over = [...scope.querySelectorAll<HTMLElement>('.ed')].map(e => e.getBoundingClientRect())
        .filter(t => t.width > 0 && t.height > 0 && t.top < r.bottom && t.bottom > r.top
          && Math.min(t.right, r.right) - Math.max(t.left, r.left) > t.width * 0.25);
      const top = Math.max(full.top, ...over.filter(t => (t.top + t.bottom) / 2 < mid).map(t => t.bottom + full.height * 0.03));
      const bottom = Math.min(full.bottom, ...over.filter(t => (t.top + t.bottom) / 2 >= mid).map(t => t.top - full.height * 0.03));
      const next: [number, number] = bottom - top > full.height * 0.2 ? [(top - full.top) / full.height, (bottom - full.top) / full.height] : [0, 1];
      setRoom(m => m && Math.abs(m[0] - next[0]) < 0.005 && Math.abs(m[1] - next[1]) < 0.005 ? m : next);
    };
    const frame = requestAnimationFrame(measure);
    void document.fonts?.ready.then(() => requestAnimationFrame(measure));
    return () => { live = false; cancelAnimationFrame(frame); };
  }, [whole, bw, bh, src]); // eslint-disable-line react-hooks/exhaustive-deps
  const geometry = cover && bw && bh && natural ? (() => {
    if (whole) {
      // Whole, in its room, centred there.
      const [r0, r1] = room ?? [0, 1], top = r0 * bh, bottom = r1 * bh;
      const scale = Math.min(bw / natural.w, (bottom - top) / natural.h) * 0.94 * (p.whole ? p.scale : 1);
      const dx = p.whole ? (50 - p.x) / 100 * bw : 0, dy = p.whole ? (50 - p.y) / 100 * bh : 0;
      return { renderW: natural.w * scale, renderH: natural.h * scale, overflowX: 0, overflowY: 0, tx: dx, ty: (top + bottom) / 2 - bh / 2 + dy };
    }
    const scale = cover * (bleed ? Math.max(1, initialScale * p.scale) : initialScale * p.scale);
    const renderW = natural.w * scale, renderH = natural.h * scale;
    // Below a zoom of 0 (scale under 1) the picture is smaller than its frame: the overflow goes negative and Pan places
    // it inside the frame instead of cropping it.
    const overflowX = under ? renderW - bw : Math.max(0, renderW - bw), overflowY = under ? renderH - bh : Math.max(0, renderH - bh);
    return { renderW, renderH, overflowX, overflowY,
      tx: (50 - p.x) / 100 * overflowX, ty: (50 - p.y) / 100 * overflowY };
  })() : null;

  // A whole product with no card behind it, alone in its cell of a section kept to one rhythm: the room it leaves above and
  // below itself is no part of the section's gaps (its cell closes up round the picture).
  const trimCell = useContext(TrimCell);
  useEffect(() => {
    if (!trimCell) return;
    // (From the whole slot, never the words-clear room measured on the page: that room moves with the cell, which would move the cell back.)
    if (whole && groundKnown && !ground && natural && bw && bh && !p.whole) { const spare = Math.max(0, (bh - natural.h * Math.min(bw / natural.w, bh / natural.h) * 0.94) / 2); gaveUp.current = [spare, spare]; trimCell(spare, spare); }
    else { gaveUp.current = [0, 0]; trimCell?.(0, 0); }
  }, [trimCell, whole, ground, groundKnown, natural?.w, natural?.h, bw, bh, p.whole]); // eslint-disable-line react-hooks/exhaustive-deps

  // Smart placement runs once per src, after its natural size is known, for:
  //  - a photo flagged `auto` (a swap, an upload, the Auto-place button), and
  //    again whenever placement itself has improved since (PLACEMENT_VERSION);
  //  - a photo the brief chose (not the template's own designed photo) that
  //    nobody has touched yet.
  // Any hand crop clears `auto`, so a designer's crop is never redone.
  const untouched = !api.edits.pic[id];
  // The board's exact placement, while its own photo is untouched: the
  // inverse of the image transform carries a box-size image (stretched to
  // the box) to where the board puts it.
  const exact = (() => {
    if (!initialCrop || src !== initialSrc || !untouched || !bw || !bh) return null;
    const [[a, b, tx], [c, d, ty]] = initialCrop, det = a * d - b * c;
    if (!det) return null;
    const m00 = d / det, m01 = -b / det, m10 = -c / det, m11 = a / det;
    const m02 = -(m00 * tx + m01 * ty), m12 = -(m10 * tx + m11 * ty);
    return `matrix(${m00}, ${m10 * bh / bw}, ${m01 * bw / bh}, ${m11}, ${bw * m02}, ${bh * m12})`;
  })();
  const briefPhoto = untouched && primary && src !== initialSrc && !whole;
  useEffect(() => {
    if (!SMART_PLACEMENT || !natural || !box.current || zoomOrigin) return;
    const stale = p.auto && (p.autoFor !== srcKey(src) || p.autoV !== PLACEMENT_VERSION);
    if (!stale && !briefPhoto) return;
    pending(1);
    void autoPlace({ id, box: box.current, natural, initialScale, src, api }).finally(() => pending(-1));
  }, [p.auto, p.autoFor, p.autoV, briefPhoto, src, natural]); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow: while a designer crops by hand, the copy re-places itself around
  // that crop, once per animation frame -- the photo itself is never moved.
  // On wherever a copy block sits by the photo (its section of an email, else
  // its sheet) unless turned off; it was off until Auto-place had run once.
  useEffect(() => {
    const copyBy = !!box.current?.closest('.band, .sheet')?.querySelector('[data-copy-id]');
    if (!SMART_PLACEMENT || !(p.follow ?? copyBy) || p.auto || !natural || !box.current || zoomOrigin) return;
    // (Counted as pending while it is due or running, so a shot or export waits for the copy's place.)
    pending(1);
    let over = false; const end = () => { if (!over) { over = true; pending(-1); } };
    const frame = requestAnimationFrame(() => {
      if (box.current) void autoPlace({ id, box: box.current, natural, initialScale, src, api,
        fixed: { x: p.x, y: p.y, scale: p.scale } }).finally(end); else end();
    });
    return () => { cancelAnimationFrame(frame); end(); };
  }, [p.x, p.y, p.scale, p.follow, p.auto, natural]); // eslint-disable-line react-hooks/exhaustive-deps

  // Alt-drag moves the slot's box (as it moves text and logos); a plain drag crops.
  const moveBox = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    api.select(id);
    const at = moveOf(api.edits, `${id}/box`), x0 = e.clientX, y0 = e.clientY, zoom = canvasZoom(e.currentTarget);
    const move = (m: MouseEvent) => api.nudge(`${id}/box`, at.dx + (m.clientX - x0) / zoom, at.dy + (m.clientY - y0) / zoom);
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  };
  const drag = (e: React.MouseEvent) => {
    if (!on) return;
    if (e.altKey) return moveBox(e);
    e.preventDefault(); e.stopPropagation();
    api.select(id);
    if (p.hidden) return;
    const x0 = e.clientX, y0 = e.clientY, px = p.x, py = p.y;
    // Mouse clientX/clientY are real viewport pixels; the studio's canvas
    // `zoom` shrinks the rendered page without reflowing it (confirmed via
    // box.clientWidth/clientHeight staying at their authored size at any
    // zoom level), so a screen-pixel delta is converted back to authored
    // pixels by dividing by canvasZoom() alone -- the overflow figures
    // above are already in that same authored space.
    const screenZoom = canvasZoom(e.currentTarget);
    const overflowX = geometry?.overflowX, overflowY = geometry?.overflowY;
    // A photo in a mirrored or turned box (a board's flipped hero) is panned
    // in its own px: the screen's drag turned and flipped back by the box's
    // own orientation (its transforms and its ancestors', scale left out), so
    // dragging right still moves the picture right.
    let [a, b, c, d] = [1, 0, 0, 1];
    for (let el: Element | null = e.currentTarget; el && el !== document.body; el = el.parentElement) {
      const m = getComputedStyle(el).transform.match(/^matrix\(([^)]+)\)/)?.[1].split(',').map(Number);
      if (m) [a, b, c, d] = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d];
    }
    const det = a * d - b * c, k = Math.sqrt(Math.abs(det)) || 1;
    const local = (x: number, y: number) => det ? [(d * x - c * y) * k / det, (-b * x + a * y) * k / det] : [x, y];
    const move = (m: MouseEvent) => {
      // A normal click can produce a sub-pixel mousemove before mouseup.
      // Selecting a photograph must not silently create a crop edit.
      if (Math.hypot(m.clientX - x0, m.clientY - y0) < 3) return;
      const [dx, dy] = local((m.clientX - x0) / screenZoom, (m.clientY - y0) / screenZoom);
      // A whole picture (a cut-out) moves within its frame, by the frame's size; a photo by what overflows it.
      if (p.whole && bw && bh) return api.setPic(id, { x: Math.max(0, Math.min(100, px - dx / bw * 100)), y: Math.max(0, Math.min(100, py - dy / bh * 100)), auto: false });
      api.setPic(id, {
        x: !overflowX ? px : Math.max(0, Math.min(100, px - (dx / overflowX) * 100)),
        y: !overflowY ? py : Math.max(0, Math.min(100, py - (dy / overflowY) * 100)), auto: false });
    };
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  };

  // The trackpad zooms the picture only when it's selected (the user, 2026-12-18): scrolling the canvas over a picture
  // never changes it -- before, any picture under the pointer zoomed, and lost its subject framing, silently.
  const wheel = (e: React.WheelEvent) => {
    if (!on || p.hidden || api.selected !== id) return;
    // Down to the plain cover fit -- below 1 when the template starts zoomed in.
    api.setPic(id, { scale: Math.max(MIN_ZOOM, Math.min(3, p.scale - e.deltaY * 0.002)), auto: false });
  };

  const filter = `brightness(${p.brightness}) contrast(${p.contrast}) saturate(${p.saturate})`;
  // Its GIF: the designer's own, else the one the fill made for a GIF slot (feed) -- unless the designer set the slot
  // back to a picture (an empty GIF of their own: "Image").
  const fedRaw = feed?.gif?.(id);
  // In a cut-out slot, its frames cut out as the still would be (the recipe's Remove background), once each is ready.
  const [fedGifCut, setFedGifCut] = useState<{ from: GifRecipe; gif: GifRecipe } | null>(null);
  useEffect(() => {
    // (Product shots only, as a still's.)
    if (!fedRaw || !cutoutSlot || !fedRaw.images.every(im => feed?.isProduct?.(im.src) ?? false)) return;
    let live = true;
    void Promise.all(fedRaw.images.map(im => im.kind ? Promise.resolve(im)
      // A cut-out frame sits whole on what's behind the slot, as the slot's still would -- not on the look's card.
      : cutOut(im.src).then(c => c !== im.src ? { ...im, src: c, source: im.src, background: 'cutout' as const, bgColor: undefined, fit: 'contain' as const, scale: 1, shadow: 'none' as const } : im)))
      .then(images => { if (live) setFedGifCut({ from: fedRaw, gif: { ...fedRaw, images, cutOut: true } }); });
    return () => { live = false; };
  }, [fedRaw, cutoutSlot]);
  const fedGif = fedRaw && cutoutSlot && fedGifCut?.from === fedRaw ? fedGifCut.gif : fedRaw;
  if (fedGif) fedGifs.set(id, fedGif); else fedGifs.delete(id);
  const ownGif = api.edits.gif?.[id];
  const gif = ownGif && !ownGif.images.length && ownGif.as !== 'video' ? undefined : ownGif ?? fedGif;
  // The slot's own box, moved (Alt-drag, or the panel) and sized from its top left: a bigger box
  // is a bigger frame the picture (a GIF, a video) re-fits, not the same crop enlarged.
  // Its handles (free transform) change its width and height apart: `<slot>/boxsize`.
  const bmv = moveOf(api.edits, `${id}/box`), bsc = sizeOf(api.edits, `${id}/box`), bsz = moveOf(api.edits, `${id}/boxsize`);
  const w0 = typeof style?.width === 'number' ? style.width : undefined, h0 = typeof style?.height === 'number' ? style.height : undefined;
  const boxed = bmv.dx || bmv.dy || bsc !== 1 || bsz.dx || bsz.dy ? {
    ...(w0 !== undefined ? { width: Math.max(20, w0 * bsc + bsz.dx) } : {}),
    ...(h0 !== undefined ? { height: Math.max(20, h0 * bsc + bsz.dy) } : {}),
    transform: [`translate(${bmv.dx}px, ${bmv.dy}px)`, style?.transform].filter(Boolean).join(' ') } : null;
  // A board that fades its own placeholder pictures (the MDF grids' tiles, at 30%): the fade is for its placeholder
  // only -- the brief's product, a swap or an upload in its place shows at full strength.
  const unfaded = src !== initialSrc && typeof style?.opacity === 'number' && style.opacity < 1 ? { opacity: 1 } : null;
  // A corner dragged: the box's width and height apart (Shift: in proportion), the opposite corner kept.
  const handle = (corner: 'nw' | 'ne' | 'sw' | 'se') => (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (w0 === undefined || h0 === undefined) return;
    const zoom = canvasZoom(e.currentTarget), x0 = e.clientX, y0 = e.clientY;
    const W = w0 * bsc + bsz.dx, H = h0 * bsc + bsz.dy, start = { ...bmv }, size0 = { ...bsz };
    const west = corner[1] === 'w', north = corner[0] === 'n';
    const move = (m: MouseEvent) => {
      let dw = ((m.clientX - x0) / zoom) * (west ? -1 : 1), dh = ((m.clientY - y0) / zoom) * (north ? -1 : 1);
      if (m.shiftKey) { const k = Math.max((W + dw) / W, (H + dh) / H); dw = W * k - W; dh = H * k - H; }
      dw = Math.max(20 - W, dw); dh = Math.max(20 - H, dh);
      api.nudge(`${id}/boxsize`, size0.dx + dw, size0.dy + dh);
      api.nudge(`${id}/box`, start.dx - (west ? dw : 0), start.dy - (north ? dh : 0));
    };
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  };
  const handles = on && api.selected === id && w0 !== undefined
    ? (['nw', 'ne', 'sw', 'se'] as const).map(c => <span key={c} className={`pic-handle is-${c}`} title="Drag to size it · Shift keeps its proportions"
      onMouseDown={handle(c)} />) : null;
  // A GIF fills the same slot, so it's picked, exported and laid out as the photo was
  // (a Video with no clip yet shows the photo until one is added).
  if (gif?.images.length) return <div ref={box} data-id={id} data-slot={slot ? '' : undefined} data-gif=""
    className={'pic' + (on ? ' on' : '') + (api.selected === id ? ' picked' : '')}
    // The fill's GIF of product shots in a cut-out slot is blended as a still product shot there is (multiply): their
    // studio white melts away and the words the board sets under the cut-out still show.
    style={{ pointerEvents: 'auto', ...style, ...boxed, ...unfaded, ...(cutoutSlot && gif === fedRaw ? { mixBlendMode: 'multiply' as const } : null) }}
    onMouseDown={e => { if (!on) return; if (e.altKey) moveBox(e); else api.select(id); }}
    title={on ? 'GIF · click to edit · Alt-drag to move it' : undefined}>
    <GifStack slot={id} gif={gif} editing={on && api.selected === id} onChange={g => api.setGif(id, g)} />
    {handles}
  </div>;

  return (
    <div ref={box} data-id={id} data-slot={slot ? '' : undefined}
         className={'pic' + (on ? ' on' : '') + (api.selected === id ? ' picked' : '')
           + (p.hidden ? ' removed' : '')}
         style={{ pointerEvents: 'auto', ...style, ...boxed, ...unfaded, background: p.hidden ? 'transparent'
           : ground ?? (initialSrc && !missing ? 'transparent' : standIn(z)) }}
         onMouseDown={drag} onWheel={wheel}
         title={on ? p.hidden ? 'Image removed · click to restore from the editor'
           : 'Drag to crop · select, then pinch to zoom · Alt-drag to move it' : undefined}>
      {!p.hidden && <img src={src} alt={label ?? z.id} draggable={false} ref={imgEl}
           onError={() => setMissing(true)}
           onLoad={e => { setMissing(false);
             setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight }); }}
           style={exact ? {
             position: 'absolute', left: 0, top: 0, width: bw, height: bh, objectFit: 'fill',
             transformOrigin: '0 0', transform: exact, filter, opacity: missing ? 0 : 1,
           } : zoomOrigin ? {
             // An anchor-pinned crop (e.g. a social format zoomed from its
             // bottom edge) is a deliberately different, non-pannable zoom:
             // left as object-position + a fixed transform-origin.
             objectPosition: `${p.x}% ${p.y}%`, transform: `scale(${initialScale * p.scale})${turn ? ` rotate(${turn}deg)` : ''}`,
             transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`, filter, opacity: missing ? 0 : 1,
           } : geometry ? {
             position: 'absolute', left: '50%', top: '50%', objectFit: 'cover',
             width: geometry.renderW, height: geometry.renderH,
             // An uncut packshot on its slot's ground: its studio white melts into the card (multiply); a cut-out as is.
             ...(ground && whole && !p.whole ? { mixBlendMode: 'multiply' as const } : {}),
             transform: `translate(calc(-50% + ${geometry.tx}px), calc(-50% + ${geometry.ty}px))`
               + (initialRotate && src === initialSrc ? ` rotate(${initialRotate}deg)` : '') + (turn ? ` rotate(${turn}deg)` : ''),
             filter, opacity: missing ? 0 : 1,
           } : { filter, opacity: 0 } /* first paint, before natural size is known */} />}
      {p.hidden && on && <span className="removed-label">Image removed</span>}
      {!p.hidden && missing && (
        <div className="standin">
          <b>{z.id}</b>
          <span>{z.surface ?? 'photograph'}</span>
          <em>FIGMA_TOKEN=… npm run photos</em>
        </div>
      )}
      {handles}
    </div>
  );
}

// A swapped-in photo is framed automatically; `autoFor` cleared so it re-solves.
const AUTO: Partial<Pic> = SMART_PLACEMENT ? { auto: true, autoFor: undefined } : {};

/** The controls for whichever picture is selected. */
/** The smallest zoom: a quarter of the frame's fill (the slider's -0.75). */
const MIN_ZOOM = 0.25;

export function PicturePanel({ id }: { id: string }) {
  const api = useEdits();
  const p = picOf(api.edits, id);
  // Smart placement is for a photo with copy over it (its section's copy block): a swap elsewhere (a product section's
  // picture) opens centred for placing by hand, never re-framed under the designer's hand.
  const copied = typeof document !== 'undefined' && !!document.querySelector(`[data-id="${CSS.escape(id)}"]`)?.closest('.band, .sheet')?.querySelector('[data-copy-id]');
  const auto = { ...(copied ? AUTO : { auto: false, autoFor: undefined }), whole: false };
  const file = useRef<HTMLInputElement>(null);
  const [cutting, setCutting] = useState(false);
  const row = (k: keyof Pic, lo: number, hi: number, step: number, name: string) => (
    <label key={k}>
      <span>{name}<b>{(p[k] as number).toFixed(2)}</b></span>
      <input type="range" min={lo} max={hi} step={step} value={p[k] as number}
             onChange={e => api.setPic(id, { [k]: Number(e.target.value),
               ...(k === 'scale' || k === 'x' || k === 'y' ? { auto: false } : null) } as Partial<Pic>)} />
    </label>
  );
  // The fill's GIF for the slot, as the slot last drew it (the panel is drawn apart from the asset), unless set back to a
  // picture by hand (an empty GIF of the designer's own).
  const fedGif = fedGifs.get(id);
  const own = api.edits.gif?.[id], pictureByHand = !!own && !own.images.length && own.as !== 'video';
  const gif = pictureByHand ? undefined : own ?? fedGif;
  // Image, GIF or (socials only: an asset's id starts with its format) Video. A GIF starts
  // from the photo the slot shows now; a Video from a clip uploaded or dropped.
  // (A paid size's photo goes by its set's shared id, `paid/...`, cplpIds.ts.)
  const social = /^paid(-social[\w-]*)?\//.test(id);
  const now = gif?.as === 'video' ? 'video' : gif ? 'gif' : 'image';
  const mode = <div className="st-row gif-mode" role="radiogroup" aria-label="Image, GIF or Video">
    <button className={now === 'image' ? 'on' : ''} aria-pressed={now === 'image'} onClick={() => gif && api.setGif(id, fedGif ? { images: [] } : null)}>Image</button>
    <button className={now === 'gif' ? 'on' : ''} aria-pressed={now === 'gif'} onClick={() => {
      if (now === 'gif') return;
      // Set back to a picture by hand where the fill made a GIF: its GIF again.
      if (pictureByHand && fedGif) { api.setGif(id, null); return; }
      // From a Video, the GIF starts from its clip (the slot shows the clip, not the photo).
      const src = document.querySelector(`[data-id="${CSS.escape(id)}"] img`)?.getAttribute('src');
      const from = gif?.images.length ? gif.images : src ? [{ src }] : [];
      if (from.length) api.setGif(id, startGif(from));
    }}>GIF</button>
    {social && <button className={now === 'video' ? 'on' : ''} aria-pressed={now === 'video'}
      onClick={() => now !== 'video' && api.setGif(id, { as: 'video', images: [] })}>Video</button>}
  </div>;
  if (gif) return <>{mode}<GifPanel slot={id} gif={gif} video={social} onChange={g => api.setGif(id, g)} />
    <h4>Position & size</h4><SizeRow id={`${id}/box`} /><PositionRow id={`${id}/box`} /></>;
  return (
    <>
      {mode}
      <GalleryTabs title="Image gallery" local={<>
      <ul className="lib photos">
        {/* A brief's own pictures (its files, the catalogue's products, uploads) first, newest
            first; then the photographs on the CDP boards the templates came from. */}
        {galleryPhotos(api.library).map(i => (
          <li key={i.id} className={p.zone === i.id ? 'on' : ''}>
            {/* A crop/zoom tuned for the template's own default photo (or a
                prior swap) has no reason to carry onto a different image --
                x/y/scale reset alongside the swap, same as a fresh upload. */}
            <button title={`${i.name} · ${i.note ?? ''}`}
                    onClick={() => api.setPic(id, PHOTOS.some(p => p.id === i.id)
                      ? { zone: i.id, url: undefined, hidden: false, x: FRESH_PIC.x, y: FRESH_PIC.y, scale: FRESH_PIC.scale, ...auto }
                      // A product shot goes in whole, in the room the section's words leave; a photo fills the slot.
                      : { url: i.file, zone: undefined, hidden: false, x: FRESH_PIC.x, y: FRESH_PIC.y, scale: FRESH_PIC.scale,
                          ...('kind' in i && (i.kind === 'product' || i.tags.includes('product')) ? { auto: false, autoFor: undefined, whole: true } : auto) })}>
              <Thumb file={i.file} kind={'kind' in i ? i.kind : undefined} />
              <span>{i.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <button onClick={() => file.current?.click()}>Upload an image…</button>
      </>} figma={<FigmaGallery onPick={url => api.setPic(id,
        { url, zone: undefined, hidden: false, x: FRESH_PIC.x, y: FRESH_PIC.y, scale: FRESH_PIC.scale, ...auto })} />} />
      <button onClick={() => api.setPic(id, { hidden: !p.hidden })}>
        {p.hidden ? 'Restore image on this asset' : 'Remove image from this asset'}
      </button>
      <h4>Position & size</h4>
      <SizeRow id={`${id}/box`} />
      <PositionRow id={`${id}/box`} />
      {/* A product on a flat background (a catalogue shot) cut out where it is, on this machine. */}
      <button disabled={cutting} onClick={() => {
        const src = document.querySelector(`[data-id="${CSS.escape(id)}"] img`)?.getAttribute('src');
        if (!src) return;
        setCutting(true);
        // The whole cut-out, fitted in its slot -- not the crop the photo had (it showed mostly the emptied background).
        void cutOut(src).then(url => { if (url !== src) api.setPic(id, { url, zone: undefined, hidden: false, whole: true,
          x: FRESH_PIC.x, y: FRESH_PIC.y, scale: FRESH_PIC.scale, auto: false, autoFor: undefined }); setCutting(false); });
      }}>{cutting ? 'Cutting out…' : 'Remove background'}</button>
      <input ref={file} type="file" accept="image/*" hidden onChange={e => {
        const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
        // Not createObjectURL: that blob: reference dies with the document, so
        // the upload was lost on reload and silently dropped from the export.
        void asDataUrl(f).then(url => api.setPic(id,
          { url, zone: undefined, hidden: false, x: FRESH_PIC.x, y: FRESH_PIC.y, scale: FRESH_PIC.scale, ...auto }));
      }} />
      {SMART_PLACEMENT && <>
        <button onClick={() => api.setPic(id, { auto: true, autoFor: undefined, hidden: false, follow: true, autoSig: undefined })}>
          Auto-place (copy and crop)</button>
        {p.autoTough ? <p className="muted">Tough call: there was no clean spot for the
          copy, so it took the bottom corner with the least overlap. Check it.</p>
          : p.autoClean === false && <p className="muted">The copy touches the
          subject's legs or gear -- the cleanest option here.</p>}
        {/* Only where the copy can move: an asset whose copy is a smart-placement block. */}
        {/* Its own section's copy block (an email of sections has one per section at most). */}
        {typeof document !== 'undefined' && !!document.querySelector(`[data-id="${CSS.escape(id)}"]`)
          ?.closest('.band, .sheet')?.querySelector('[data-copy-id]') && <label className="group-mode">
          <input type="checkbox" checked={p.follow ?? true}
                 onChange={e => api.setPic(id, { follow: e.target.checked, autoSig: undefined })} />
          Copy follows the photo when you crop by hand (moving the copy yourself
          turns this off)</label>}
      </>}
      {/* Zoom reads 0 at the design's own fit; below 0 the picture shrinks inside its frame. */}
      <label key="scale">
        <span>Zoom<b>{(p.scale - 1).toFixed(2)}</b></span>
        <input type="range" min={MIN_ZOOM - 1} max={2} step={0.01} value={p.scale - 1}
               onChange={e => api.setPic(id, { scale: Number(e.target.value) + 1, auto: false })} />
      </label>
      <RotateRow id={id} />
      {row('x', 0, 100, 1, 'Pan X')}
      {row('y', 0, 100, 1, 'Pan Y')}
      {row('brightness', 0.4, 1.6, 0.01, 'Brightness')}
      {row('contrast', 0.4, 1.6, 0.01, 'Contrast')}
      {row('saturate', 0, 2, 0.01, 'Saturation')}
      {/* api.reset, not setPic(id, FRESH_PIC): writing FRESH_PIC is itself an
          edit, so it overwrote the template's own tuned focus/zoom default
          with a flat center/no-zoom. Clearing the edit entirely falls back
          to the template's own default (see Picture's p = {...picOf(), ...}
          merge above), which is the "original as-shipped" state a reset
          should restore. */}
      <button onClick={() => {
        // An auto-placed photo may have moved its copy too; put that back
        // (positions only -- text edits stay).
        if (p.auto) copyIdsFor(id).forEach((copy, i) => {
          api.nudge(copy, 0, 0);
          if (i === 0) api.resize(copy, 1); // the block wrapper's shrink
        });
        api.reset(id);
      }}>Reset this photograph</button>
    </>
  );
}
