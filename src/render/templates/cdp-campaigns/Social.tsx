/** CDP socials: five layouts, each drawn at every size from one set of content
 *  -- IG Story 9:16 and paid 1x1, 4x5 and 9x16 (the user, 2026-11-11: the
 *  boards' ten stories were five layouts at one size, the paid set one design).
 *
 *  Every layout has the same layers, each a slot the studio already edits:
 *  the background (a full-bleed photo slot: a photo, a GIF or a video), the
 *  logo (a logo slot; Backcountry's until one is picked), the headline and the
 *  line under it (text), the CTA (a button that moves as one) and, in three
 *  of them, a product cut-out (a cut-out slot) or a framed photo.
 *
 *  Text, logo and button keep inside Meta's safe zones, as the Template for
 *  Brands bases mark them: on 9:16, 285 px clear at the top, 297 at the bottom
 *  and 105 at each side (of 1080 × 1920); 1x1 and 4x5 keep a margin all round,
 *  their logo at the bottom centre. Each layout places its layers by
 *  fractions of that safe area, so one layout reads at every size.
 *
 *  Starting pictures are the boards' own (Picture, Rossignol, Cardiff). */
import { useContext, useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import type { SheetAsset } from '../../../sheet/types';
import { Picture } from '../../../edit/Picture';
import { PlaceLens } from '../../../edit/placeLens';
import { Editable, Ground, pick } from '../../../edit/Editable';
import { Media, mediaSrc } from '../../../edit/Media';
import { Ctx, moveOf, sizeOf, useEdits } from '../../../edit/store';
import { FeedCtx } from '../../../edit/feed';
import { ZONE_LIST, photoFor } from '../../../model/compose';
import { find } from '../../../model/media';
import { measureAndFit } from '../../../model/textContracts';
import { CdpMove, Remeasure, useFitColumn } from './Background';
import { SOCIAL_LAYOUTS } from './socialLayouts';
import { PAID_SIZES, paidRoot } from './cplpIds';

export { SOCIAL_FORMATS, SOCIAL_LAYOUTS } from './socialLayouts';
type LayoutId = (typeof SOCIAL_LAYOUTS)[number]['id'];

/** The asset's layout; anything else (a board's "design-N" from before) is the first,
 *  as the studio's picker shows it. */
export const socialLayout = (design?: string): LayoutId =>
  SOCIAL_LAYOUTS.find(l => l.id === design)?.id ?? 'layout-1';

// The boards' pictures, kept apart from the lab's figma-assets (an integrate clears what no frame uses).
const A = '/cdp-social/';
const PHOTO = {
  couple: `${A}82e0db47355d6dcb7949d9ce84a276e4775333ba.jpg`,
  slope: `${A}33928d3549c0e9a91d591b55c6700de532f165f6.jpg`,
  framed: `${A}170f805e308c00e8816b6888512e052d06f2dea9.jpg`,
  skier: `${A}7127cb7f6e921961868c0cf00887f3379c98f2c3.jpg`,
  rider: `${A}f875b2944ef55451292f9e313280942bbbfb81a9.jpg`,
  paper: `${A}94df9c5c768a147a8b1076e272887128e6c94f33.jpg`,
  boards: `${A}26bc97bdccf1f66a2eba29f307cb91745a031b33.png`,
};
export const BC_LOGO = '/graphics/cdp-campaigns-backcountry-standard-white-1bf3ii.svg';
/** A story's CTA, the link sticker: Instagram's link mark and its face (the story CTA design: BC26_0516 Figma, story blank 1_3). */
const LINK_MARK = '/graphics/ig-link.svg', DOSIS = 'Dosis, "Flama Condensed", system-ui, sans-serif';
const INK = '#121212', WHITE = '#FFFFFF', SANDSTONE = '#F4EDE1';

export type Box = { left: number; top: number; width: number; height: number };

/** A logo's own width / height: an SVG's viewBox, a picture's natural size. Logos are
 *  drawn stretched to their box (a mask, for recolouring), so the box is made to match. */
const ASPECT = new Map<string, number>([[BC_LOGO, 543.83 / 98]]);
export function useAspect(url: string) {
  const [r, setR] = useState(() => ASPECT.get(url));
  useEffect(() => {
    if (ASPECT.has(url)) { setR(ASPECT.get(url)); return; }
    let live = true;
    const done = (v: number) => { if (v > 0 && isFinite(v)) { ASPECT.set(url, v); if (live) setR(v); } };
    if (/\.svg(\?|$)/i.test(url)) void fetch(url).then(x => x.text()).then(t => {
      const vb = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(t);
      const wh = /<svg[^>]*\swidth="([\d.]+)[^"]*"[^>]*\sheight="([\d.]+)/.exec(t);
      const m = vb ?? wh; if (m) done(+m[1] / +m[2]);
    }).catch(() => {});
    else { const i = new Image(); i.onload = () => done(i.naturalWidth / i.naturalHeight); i.src = url; }
    return () => { live = false; };
  }, [url]);
  return r;
}
/** The largest box of that shape inside b, centred in it. */
const fit = (b: Box, r?: number): Box => {
  if (!r) return b;
  const w = Math.min(b.width, b.height * r), h = w / r;
  return { left: b.left + (b.width - w) / 2, top: b.top + (b.height - h) / 2, width: w, height: h };
};
/** A logo's box by how big it looks (the user's feedback, 2026-12-10: a 2.3:1 lockup came out tiny on every story and
 *  was enlarged slide by slide): the area a standard wordmark (Backcountry's, 5.5:1) has at the box's height, in the logo's
 *  own shape, within the box's width and `grow` times its height. A wide wordmark is held by the box's width as before;
 *  a compact logo isn't shrunk to the box's height. Past the box's height it grows down from the box's top (`top`), or
 *  about its middle. With `grow` 1 it's the plain fit. */
