/** A PLP card's files for the web team, as Blake Hedges's PLP card spec lays them out (BC26_0516 Figma: "PLP Card_Image",
 *  "PLP Card_Logo_Black" / "_White", "CTA Link", "Alt Text"; the user, 2026-12-18) -- beside the desktop and mobile
 *  mocks, which stay as previews:
 *   - the card's picture alone, 1758 x 1314 (the desktop card's picture at 2x, its crop the same), with Blake's safe
 *     zone shown in the editor (never exported) -- a frame set to export as JPG;
 *   - the brand's logo, solid black and solid white, at most 300 x 60 -- frames set to export as PNG. The brand's own
 *     files only, never recoloured (logo artwork untouched): a campaign logo read as black or white, else that variant
 *     from the Figma logo library, else a placeholder naming the brand and the logo still wanted;
 *   - the card's words as the web team enters them: its header (40 characters, two lines), its subhead (82), the
 *     button's link (the brief's, else blank to fill) and the picture's alt text (the file reader's description of the
 *     chosen picture, editable).
 *  The header and subhead are the desktop card's own (one set of words, the mocks' and these). */
import { useContext, useEffect, useState, type CSSProperties } from 'react';
import type { SheetAsset } from '../../../sheet/types';
import { Picture } from '../../../edit/Picture';
import { Editable, Ground } from '../../../edit/Editable';
import { Media } from '../../../edit/Media';
import { AssetVariants, BriefFiles, FeedCtx } from '../../../edit/feed';
import { ZONE_LIST, photoFor } from '../../../model/compose';
import { figmaLogos } from '../../../model/brandLogos';
import { cropOf, type FigmaLayout } from '../../figma/layout';
import { DESIGNS } from './designs';
import { BC_PLP_CARD_DESKTOP_1_4466_FIGMA } from './frames/bc-plp-card-desktop--1-4466/BcPlpCardDesktop_1_4466';
import { BC_PLP_CARD_DESKTOP_2_277_FIGMA } from './frames/bc-plp-card-desktop--2-277/BcPlpCardDesktop_2_277';

export const PLP_FILES_SIZE: [number, number] = [1758, 2214];
const IMG: [number, number] = [1758, 1314], LOGO: [number, number] = [300, 60];
const SAFE = { left: 240, top: 146, width: 1276, height: 1022 };
const INK = '#121212', sans = 'Flama, "Aktiv Grotesk", system-ui, sans-serif', condensed = '"Flama Condensed", Flama, system-ui, sans-serif';

