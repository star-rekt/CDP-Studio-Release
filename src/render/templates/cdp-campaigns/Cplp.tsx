/** The brand page (CPLP) as its ContentStack modules, each an asset of its own (the user,
 *  2026-11-12: "each module as an asset").
 *
 *  Modules (one content each; a module's desktop and mobile share it):
 *   - Brand Billboard (`brand-billboard`, 3x1, 1440 x 480): a lifestyle photo, the brand's wordmark
 *     centred, an optional line (the Rossignol board's CPLP hero).
 *   - Callout (`cplp-callout` 1400 x 700, `cplp-callout-mobile` 360 x 568): the Card Hero (232:14663,
 *     232:14698) -- a copy panel (eyebrow, headline, line, one or two buttons) beside the picture,
 *     image right or left.
 *   - CPLP tile (`cplp-card`, 1440 x 480): a label on a solid colour -- Sandstone unless another is picked (the user,
 *     2026-12-18: CPLP tiles are solid colours, never a photo).
 *  The LP itself (`lp-desktop`, `lp-mobile`) is the boards' own page (design 2 by default).
 *
 *  Content ids: `cplp/<scope>/<module>/<slot>` (module: billboard, callout-N, card-N); the
 *  render plan of whichever asset is that module says what's in them (edit/feed.ts). */
import { useContext, type CSSProperties } from 'react';
import type { SheetAsset } from '../../../sheet/types';
import { Picture } from '../../../edit/Picture';
import { Editable, Ground, isDark } from '../../../edit/Editable';
import { Media, mediaSrc } from '../../../edit/Media';
import { useEdits, paintOf, picOf } from '../../../edit/store';
import { FeedCtx } from '../../../edit/feed';
import { CdpButton } from './Background';
import { ZONE_LIST, photoFor } from '../../../model/compose';
import { find } from '../../../model/media';
import { Logo, BC_LOGO, useAspect } from './Social';
import { cplpRoot, cplpIndex } from './cplpIds';
import { cplpPage, type PageBand } from './cplpPage';
import { COMPONENTS } from './components';
import { FigmaBand } from '../../figma/FigmaLayers';

export { cplpRoot, cplpIndex, cplpModule, CPLP_FORMATS } from './cplpIds';

const S = '/cdp-social/';
const PH = { hero: `${S}f875b2944ef55451292f9e313280942bbbfb81a9.jpg`, callout: `${S}82e0db47355d6dcb7949d9ce84a276e4775333ba.jpg` };
const INK = '#000000', PANEL = '#F3F3F3', WHITE = '#FFFFFF', SANDSTONE = '#F4EDE1';
const serif = '"Tiempos Headline", Georgia, serif', sans = 'Flama, "Aktiv Grotesk", system-ui, sans-serif';
const condensed = '"Flama Condensed", Flama, system-ui, sans-serif';
const t = (size: number, family: string, weight: number, extra: CSSProperties = {}): CSSProperties =>
  ({ fontFamily: family, fontWeight: weight, fontSize: size, lineHeight: 1.2, color: INK, margin: 0, ...extra });

type Ctx = { asset: SheetAsset; root: string; brand: string; logoSrc: string; zone: ReturnType<typeof photoFor> };
const ctxOf = (asset: SheetAsset): Ctx => {
  const brand = asset.media.brands?.[0] || '', item = brand ? find(brand) : undefined;
  return { asset, root: cplpRoot(asset.id), brand, logoSrc: item?.kind === 'brand' ? item.file : BC_LOGO,
    zone: ZONE_LIST.find(z => z.id === asset.media.photo) ?? photoFor('hike', 0) };
};
const photo = (c: Ctx, id: string, w: number, h: number, src: string, style: CSSProperties = {}) =>
  <Picture id={id} zone={c.zone} initialSrc={src} slot style={{ position: 'relative', width: w, height: h, overflow: 'hidden', flex: 'none', ...style }} />;
const line = (id: string, value: string, style: CSSProperties) => <Editable id={id} style={style}>{value}</Editable>;
// (On a dark panel the button turns white with black words: a black button on a black panel can't be seen.)
const button = (id: string, label: string, k: number, ink = INK) => <CdpButton id={`${id}/button`}><div style={{ background: ink, borderRadius: 3, padding: `${13 * k}px ${32 * k}px`, display: 'inline-block' }}>
  <Editable id={id} style={t(18 * k, sans, 650, { color: ink === INK ? WHITE : INK, whiteSpace: 'nowrap' })}>{label}</Editable></div></CdpButton>;

