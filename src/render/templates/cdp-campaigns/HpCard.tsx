/** CDP's homepage card: a 2x1 card (2628 x 1314, the Template for Brands board's card frame,
 *  which is a blank placeholder there). A full-bleed photo slot -- the brief's photo, fed --
 *  with the brand's logo, a headline, a line and a button: one copy block, which smart placement
 *  moves clear of the photo's subject as it crops the photo round it. Every layer is a slot the studio edits; the button moves as one. */
import type { SheetAsset } from '../../../sheet/types';
import { Picture } from '../../../edit/Picture';
import { Editable, Ground } from '../../../edit/Editable';
import { ZONE_LIST, photoFor } from '../../../model/compose';
import { find } from '../../../model/media';
import { CdpMove, CdpCopyBlock } from './Background';
import { Logo, BC_LOGO, at, type Box } from './Social';

export const HP_CARD_SIZE: [number, number] = [2628, 1314];
const WHITE = '#FFFFFF', INK = '#121212';
const PHOTO = '/cdp-social/f875b2944ef55451292f9e313280942bbbfb81a9.jpg';

export function CdpHpCard({ asset }: { asset: SheetAsset }) {
  const [W, H] = asset.size, id = asset.id, k = H / 1314;
  const zone = ZONE_LIST.find(z => z.id === asset.media.photo) ?? photoFor('hike', 0);
  const brand = asset.media.brands?.[0], item = brand ? find(brand) : undefined;
  const m = 120 * k;
  const box = (x: number, y: number, w: number, h: number): Box => ({ left: m + x * k, top: m + y * k, width: w * k, height: h * k });
  const type = (size: number, family: string, weight: number) => ({ fontFamily: family, fontWeight: weight, fontSize: size * k,
    lineHeight: 1.08, color: WHITE, textShadow: '0 2px 14px rgba(0,0,0,.35)', margin: 0 });
  const text = (key: string, value: string | undefined, b: Box, style: React.CSSProperties) => value
    ? <Editable id={`${id}/${key}`} style={{ ...at(b), display: 'flex', flexDirection: 'column', justifyContent: 'center', ...style }}>{value}</Editable> : null;
  const cta = box(0, 860, 560, 130);
  return <Ground id={`${id}/fill`} className="sheet" data-figma-compiled="" style={{ width: W, height: H, position: 'relative', overflow: 'hidden', background: INK }}>
    <Picture id={`${id}/background/photo`} zone={zone} initialSrc={PHOTO} slot style={at({ left: 0, top: 0, width: W, height: H })} />
    {/* A light shade over the whole photo (the copy moves round the subject, so no side is its own). */}
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'rgba(0,0,0,.16)' }} />
    {/* The copy as one block: smart placement (autoPlace.tsx) crops the photo round its subject and
        moves this clear of it. */}
    <CdpCopyBlock id={`${id}/copy`}>
      <Logo id={`${id}/brand/0`} src={item?.kind === 'brand' ? item.file : BC_LOGO} fill={WHITE} alt={brand || 'Backcountry'} b={box(0, 0, 640, 150)} />
      {text('headline', asset.copy.title || 'Headline', box(0, 300, 1300, 320), type(150, '"Tiempos Headline", Georgia, serif', 600))}
      {text('line', asset.copy.body, box(0, 640, 1150, 180), type(64, 'Flama, "Aktiv Grotesk", system-ui, sans-serif', 500))}
      <CdpMove id={`${id}/cta/button`}>
        <div style={{ ...at(cta), borderRadius: 8 * k, background: WHITE }} />
        <Editable id={`${id}/cta`} style={{ ...at(cta), display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: '"Flama Condensed", Flama, system-ui, sans-serif', fontWeight: 600, fontSize: 60 * k, color: INK,
          letterSpacing: '0.04em', textTransform: 'uppercase' }}>{asset.copy.cta || 'Shop Now'}</Editable>
      </CdpMove>
    </CdpCopyBlock>
  </Ground>;
}