/** The desktop card this asset is the files of: the same campaign scope. */
export const plpDesktopOf = (filesId: string) => filesId.replace(/^plp-card-files\//, 'plp-card-desktop/');

/** The brand's logo in one tone: the campaign's own file read as that tone, else the Figma library's, else none (and why). */
function useToneLogo(brand: string, tone: 'black' | 'white') {
  const own = useContext(FeedCtx)?.logoTone?.(tone);
  const [lib, setLib] = useState<{ src?: string; why?: string } | undefined>();
  useEffect(() => { let live = true; if (own || !brand) return;
    void figmaLogos(brand).then(x => { if (live) setLib({ src: x[tone], why: x[tone] ? undefined : x.why ?? `the ${brand} ${tone} variant is not in the Figma logo library` }); });
    return () => { live = false; }; }, [brand, tone, own]);
  return { src: own ?? lib?.src, why: own ? undefined : lib?.why };
}

function LogoFile({ id, brand, tone, x, y }: { id: string; brand: string; tone: 'black' | 'white'; x: number; y: number }) {
  const { src, why } = useToneLogo(brand, tone);
  const box: CSSProperties = { position: 'absolute', left: x, top: y, width: LOGO[0], height: LOGO[1] };
  const name = `PLP Card_Logo_${tone === 'black' ? 'Black' : 'White'}`;
  return <>
    {/* (A white logo shown on a dark tile in the studio -- outside the file, which exports bare.) */}
    {tone === 'white' && <div data-export="skip" style={{ ...box, background: '#2B2B2B' }} />}
    {/* A logo file is a slice to export; a placeholder for one that is missing is never one (data-export=skip): the
        file is simply not in the export, and the editor says so (data-logo-missing, the caption). */}
    <div {...(src ? { 'data-export-slice': 'PNG', 'data-export-name': name } : { 'data-export': 'skip', 'data-logo-missing': tone })} style={{ ...box, overflow: 'hidden' }}>
      {src ? <Media id={id} src={src} alt={`${brand} logo · ${tone}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
        : <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', whiteSpace: 'pre-line', boxSizing: 'border-box', border: `2px dashed ${tone === 'white' ? '#FFFFFF' : INK}`,
          font: `600 18px ${sans}`, color: tone === 'white' ? '#FFFFFF' : INK, textAlign: 'center', lineHeight: 1.1 }}>{`${brand || 'Brand'} logo · ${tone}\nneeded`}</div>}
    </div>
    {/* The caption keeps to its own column (the next logo starts 360 px on): it wraps, never runs into its neighbour. */}
    <div data-export="skip" style={{ position: 'absolute', left: x, top: y + LOGO[1] + 8, width: 330, font: `600 20px ${sans}`, lineHeight: 1.2, color: '#555' }}>
      {`Logo · ${tone}, PNG, 300 × 60 max`}
      {!src && <div style={{ color: '#C00000' }}>{`Missing, not exported: ${why ?? 'looking in the Figma logo library…'}`}</div>}</div>
  </>;
}

/** One of the spec's info cards (Blake's "CTA Link", "Alt Text"): a label and the words, editable. */
const card = (top: number, label: string, id: string, value: string, note: string) =>
  <div style={{ position: 'absolute', left: 0, top, width: IMG[0], boxSizing: 'border-box', padding: '22px 36px', background: '#F3F3F3', borderRadius: 20 }}>
    <div style={{ font: `700 40px ${condensed}`, color: INK }}>{label}<span style={{ font: `500 24px ${sans}`, color: '#777', marginLeft: 16 }}>{note}</span></div>
    <Editable id={id} style={{ font: `550 32px ${sans}`, color: INK, lineHeight: 1.4, minHeight: 45, whiteSpace: 'pre-wrap' }}>{value}</Editable>
  </div>;

const BOARDS = import.meta.glob<FigmaLayout>('./frames/bc-plp-card-desktop--*/layout.json', { eager: true, import: 'default' });

/** The desktop card's design as it's drawn (Cdp.tsx: the design chosen, else the format's first), with its board and the
 *  ids of its layers: where the file's picture and words come from when nothing was chosen. */
function desktopBoard(variant: string | undefined) {
  const list = DESIGNS.filter(d => d.format === 'plp-card-desktop');
  const d = list.find(x => x.id === variant?.replace(/~flip$/, '')) ?? list[0];
  const layout = d && Object.entries(BOARDS).find(([path]) => path.includes(`--${d.node.replace(':', '-')}/layout.json`))?.[1];
  const ids: Record<string, string> = d?.node === '2:277' ? BC_PLP_CARD_DESKTOP_2_277_FIGMA : BC_PLP_CARD_DESKTOP_1_4466_FIGMA;
  return layout ? { layout, ids } : undefined;
}

export function CdpPlpFiles({ asset }: { asset: SheetAsset }) {
  const desk = plpDesktopOf(asset.id), brand = asset.media.brands?.[0] ?? '';
  const zone = ZONE_LIST.find(z => z.id === asset.media.photo) ?? photoFor('hike', 0);
  const files = useContext(BriefFiles);
  // The alt text: the file reader's description of the picture the card shows.
  const pic = files?.assign?.[`${desk}/image/photo`], about = pic ? files?.reads?.[pic]?.about ?? '' : '';
  const alt = about.length > 125 ? `${about.slice(0, 122).replace(/\s+\S*$/, '')}…` : about;
  const [W, H] = PLP_FILES_SIZE;
  // The desktop card's own picture and words (its board's) where the brief gave none: the file is the mock's, never another.
  const board = desktopBoard(useContext(AssetVariants)[desk]);
  const layer = board?.layout.layers[board.ids['image/photo']], img = layer?.images?.[0] && board?.layout.assets?.[layer.images[0].ref];
  const crop = img && layer?.crop ? cropOf(layer.crop, [layer.w, layer.h], [img.w, img.h]) : undefined;
  const said = (k: 'header' | 'subhead') => board?.layout.layers[board.ids[k]]?.text?.chars.replace(/\{brand\}/gi, brand || '{brand}') ?? '';
  return <Ground id={`${asset.id}/fill`} className="sheet" data-figma-compiled="" style={{ width: W, height: H, position: 'relative', background: '#FFFFFF' }}>
    <div data-export-slice="JPG" data-export-name="PLP Card_Image" style={{ position: 'absolute', left: 0, top: 0, width: IMG[0], height: IMG[1], overflow: 'hidden' }}>
      <Picture id={`${desk}/image/photo`} zone={zone} slot initialSrc={img?.src} focus={crop?.focus} initialScale={crop?.initialScale} initialRotate={crop?.rotate} initialCrop={layer?.crop}
        style={{ position: 'absolute', left: 0, top: 0, width: IMG[0], height: IMG[1], overflow: 'hidden' }} />
      {/* Blake's safe zone: what the card's crops keep on every screen. The editor's only. */}
      <div data-export="skip" style={{ position: 'absolute', ...SAFE, boxSizing: 'border-box', border: '4px dashed rgba(208,0,0,.85)', background: 'rgba(208,0,0,.08)',
        display: 'grid', placeItems: 'center', font: `600 64px ${condensed}`, color: 'rgba(208,0,0,.85)', pointerEvents: 'none' }}>SAFE ZONE</div>
    </div>
    <div style={{ position: 'absolute', left: 0, top: IMG[1] + 10, font: `600 22px ${sans}`, color: '#555' }}>Image · JPG, 1758 × 1314, 2 MB max</div>
    <LogoFile id={`${asset.id}/logo-black`} brand={brand} tone="black" x={0} y={1384} />
    <LogoFile id={`${asset.id}/logo-white`} brand={brand} tone="white" x={360} y={1384} />
    <div style={{ position: 'absolute', left: 0, top: 1548, width: IMG[0] }}>
      {card(0, 'Header', `${desk}/header`, said('header'), '40 characters max, 2 lines')}
      {card(170, 'Subhead', `${desk}/subhead`, said('subhead'), '82 characters max, 2 lines')}
      {card(340, 'CTA Link', `${asset.id}/cta-link`, '', 'the button’s link')}
      {card(510, 'Alt Text', `${asset.id}/alt`, alt, 'the image’s alt text')}
    </div>
  </Ground>;
}