/** The callout's brand: its logo (the brief's, the library's, or one picked in the editor), left-aligned at the
 *  eyebrow's place; the brand's name as words only where there's no logo to show (never Backcountry's on a vendor's
 *  page). A logo the user sizes grows in the panel's flow, pushing the words down. */
function BrandMark({ c, id, h, maxW, dark, words }: { c: Ctx; id: string; h: number; maxW: number; dark: boolean; words: JSX.Element }) {
  const { edits } = useEdits();
  const fed = useContext(FeedCtx)?.logo(dark, id);
  const own = c.logoSrc !== BC_LOGO ? c.logoSrc : undefined, picked = picOf(edits, id).url;
  const r = useAspect(mediaSrc(edits, id, fed ?? own ?? '') || own || BC_LOGO);
  if (!fed && !own && !picked) return words;
  const w = Math.min(maxW, h * (r ?? 4));
  return <Media id={id} src={own ?? BC_LOGO} fill={dark ? WHITE : INK} alt={c.brand || 'Brand'}
    style={{ position: 'relative', width: w, height: w / (r ?? 4), objectFit: 'contain', flex: 'none' }} />;
}

/** The Brand Billboard, at any width (3x1). */
function Billboard({ c, W, H }: { c: Ctx; W: number; H: number }) {
  const id = `${c.root}/billboard`;
  return <div style={{ position: 'relative', width: W, height: H, overflow: 'hidden', background: INK, flex: 'none' }}>
    {photo(c, `${id}/background/photo`, W, H, PH.hero, { position: 'absolute', left: 0, top: 0 })}
    <Logo id={`${id}/brand/0`} src={c.logoSrc} fill={WHITE} alt={c.brand || 'Backcountry'} b={{ left: W * 0.25, top: H * 0.3, width: W * 0.5, height: H * 0.34 }} />
    <Editable id={`${id}/line`} style={{ position: 'absolute', left: W * 0.1, top: H * 0.72, width: W * 0.8, textAlign: 'center',
      ...t(H * 0.065, sans, 600, { color: WHITE, textShadow: '0 2px 12px rgba(0,0,0,.35)' }) }}>{''}</Editable>
  </div>;
}

/** A Callout: the Card Hero, desktop (copy panel beside the picture) or mobile (picture over the panel). Its panel is
 *  at least the board's height and grows with its words (auto layout, the user 2026-12-10): longer copy pushes the button
 *  down instead of spilling into what follows; on desktop the picture beside it grows to match.
 *  The panel is a background the user can pick and colour (`<callout>/panel/fill`, shared by desktop and mobile); on
 *  a dark colour its words, logo and button turn light. */
function Callout({ c, n, W, mobile, left }: { c: Ctx; n: number; W: number; mobile: boolean; left: boolean }) {
  const id = `${c.root}/callout-${n}`, k = mobile ? 1 : W / 1400;
  const { edits } = useEdits();
  const dark = isDark(paintOf(edits, `${id}/panel/fill`).bg ?? PANEL), ink = dark ? WHITE : INK;
  const headline = c.asset.copy.title || `Introducing ${c.brand || 'the brand'}`, sub = c.asset.copy.body || '';
  const panel = (w: number, h: number) => <Ground id={`${id}/panel/fill`} style={{ width: w, minHeight: h, background: PANEL, boxSizing: 'border-box', flex: 'none',
    padding: mobile ? 24 : `0 ${64 * k}px`, display: 'flex', flexDirection: 'column', justifyContent: mobile ? 'flex-start' : 'center', gap: (mobile ? 12 : 16) * k }}>
    <BrandMark c={c} id={`${id}/brand/0`} h={(mobile ? 40 : 56) * k} maxW={(w - (mobile ? 48 : 128 * k)) * 0.6} dark={dark}
      words={line(`${id}/eyebrow`, (c.brand || 'Brand').toUpperCase(), t((mobile ? 28 : 34) * k, condensed, 650, { letterSpacing: '0.02em', color: ink }))} />
    {line(`${id}/headline`, headline, t((mobile ? 40 : 60) * k, serif, 400, { lineHeight: 1.05, color: ink }))}
    {line(`${id}/line`, sub, t((mobile ? 18 : 22) * k, sans, 600, { lineHeight: 1.45, color: ink }))}
    <div style={{ display: 'flex', gap: 16 * k, marginTop: (mobile ? 8 : 16) * k }}>
      {button(`${id}/cta`, c.asset.copy.cta || 'Shop Now', k, ink)}{c.asset.copy.cta2 && button(`${id}/cta-2`, c.asset.copy.cta2, k, ink)}</div>
  </Ground>;
  if (mobile) return <div style={{ width: W, flex: 'none' }}>{photo(c, `${id}/image/photo`, W, 270, PH.callout)}{panel(W, 298)}</div>;
  // (3:1 -- the brand team sizes these close to 3:1, Blake Hedges's note on the CPLP callout, BC26_0516 Figma, the user
  // 2026-12-18; it was 2:1.)
  const pw = Math.round(W * 3 / 7), H = Math.round(W / 3);
  return <div style={{ display: 'flex', flexDirection: left ? 'row-reverse' : 'row', width: W, flex: 'none' }}>
    {panel(pw, H)}{photo(c, `${id}/image/photo`, W - pw, H, PH.callout, { height: 'auto', minHeight: H, alignSelf: 'stretch' })}</div>;
}

