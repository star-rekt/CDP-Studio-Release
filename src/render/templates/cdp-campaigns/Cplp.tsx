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
import { cplpPage, lpPage, type PageBand } from './cplpPage';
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
function BrandMark({ c, id, h, maxW, dark, words, byTone }: { c: Ctx; id: string; h: number; maxW: number; dark: boolean; words: JSX.Element;
  /** Prefer the campaign's own logo file read as the tone the ground wants (dark mark on light, light on dark). */ byTone?: boolean }) {
  const { edits } = useEdits();
  const feed = useContext(FeedCtx), toned = byTone ? feed?.logoTone?.(dark ? 'white' : 'black') : undefined;
  const fed = toned ?? feed?.logo(dark, id);
  const own = c.logoSrc !== BC_LOGO ? c.logoSrc : undefined, picked = picOf(edits, id).url;
  const r = useAspect(mediaSrc(edits, id, fed ?? own ?? '') || own || BC_LOGO);
  if (!fed && !own && !picked) return words;
  const w = Math.min(maxW, h * (r ?? 4));
  return <Media id={id} src={own ?? BC_LOGO} chosen={toned} fill={toned ? undefined : dark ? WHITE : INK} alt={c.brand || 'Brand'}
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

/** The LP's Card Hero as the designer's LP frames draw it (BC26_0516 Mountain Hardwear file 4Tyasu8HxadDIzppldrbnu,
 *  Desktop 51:12246, Mobile 51:12129; the user, 2026-12-18): desktop a 1280 x 503 split -- a 549 wide Sandstone panel
 *  (padding 58.5, its parts 29.3 apart, centred) holding the logo (141 x 77 in the file), the headline (Tiempos Headline
 *  54.86/57.6), the line (Flama 600 20.11/30.17) and a black button (Flama 650 16.46, 151 x 44), the picture filling the
 *  other 731; mobile the picture (360 x 270) over a panel (padding 24, parts 24 apart; logo 106 x 58, headline 40/46, line
 *  18/27, button Flama 650 16, 119 x 40). The panel is a background the user can pick and colour
 *  (`<asset>/card-hero/panel/fill`); on a dark one its words, logo and button turn light. The ids are the board's own
 *  (header -- the-hawk-has-landed on mobile -- and cardiff-snowcraft-hawk -- the board's words as their defaults, the fill's typed over them; brand/0, card-hero/card-hero/photo desktop, card-hero/text-container/photo mobile), so the fill, twins and fits reach them. */
function LpHero({ c, mobile, left }: { c: Ctx; mobile: boolean; left: boolean }) {
  const id = c.asset.id, { edits } = useEdits();
  const dark = isDark(paintOf(edits, `${id}/card-hero/panel/fill`).bg ?? SANDSTONE), ink = dark ? WHITE : INK;
  const W = mobile ? 360 : 1280, H = 503, pw = 549;
  const pad = mobile ? 24 : 58.514, gap = mobile ? 24 : 29.257;
  const words = c.asset.copy.cta || (c.brand ? `Shop ${c.brand}` : 'Shop Now');
  const panel = <Ground id={`${id}/card-hero/panel/fill`} style={{ width: mobile ? W : pw, minHeight: mobile ? undefined : H, background: SANDSTONE, boxSizing: 'border-box', flex: 'none',
    padding: pad, display: 'flex', flexDirection: 'column', justifyContent: mobile ? 'flex-start' : 'center', alignItems: 'flex-start', gap }}>
    <BrandMark c={c} id={`${id}/brand/0`} h={mobile ? 58.3 : 77.3} maxW={W === 360 ? 312 : pw - 2 * pad} dark={dark} words={<></>} byTone />
    <div style={{ display: 'flex', flexDirection: 'column', gap: mobile ? 4 : 7.314, alignSelf: 'stretch' }}>
      {line(`${id}/${mobile ? 'the-hawk-has-landed' : 'header'}`, 'The HAWK Has Landed', t(mobile ? 40 : 54.86, serif, 400, { lineHeight: `${mobile ? 46 : 57.6}px`, color: ink }))}
      {line(`${id}/cardiff-snowcraft-hawk`, 'Cardiff Snowcraft HAWK', t(mobile ? 18 : 20.114, sans, 600, { lineHeight: `${mobile ? 27 : 30.171}px`, color: ink }))}
    </div>
    <CdpButton id={`${id}/hero-cta/button`}><div style={{ background: ink, borderRadius: mobile ? 3 : 2.743, padding: mobile ? '8px 24px' : '7.314px 29.257px', display: 'inline-flex', alignItems: 'center', boxSizing: 'border-box', minHeight: mobile ? 40 : 44 }}>
      <Editable id={`${id}/hero-cta`} style={t(mobile ? 16 : 16.457, sans, 650, { lineHeight: mobile ? '19.2px' : '19.75px', color: dark ? INK : WHITE, whiteSpace: 'nowrap' })}>{words}</Editable></div></CdpButton>
  </Ground>;
  // (The picture the fill chose for the header: the board's Card Hero backdrop on desktop, the one photo slot on mobile.)
  const pic = (w: number, h: number, style: CSSProperties = {}) => photo(c, `${id}/card-hero/${mobile ? 'text-container' : 'card-hero'}/photo`, w, h, PH.callout, style);
  if (mobile) return <div style={{ width: W, flex: 'none' }}>{pic(W, 270)}{panel}</div>;
  return <div style={{ display: 'flex', flexDirection: left ? 'row-reverse' : 'row', width: W, flex: 'none' }}>
    {panel}{pic(W - pw, H, { height: 'auto', minHeight: H, alignSelf: 'stretch' })}</div>;
}

/** The LP (`lp-desktop`, `lp-mobile`): the LP board's site header, the Card Hero (LpHero), then its sort bar, listing and
 *  the rest -- no page title and no About strip, as the designer's frames have it (lpPage). */
export function LpPage({ asset, left }: { asset: SheetAsset; left: boolean }) {
  const mobile = asset.format === 'lp-mobile', page = lpPage(asset.format as 'lp-desktop' | 'lp-mobile'), Lp = page && COMPONENTS[page.component];
  if (!page || !Lp) return null;
  const bands = (list: PageBand[]) => list.map(b =>
    <FigmaBand.Provider key={b.section} value={{ top: b.top, height: b.height, blocks: [] }}><Lp asset={asset} /></FigmaBand.Provider>);
  return <Ground id={`${asset.id}/fill`} className="sheet" data-figma-compiled="" style={{ width: page.width, position: 'relative', background: WHITE }}>
    {bands(page.above)}
    <LpHero c={ctxOf(asset)} mobile={mobile} left={left} />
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
