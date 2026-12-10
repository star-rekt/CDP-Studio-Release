/** CDP's text banners in the brand page's look (replacing Bump 2's, the catalog's "GT, Text Banner"):
 *  a light strip, a line of copy and a link -- desktop (1378 x 78) and mobile (388 x 72) -- and the
 *  GT (1414 x 164): the brand's logo, a headline and a link on one row. Every line editable, the
 *  ground a fill, the logo a logo slot. A longer headline wraps onto another line and the strip grows to hold it (auto
 *  layout, 2026-12-10) -- never cut off with "…" -- the link staying beside it. */
import type { SheetAsset } from '../../../sheet/types';
import { Editable, Ground } from '../../../edit/Editable';
import { CdpButton } from './Background';
import { find } from '../../../model/media';
import { Logo, BC_LOGO } from './Social';

export const BANNER_FORMATS = new Set(['text-banner', 'text-banner-mobile', 'gt']);
const INK = '#000000', PANEL = '#F3F3F3';
const sans = 'Flama, "Aktiv Grotesk", system-ui, sans-serif', serif = '"Tiempos Headline", Georgia, serif';

export function CdpBanner({ asset }: { asset: SheetAsset }) {
  const [W, H] = asset.size, id = asset.id, gt = asset.format === 'gt';
  const brand = asset.media.brands?.[0] || '', item = brand ? find(brand) : undefined;
  const headline = asset.copy.title || (brand ? `Introducing ${brand}` : 'Headline'), cta = asset.copy.cta || 'Shop Now';
  const size = gt ? 44 : Math.min(26, H * 0.36);
  return <Ground id={`${id}/fill`} className="sheet" data-figma-compiled="" style={{ width: W, minHeight: H, position: 'relative', overflow: 'hidden',
    background: PANEL, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: gt ? 48 : 16, padding: '0 24px', boxSizing: 'border-box' }}>
    {gt && <div style={{ position: 'relative', width: 280, height: H * 0.5, flex: 'none' }}>
      <Logo id={`${id}/brand/0`} src={item?.kind === 'brand' ? item.file : BC_LOGO} fill={INK} alt={brand || 'Backcountry'}
        b={{ left: 0, top: 0, width: 280, height: H * 0.5 }} /></div>}
    <Editable id={`${id}/headline`} style={{ fontFamily: gt ? serif : sans, fontWeight: gt ? 400 : 600, fontSize: size, color: INK,
      flex: '0 1 auto', minWidth: 0, overflowWrap: 'break-word' }}>{headline}</Editable>
    <CdpButton id={`${id}/cta/button`}><Editable id={`${id}/cta`} style={{ fontFamily: sans, fontWeight: 650, fontSize: gt ? 22 : size * 0.8, color: INK,
      textDecoration: 'underline', textUnderlineOffset: 4, whiteSpace: 'nowrap', flex: 'none' }}>{cta}</Editable></CdpButton>
  </Ground>;
}
