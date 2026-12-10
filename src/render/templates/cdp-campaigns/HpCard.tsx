/** CDP's homepage card: a 2x1 card (2628 x 1314, the Template for Brands board's card frame,
 *  which is a blank placeholder there). A full-bleed photo slot -- the brief's photo, fed --
 *  with the brand's logo, a headline, a line and a button: one copy block, which smart placement
 *  moves clear of the photo's subject as it crops the photo round it. Every layer is a slot the studio edits; the button moves as one. */
import type { SheetAsset } from '../../../sheet/types';
import { Picture } from '../../../edit/Picture';
import { Editable, Ground } from '../../../edit/Editable';
import { ZONE_LIST, photoFor } from '../../../model/compose';
import { find } from '../../../model/media';
import { CdpMove, CdpCopyBlock, CdpButton, useFitColumn } from './Background';
import { Logo, BC_LOGO, at, type Box } from './Social';

export const HP_CARD_SIZE: [number, number] = [2628, 1314];
/** The 4:3 card at 2x the Arva board's 616 x 652 frame. */
export const HP_CARD_43_SIZE: [number, number] = [1232, 1304];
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
  // The headline, the line and the button in a column (auto layout, 2026-12-10): each at least its box, centred in it as
  // before, so a longer headline pushes the line and the button down instead of running into them; an empty line keeps
  // its room.
  // (The type's `margin: 0` left out: a shorthand after `marginTop` resets it.)
  const cell = (key: string, value: string | undefined, b: Box, gap: number, { margin: _m, ...style }: React.CSSProperties) => value
    ? <Editable id={`${id}/${key}`} style={{ width: b.width, minHeight: b.height, display: 'flex', flexDirection: 'column',
      justifyContent: 'center', flex: 'none', boxSizing: 'border-box', ...style, marginTop: gap }}>{value}</Editable>
    : <div style={{ marginTop: gap, width: b.width, height: b.height, flex: 'none' }} />;
  const head = box(0, 300, 1300, 320), sub = box(0, 640, 1150, 180), cta = box(0, 860, 560, 130);
  // (The card can't grow: words past its margin step the type down, useFitColumn.)
  const [column, fitScale] = useFitColumn(H - m);
  return <Ground id={`${id}/fill`} className="sheet" data-figma-compiled="" style={{ width: W, height: H, position: 'relative', overflow: 'hidden', background: INK }}>
    <Picture id={`${id}/background/photo`} zone={zone} initialSrc={PHOTO} slot style={at({ left: 0, top: 0, width: W, height: H })} />
    {/* A light shade over the whole photo (the copy moves round the subject, so no side is its own). */}
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'rgba(0,0,0,.16)' }} />
    {/* The copy as one block: smart placement (autoPlace.tsx) crops the photo round its subject and
        moves this clear of it. */}
    <CdpCopyBlock id={`${id}/copy`}>
      <Logo id={`${id}/brand/0`} src={item?.kind === 'brand' ? item.file : BC_LOGO} fill={WHITE} alt={brand || 'Backcountry'} b={box(0, 0, 640, 150)} />
      <div ref={column} style={{ position: 'absolute', left: head.left, top: head.top, display: 'flex', flexDirection: 'column' }}>
        {cell('headline', asset.copy.title || 'Headline', head, 0, type(150 * fitScale, '"Tiempos Headline", Georgia, serif', 600))}
        {cell('line', asset.copy.body, sub, sub.top - head.top - head.height, type(64 * fitScale, 'Flama, "Aktiv Grotesk", system-ui, sans-serif', 500))}
        <div style={{ position: 'relative', marginTop: cta.top - sub.top - sub.height, width: cta.width, height: cta.height, flex: 'none' }}>
          <CdpMove id={`${id}/cta/button`}>
            <div style={{ ...at({ ...cta, left: 0, top: 0 }), borderRadius: 8 * k, background: WHITE }} />
            <Editable id={`${id}/cta`} style={{ ...at({ ...cta, left: 0, top: 0 }), display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: '"Flama Condensed", Flama, system-ui, sans-serif', fontWeight: 600, fontSize: 60 * k, color: INK,
              letterSpacing: '0.04em', textTransform: 'uppercase' }}>{asset.copy.cta || 'Shop Now'}</Editable>
          </CdpMove>
        </div>
      </div>
    </CdpCopyBlock>
  </Ground>;
}

/** The homepage card at 4:3 (the user, 2026-12-10; the Arva board BC26_0456's card, `1:4679`, 616 wide): the photo at
 *  4:3, then the title and the line, then the button, in a column as the board's auto layout has it -- longer words push
 *  what follows down and the card grows. Filled as the 2:1 is: one creative, the same copy and photo (HP_SIZES). */
export function CdpHpCard43({ asset }: { asset: SheetAsset }) {
  const W = asset.size[0], id = asset.id, k = W / 616;
  const zone = ZONE_LIST.find(z => z.id === asset.media.photo) ?? photoFor('hike', 0);
  const sans = 'Flama, "Aktiv Grotesk", system-ui, sans-serif', BLACK = '#000000';
  const type = (size: number, weight: number, lineHeight: number) => ({ fontFamily: sans, fontWeight: weight, fontSize: size * k,
    lineHeight: `${lineHeight * k}px`, color: BLACK, margin: 0 });
  return <Ground id={`${id}/fill`} className="sheet" data-figma-compiled="" style={{ width: W, position: 'relative', background: WHITE,
    display: 'flex', flexDirection: 'column', gap: 16 * k, paddingBottom: 48 * k, boxSizing: 'border-box' }}>
    <div style={{ position: 'relative', width: W, height: 462 * k, flex: 'none', overflow: 'hidden' }}>
      <Picture id={`${id}/photo`} zone={zone} initialSrc={PHOTO} slot style={at({ left: 0, top: 0, width: W, height: 462 * k })} />
    </div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 * k }}>
      <Editable id={`${id}/headline`} style={type(24, 750, 36)}>{asset.copy.title || 'Headline'}</Editable>
      {asset.copy.body ? <Editable id={`${id}/line`} style={type(20, 600, 30)}>{asset.copy.body}</Editable> : null}
    </div>
    <div style={{ display: 'flex', gap: 16 * k }}>
      <CdpButton id={`${id}/cta/button`}><div style={{ background: BLACK, borderRadius: 3 * k, padding: `${8 * k}px ${24 * k}px`, minHeight: 40 * k,
        boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center' }}>
        <Editable id={`${id}/cta`} style={{ ...type(16, 700, 19), color: WHITE, letterSpacing: 0.2 * k, whiteSpace: 'nowrap' }}>{asset.copy.cta || 'Shop Now'}</Editable>
      </div></CdpButton>
    </div>
  </Ground>;
}