/** A CPLP tile (3x1, "New Arrivals", "Shop All"): its label on a solid colour, Sandstone unless the user picks another
 *  (`<card>/fill`; on a dark one the label turns white). A longer label wraps onto another line, centred, inside the
 *  tile's margins (auto layout, 2026-12-10) -- never run off its edges. */
function Card({ c, n, W }: { c: Ctx; n: number; W: number }) {
  // (Its label as Blake Hedges's BC_CPLP_Card sets it, BC26_0516 Figma, the user 2026-12-18: Flama 750 at 135.85 of 480,
  // line 139, #121212, 64 px in from each side.)
  const id = `${c.root}/card-${n}`, H = Math.round(W / 3);
  const { edits } = useEdits(), dark = isDark(paintOf(edits, `${id}/fill`).bg ?? SANDSTONE);
  return <Ground id={`${id}/fill`} style={{ position: 'relative', width: W, height: H, overflow: 'hidden', background: SANDSTONE, flex: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center', padding: `0 ${Math.round(W * 64 / 1440)}px`, boxSizing: 'border-box' }}>
    <CdpButton id={`${id}/label/button`} style={{ flex: '0 1 auto', maxWidth: '100%' }}>{line(`${id}/label`, ['Shop All', 'New Arrivals', 'Best Sellers'][(n - 1) % 3], t(H * 135.85 / 480, sans, 750, { position: 'relative', lineHeight: 139 / 135.85, color: dark ? WHITE : '#121212', textAlign: 'center' }))}</CdpButton>
  </Ground>;
}

/** The Card Hero in the LP's template (cplpPage.ts): the LP board's bands above and below, the Card Hero -- as drawn on
 *  its own, image right or left -- at the page's width in place of the LP's hero. */
function CplpPage({ asset, design }: { asset: SheetAsset; design?: string }) {
  const page = cplpPage(asset.format), Lp = page && COMPONENTS[page.component];
  if (!page || !Lp) return null;
  const c = ctxOf(asset), mobile = asset.format === 'cplp-callout-mobile';
  const bands = (list: PageBand[]) => list.map(b =>
    <FigmaBand.Provider key={b.section} value={{ top: b.top, height: b.height, blocks: [] }}><Lp asset={asset} /></FigmaBand.Provider>);
  return <Ground id={`${asset.id}/fill`} className="sheet" data-figma-compiled="" style={{ width: page.width, position: 'relative', background: WHITE }}>
    {bands(page.above)}
    <Callout c={c} n={cplpIndex(asset.id)} W={page.width} mobile={mobile} left={!mobile && design === 'image-left'} />
    {bands(page.below)}
  </Ground>;
}

/** The module asset, drawn on its own at its size. A callout is drawn in the LP's template (CplpPage). */
export function CdpCplpModule({ asset, design }: { asset: SheetAsset; design?: string }) {
  if (asset.format === 'cplp-callout' || asset.format === 'cplp-callout-mobile') return <CplpPage asset={asset} design={design} />;
  const c = ctxOf(asset), [W, H] = asset.size;
  const body = asset.format === 'brand-billboard' ? <Billboard c={c} W={W} H={H} />
    : <Card c={c} n={cplpIndex(asset.id)} W={W} />;
  return <Ground id={`${asset.id}/fill`} className="sheet" data-figma-compiled="" style={{ width: W, height: H, position: 'relative', overflow: 'hidden', background: WHITE }}>
    {body}</Ground>;
}