const WORDMARK = 543.83 / 98;
const fitByArea = (b: Box, r: number | undefined, grow: number, anchor: 'top' | 'middle'): Box => {
  if (!r || grow <= 1) return fit(b, r);
  let w = Math.sqrt(b.height * b.height * WORDMARK * r), h = w / r;
  const k = Math.min(1, b.width / w, b.height * grow / h); w *= k; h *= k;
  // (Within its box it's centred as before; only one taller than the box grows down from the box's top.)
  return { left: b.left + (b.width - w) / 2, top: anchor === 'top' && h > b.height ? b.top : b.top + (b.height - h) / 2, width: w, height: h };
};
export function Logo({ id, src, fill, alt, b, grow = 1, anchor = 'middle' }: { id: string; src: string; fill: string; alt: string; b: Box;
  grow?: number; anchor?: 'top' | 'middle' }) {
  const { edits } = useEdits();
  const fed = useContext(FeedCtx)?.logo(fill === WHITE, id);
  const r = useAspect(mediaSrc(edits, id, fed ?? src) || src);
  return <Media id={id} src={src} fill={fill} alt={alt} style={{ ...at(fitByArea(b, r, grow, anchor)), objectFit: 'contain' }} />;
}
export const at = (b: Box): CSSProperties => ({ position: 'absolute', left: b.left, top: b.top, width: b.width, height: b.height });

/** A story's CTA, the link sticker -- the story CTA design (BC26_0516 Figma, story blank 1_3; the user, 2026-12-18): a white
 *  card (corner 17.8), Instagram's link mark 39 px in, the words in black Dosis 500 capitals at 62 px. A single button, so
 *  it follows the email's button alone in its row (FigmaLayers `soleButton`; the user, 2026-12-18): it grows round its
 *  words at the design's size, up to two-thirds of the frame's width, centred where the design puts it; past that the words are fitted
 *  (`measureAndFit`, as the email's label). Short words keep the design's 469 px card. A sticker saved with the old 🔗 in its words
 *  shows them without it -- the mark is drawn now. Its card and mark take no clicks, so the button's hit box under them (CdpMove)
 *  selects and drags it; only its words are pressed on, to edit them. */
function Sticker({ id, b, k, frame, cta }: { id: string; b: Box; k: number; frame: number; cta: string }) {
  const api = useEdits(), saved = api.edits.text[`${id}/cta`];
  const shown = (saved ?? cta).replace(/^🔗\s*/, '').toUpperCase();
  const pad = 147 * k, size0 = 62 * k, room = Math.round(frame * 2 / 3) - pad;
  // (Its width at the design's size and its fitted size, measured once the face has loaded: the card is sized from them.)
  const [m, setM] = useState({ w: 0, size: size0, lines: 1 });
  useEffect(() => {
    let live = true; const font = `500 ${size0}px Dosis`;
    void document.fonts.load(font, shown).catch(() => []).then(() => { if (!live) return;
      const c = document.createElement('canvas').getContext('2d'); if (!c) return;
      c.font = font;
      const size = measureAndFit(shown, { family: DOSIS, weight: 500 }, { widthBudget: room * 0.97, fontMax: size0, fontMin: Math.round(size0 * 0.4) });
      // (Words too long even at the smallest size wrap inside the card, which grows by a line each time: how many lines, counted
      // greedily at that size -- a word longer than the line counts as the lines it fills.)
      const wide = (t: string) => (c.measureText(t).width - 1.1 * k * t.length) * size / size0, total = wide(shown);
      let lines = 1;
      if (total > room * 0.97) {
        lines = 0; let row = '';
        for (const word of shown.split(/\s+/)) {
          const next = row ? `${row} ${word}` : word;
          if (row && wide(next) > room * 0.97) { lines += Math.ceil(wide(row) / (room * 0.97)); row = word; } else row = next;
        }
        lines += Math.max(1, Math.ceil(wide(row) / (room * 0.97)));
      }
      setM({ w: c.measureText(shown).width - 1.1 * k * shown.length, size, lines }); });
    return () => { live = false; };
  }, [shown, k, size0, room]);
  const scale = m.size / size0;
  const width = Math.max(b.width, Math.min(room, m.w * scale) + pad), left = b.left + (b.width - width) / 2;
  // (Wrapped words: the card grows upward, its foot where the design puts it.)
  const grow = (m.lines - 1) * m.size * 78 / 62, top = b.top - grow, height = b.height + grow;
  // (It grows once the face has loaded: the button's hit box is measured again.)
  const remeasure = useContext(Remeasure);
  useLayoutEffect(remeasure, [remeasure, width, left, height]);
  const text = <Editable id={`${id}/cta`} still fit={{ key: 'social.cta', budget: room, designSize: size0, minSize: Math.round(size0 * 0.4), font: { family: DOSIS, weight: 500 } }}
    style={{ fontFamily: DOSIS, fontWeight: 500, fontSize: m.size, lineHeight: 78 / 62, color: '#000000', letterSpacing: `${-1.1 * k * scale}px`,
      textTransform: 'uppercase', whiteSpace: m.lines > 1 ? 'normal' : 'nowrap', overflowWrap: 'anywhere', textAlign: 'center', margin: 0, pointerEvents: 'auto' }}>{cta}</Editable>;
  return <>
    <div style={{ ...at({ ...b, top, height, left, width }), borderRadius: 17.8 * k, background: WHITE, pointerEvents: 'none' }} />
    <img src={LINK_MARK} alt="" style={{ ...at({ left: left + 39 * k, top: m.lines > 1 ? top + (height - 53 * k) / 2 : b.top + 24 * k, width: 53 * k, height: 53 * k }), pointerEvents: 'none' }} />
    <div style={{ ...at({ left: left + 108 * k, top, width: width - 147 * k, height }), display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
      {saved?.startsWith('🔗') ? <Ctx.Provider value={{ ...api, edits: { ...api.edits, text: { ...api.edits.text, [`${id}/cta`]: saved.replace(/^🔗\s*/, '') } } }}>
        {text}</Ctx.Provider> : text}
    </div>
  </>;
}

/** A deleted button's placeholder (editor only): a dashed box where the button was -- its stored move and size applied, read
 *  through the place lens, so a paid size's own move shows -- to select and restore it. */
function DeletedButton({ id, b, k, story }: { id: string; b: Box; k: number; story: boolean }) {
  const api = useEdits(), mv = moveOf(api.edits, id), sc = sizeOf(api.edits, id);
  return <span data-id={id} title="Button deleted · click to restore from the editor" onClick={e => { e.stopPropagation(); pick(api, id, e); }}
    style={{ ...at(b), display: 'grid', placeItems: 'center', boxSizing: 'border-box', border: `${Math.max(2, 3 * k)}px dashed #F14222`,
      outline: api.selected === id ? '2px solid #3b82f6' : undefined, borderRadius: story ? 17.8 * k : 6 * k,
      background: '#ffffffa8', color: '#88382a', font: `${28 * k}px "Sofia Pro", sans-serif`, cursor: 'pointer', pointerEvents: 'auto',
      transform: `translate(${mv.dx}px, ${mv.dy}px)${sc !== 1 ? ` scale(${sc})` : ''}` }}>Button deleted</span>;
}

export function CdpSocial({ asset, design }: { asset: SheetAsset; design?: string }) {
  const layout = socialLayout(design ?? asset.variant);
  const [W, H] = asset.size;
  const story = asset.format === 'paid-social-story', tall = H / W > 1.5;
  // The safe area: Meta's guides on 9:16, a margin all round on the feed sizes.
  const S = tall ? { x: W * 105 / 1080, y: H * 285 / 1920, w: W - 2 * W * 105 / 1080, h: H - H * (285 + 297) / 1920 }
    : { x: W * 0.07, y: H * 0.07, w: W * 0.86, h: H * 0.86 };
  // The paid sizes share one content (one ad in three sizes); a story frame is its own.
  const id = PAID_SIZES.has(asset.format) ? paidRoot(asset.id) : asset.id, k = W / 1080, short = H < 1400;
  const zone = ZONE_LIST.find(z => z.id === asset.media.photo) ?? photoFor('hike', 0);
  const headline = asset.copy.title || 'Headline', line = asset.copy.body || '', cta = asset.copy.cta || 'Shop Now';
  // The ground is light behind a product (layout 4, white paper until another picture): dark type and a dark logo there.
  const light = layout === 'layout-4';
  const ink = light ? INK : WHITE;
  const shadow = light ? undefined : '0 2px 12px rgba(0,0,0,.35)';

  const box = (x: number, y: number, w: number, h: number): Box => ({ left: S.x + x * S.w, top: S.y + y * S.h, width: w * S.w, height: h * S.h });
  const type = (size: number, family: string, weight: number, extra: CSSProperties = {}): CSSProperties => ({
    fontFamily: family, fontWeight: weight, fontSize: size * k * (short ? 0.82 : 1), lineHeight: 1.08, color: ink,
    textShadow: shadow, margin: 0, ...extra });
  const serif = '"Tiempos Headline", Georgia, serif', sans = 'Flama, "Aktiv Grotesk", system-ui, sans-serif';
  const condensed = '"Flama Condensed", Flama, system-ui, sans-serif';

  const background = (src: string) =>
    <Picture id={`${id}/background/photo`} zone={zone} initialSrc={src} slot style={at({ left: 0, top: 0, width: W, height: H })} />;
  // The logo: the brief's brand where the library has it, else Backcountry's (recoloured for the ground).
  const brand = asset.media.brands?.[0], item = brand ? find(brand) : undefined;
  // (The top logo may grow to twice its box's height by visual area -- less in layout 3, whose headline starts below it;
  // a logo at the foot sits by the button and keeps its box.)
  const logoSrc = item?.kind === 'brand' ? item.file : BC_LOGO;
  const logo = (b: Box, grow = 1) => <Logo id={`${id}/brand/0`} src={logoSrc}
    fill={light ? INK : WHITE} alt={brand || 'Backcountry'} b={b} grow={grow} anchor="top" />;
  const topGrow = layout === 'layout-3' ? 1.4 : 2;
  // The CTA: a link sticker on a story, a button on paid -- one block, moved as one. Deleted from the editor (the user,
  // 2026-12-10), it's gone with its words; in the editor a dashed box keeps its place, to select and restore it.
  const api = useEdits(), ctaId = `${id}/cta/button`;
  // (The logo's drawn box, as Logo draws it: a story's copy keeps clear of it.)
  const fed = useContext(FeedCtx)?.logo(!light, `${id}/brand/0`);
  const logoR = useAspect(mediaSrc(api.edits, `${id}/brand/0`, fed ?? logoSrc) || logoSrc);
  // A story's CTA is the link sticker -- the story CTA design (BC26_0516 Figma, story blank 1_3; the user, 2026-12-18): a white
  // rounded card, Instagram's link mark and the words in black Dosis capitals. A sticker saved with the old 🔗 in its
  // words shows them without it -- the mark is drawn now.
  // (A story's copy version, below; its CTA sticker sits where the design puts it, whatever box a layout gives it.)
  const ver = story && tall ? (asset.copyAt ?? 'v1') : undefined, ky = H / 1920;
  const sticker: Box = { left: 305 * k, top: 1606 * ky, width: 469 * k, height: 100 * ky };
  const button = (given: Box, b = ver ? sticker : given) => api.edits.off?.[ctaId] ? api.mode === 'edit'
    ? <DeletedButton id={ctaId} b={b} k={k} story={story} />
    : null
    : story ? <CdpMove id={ctaId}><Sticker id={id} b={b} k={k} frame={W} cta={cta} /></CdpMove>
    : <CdpMove id={ctaId}>
    <div style={{ ...at(b), borderRadius: 6 * k, background: light ? INK : WHITE,
      boxShadow: '0 2px 10px rgba(0,0,0,.18)' }} />
    {/* Its words measured against the pill itself (one line, its own font, room for its letter spacing): a button holds
        a few words, not a sentence. */}
    <Editable id={`${id}/cta`} still fit={{ key: 'social.cta', budget: b.width * 0.84 / 1.04, designSize: 44 * k * (short ? 0.82 : 1),
      minSize: 44 * k * (short ? 0.82 : 1) * 0.9, font: { family: condensed, weight: 600 } }}
      style={{ ...at(b), display: 'flex', alignItems: 'center', justifyContent: 'center',
      ...type(44, condensed, 600, { color: light ? WHITE : INK, textShadow: undefined, letterSpacing: '0.04em',
        textTransform: 'uppercase' }) }}>{cta}</Editable>
  </CdpMove>;

  const sheet = (children: React.ReactNode, ground = INK) =>
    // The paid sizes share their content (id); each places it on its own (PlaceLens): moving one size's button moves it there only.
    <PlaceLens shared={PAID_SIZES.has(asset.format) ? id : undefined} own={asset.id}>
    <Ground id={`${asset.id}/fill`} className="sheet" data-figma-compiled="" style={{ width: W, height: H, position: 'relative', overflow: 'hidden', background: ground }}>
      {children}
    </Ground></PlaceLens>;

  const ctaBox = box(0.22, 0.9, 0.56, 0.1 * (tall ? 0.8 : 1));
  const logoTop = box(0.3, 0, 0.4, 0.07);
  const logoBottom = box(0.34, 0.92, 0.32, 0.08);

  // The headline and the line in one column (auto layout, the user 2026-12-10): each at least its box and centred in it
  // as before, so a longer one pushes the other instead of running into it. A column at the top grows down; one over the
  // button grows up. The frame can't grow: past its room the type steps down (useFitColumn). An empty line keeps its room.
  const boxes = layout === 'layout-3' ? { h: box(0, 0.1, 1, 0.2), l: box(0.08, 0.3, 0.84, 0.1), at: 'top' as const }
    : layout === 'layout-4' ? { h: box(0, 0, 0.9, 0.16), l: box(0, 0.16, 0.8, 0.1), at: 'top' as const }
    : layout === 'layout-5' ? { h: box(0, 0, 1, 0.14), l: box(0.05, 0.14, 0.9, 0.07), at: 'top' as const }
    : layout === 'layout-2' ? { h: box(0, tall ? 0.7 : 0.62, 1, 0.12), l: box(0.05, tall ? 0.81 : 0.74, 0.9, 0.08), at: 'bottom' as const }
    : { h: box(0, tall ? 0.62 : 0.52, 1, 0.14), l: box(0.06, tall ? 0.76 : 0.68, 0.88, 0.1), at: 'bottom' as const };
  // (Layouts 4 and 5: the product -- and 5's torn panel -- below the words take what's left, to 60% of their height.)
  const product4 = box(0.05, 0.28, 0.9, tall ? 0.54 : 0.5), panel5 = box(0.02, 0.24, 0.96, tall ? 0.58 : 0.54), product5 = box(0.08, 0.27, 0.84, tall ? 0.52 : 0.48);
  const lineEnd = boxes.l.top + boxes.l.height;

  // A story's copy versions (the story blanks, BC26_0516 Figma; the user picks one per frame,
  // 2026-12-18): v1 the headline and the line at the top (blank 1_1's header and subheader, from y 231), v2 the line alone
  // at the top (1_2's body, from y 263), v3 both just above the link sticker (1_3: ending 47 px over it). Placed at the blanks'
  // positions, set tight (their 20 px between header and subheader), clear of the frame's logo; the layouts' type and their
  // columns' widths as they were. Layouts 4 and 5 keep their product beside the words: under them at the top, over them
  // above the sticker.
  const g = S.h * 0.02;
  const productLayout = layout === 'layout-4' || layout === 'layout-5';
  const topLogoEnd = productLayout ? 0 : (() => { const b = fitByArea(logoTop, logoR, topGrow, 'top'); return b.top + b.height + g; })();
  const productEnd = layout === 'layout-4' ? product4.top + product4.height : panel5.top + panel5.height;
  // Layouts 4 and 5 on a story: the logo at the foot, centred, its box and growth those of layouts 1 and 2 (the user,
  // 2026-12-18), in the middle of the room between the product and the sticker at its tallest.
  const footLogo = !productLayout || !story ? undefined : ver
    ? { left: S.x + 0.3 * S.w, top: productEnd + (sticker.top - productEnd - logoTop.height * 2) / 2, width: logoTop.width, height: logoTop.height }
    : layout === 'layout-4' ? box(0.62, 0.84, 0.38, 0.05) : box(0.34, tall ? 0.83 : 0.79, 0.32, 0.055);
  const topStart = Math.max((ver === 'v2' ? 263 : 231) * ky, topLogoEnd), topLimit = Math.max(231 * ky, topLogoEnd);
  const bottomEnd = Math.min(1559 * ky, footLogo ? footLogo.top - g : Infinity);
  const productMin = (layout === 'layout-4' ? product4.height : panel5.height) * 0.6;
  const [column, fitScale] = useFitColumn(ver ? (ver === 'v3' ? { top: productLayout ? topLimit + productMin + g : topLimit }
    : { bottom: productLayout ? productEnd - productMin - g : sticker.top - 47 * ky })
    : boxes.at === 'bottom' ? { top: logoTop.top + logoTop.height + S.h * 0.02 }
    : layout === 'layout-4' ? { bottom: lineEnd + product4.height * 0.4 } : layout === 'layout-5' ? { bottom: lineEnd + panel5.height * 0.4 }
    : { bottom: ctaBox.top - S.h * 0.02 });
  const left = Math.min(boxes.h.left, boxes.l.left);
  // (A version's cells hug their words: no box height to centre in.)
  const B = ver ? { h: { ...boxes.h, height: 0 }, l: { ...boxes.l, height: 0 } } : boxes;
  const gapHL = ver ? 20 * ky : boxes.l.top - boxes.h.top - boxes.h.height;
  // Layouts 4 and 5: the words and the product (or panel) in one column, the product taking what's left.
  const region: CSSProperties = ver === 'v3' ? { top: topLimit, height: bottomEnd - topLimit }
    : ver ? { top: topStart, height: productEnd - topStart } : { top: boxes.h.top, height: productEnd - boxes.h.top };
  const nearWords = (gapBefore: number): CSSProperties => ver === 'v3' ? { marginBottom: g } : { marginTop: ver ? g : gapBefore };
  const cell = (key: 'headline' | 'line', value: string, b: Box, gap: number, { margin: _m, ...style }: CSSProperties) => value
    ? <Editable id={`${id}/${key}`} style={{ width: b.width, minHeight: b.height, marginLeft: b.left - left, display: 'flex', flexDirection: 'column',
      justifyContent: 'center', flex: 'none', boxSizing: 'border-box', whiteSpace: 'pre-line', ...style, marginTop: gap }}>{value}</Editable>
    : <div style={{ width: b.width, height: b.height, marginLeft: b.left - left, marginTop: gap, flex: 'none' }} />;
  const words = (hs: CSSProperties, ls: CSSProperties) => <div ref={column} style={{ display: 'flex', flexDirection: 'column', flex: 'none' }}>
    {cell('headline', ver === 'v2' ? '' : headline, B.h, 0, hs)}{cell('line', line, B.l, ver === 'v2' ? 0 : gapHL, ls)}</div>;
  const copy = (hs: CSSProperties, ls: CSSProperties) => <div style={{ position: 'absolute', left,
    ...(ver === 'v3' ? { bottom: H - bottomEnd } : ver ? { top: topStart } : boxes.at === 'top' ? { top: boxes.h.top } : { bottom: H - lineEnd }),
    display: 'flex', flexDirection: 'column' }}>{words(hs, ls)}</div>;

  switch (layout) {
    case 'layout-2': return sheet(<>
      {background(PHOTO.slope)}
      {/* The framed photo covers the frame as Picture's Story_2 does (24:4115): 88 px in at each
          side, 111 at the top, 904 x 1699 of 1080 x 1920 -- the background a margin round it. At
          9:16 the board's own crop; at other sizes the same margins, the photo filling its box. */}
      <Picture id={`${id}/frame/photo`} zone={zone} initialSrc={PHOTO.framed} slot
        initialCrop={tall ? [[0.26613, -0.44127, 0.54985], [0.3195, 0.68062, -8e-05]] : undefined}
        style={{ ...at({ left: W * 88 / 1080, top: H * 111 / 1920, width: W * 904 / 1080, height: H * 1699 / 1920 }), overflow: 'hidden' }} />
      {logo(logoTop, topGrow)}
      {copy(type(64 * fitScale, serif, 600, { textAlign: 'center' }), type(32 * fitScale, sans, 500, { textAlign: 'center' }))}
      {button(ctaBox)}
    </>);
    case 'layout-3': return sheet(<>
      {background(PHOTO.skier)}
      {logo(logoTop, topGrow)}
      {copy(type(96 * fitScale, serif, 600, { textAlign: 'center' }), type(34 * fitScale, condensed, 600, { textAlign: 'center', letterSpacing: '0.05em', textTransform: 'uppercase' }))}
      {button(ctaBox)}
    </>);
    case 'layout-4': return sheet(<>
      {/* A light ground for the dark type: a photo slot of its own, which the brief's photos don't fill. */}
      <Picture id={`${id}/ground/photo`} zone={zone} initialSrc={PHOTO.paper} slot style={at({ left: 0, top: 0, width: W, height: H })} />
      <div style={{ position: 'absolute', left, ...region, display: 'flex', flexDirection: ver === 'v3' ? 'column-reverse' : 'column' }}>
        {words(type(72 * fitScale, serif, 600, { textAlign: 'left' }), type(32 * fitScale, sans, 500, { textAlign: 'left' }))}
        <Picture id={`${id}/product/photo`} zone={zone} initialSrc={PHOTO.boards} slot style={{ position: 'relative', width: product4.width,
          marginLeft: product4.left - left, ...nearWords(product4.top - lineEnd), flex: '1 1 0', minHeight: product4.height * 0.6 }} />
      </div>
      {story ? logo(footLogo!, ver ? 2 : 1) : logo(logoBottom)}
      {button(story ? ctaBox : box(0.22, 0.8, 0.56, 0.1))}
    </>, SANDSTONE);
    case 'layout-5': return sheet(<>
      {background(PHOTO.rider)}
      <div style={{ position: 'absolute', left, ...region, display: 'flex', flexDirection: ver === 'v3' ? 'column-reverse' : 'column' }}>
        {words(type(80 * fitScale, serif, 600, { textAlign: 'center' }), type(34 * fitScale, sans, 500, { textAlign: 'center' }))}
        {/* The torn-paper panel: a photo slot (the board's paper), the product cut out on it. */}
        <div style={{ position: 'relative', width: panel5.width, marginLeft: panel5.left - left, ...nearWords(panel5.top - lineEnd), flex: '1 1 0', minHeight: panel5.height * 0.6 }}>
          <Picture id={`${id}/panel/photo`} zone={zone} initialSrc={PHOTO.paper} slot
            style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', clipPath: TORN }} />
          <Picture id={`${id}/product/photo`} zone={zone} initialSrc={PHOTO.boards} slot style={{ position: 'absolute', left: product5.left - panel5.left,
            top: product5.top - panel5.top, right: panel5.left + panel5.width - product5.left - product5.width, bottom: panel5.top + panel5.height - product5.top - product5.height }} />
        </div>
      </div>
      {story ? <>{logo(footLogo!, ver ? 2 : 1)}{button(ctaBox)}</> : logo(logoBottom)}
      {!story && button(box(0.22, tall ? 0.83 : 0.8, 0.56, 0.08))}
    </>);
    default: return sheet(<>
      {background(PHOTO.couple)}
      {logo(logoTop, topGrow)}
      {copy(type(72 * fitScale, serif, 600, { textAlign: 'center' }), type(34 * fitScale, sans, 500, { textAlign: 'center' }))}
      {button(ctaBox)}
    </>);
  }
}

/** A torn edge top and bottom (the board's paper panel), as a clip path in fractions. */
const TORN = `polygon(${[
  ...Array.from({ length: 21 }, (_, i) => `${i * 5}% ${[1.5, 0.4, 2.2, 0.8, 1.9, 0.2, 1.4, 2.4, 0.6, 1.7, 0.3, 2, 1.1, 0.5, 2.3, 0.9, 1.6, 0.2, 1.8, 0.7, 1.2][i]}%`),
  ...Array.from({ length: 21 }, (_, i) => `${100 - i * 5}% ${[98.4, 99.6, 97.8, 99.1, 98, 99.8, 98.6, 97.6, 99.4, 98.3, 99.7, 98, 98.9, 99.5, 97.7, 99.1, 98.4, 99.8, 98.2, 99.3, 98.8][i]}%`),
].join(', ')})`;
