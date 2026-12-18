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
import { BriefFiles, FeedCtx } from '../../../edit/feed';
import { ZONE_LIST, photoFor } from '../../../model/compose';

export const PLP_FILES_SIZE: [number, number] = [1758, 2214];
const IMG: [number, number] = [1758, 1314], LOGO: [number, number] = [300, 60];
const SAFE = { left: 240, top: 146, width: 1276, height: 1022 };
const INK = '#121212', sans = 'Flama, "Aktiv Grotesk", system-ui, sans-serif', condensed = '"Flama Condensed", Flama, system-ui, sans-serif';

/** The desktop card this asset is the files of: the same campaign scope. */
export const plpDesktopOf = (filesId: string) => filesId.replace(/^plp-card-files\//, 'plp-card-desktop/');

type LogoItem = { id: string; brand: string; variant: string; light: boolean };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const figma = new Map<string, Promise<Partial<Record<'black' | 'white', string>>>>();
/** The brand's solid black and white logos from the Figma logo library (server/figmaLogos.ts), as files: its variants
 *  named black and white (a lockup's colour after "·"), once per brand. */
function figmaLogos(brand: string) {
  const key = norm(brand);
  if (!figma.has(key)) figma.set(key, (async () => {
    const r = await fetch('/api/figma-logos'); if (!r.ok) return {};
    const items = ((await r.json()).items ?? []) as LogoItem[];
    const mine = items.filter(i => norm(i.brand) === key);
    const out: Partial<Record<'black' | 'white', string>> = {};
    for (const tone of ['black', 'white'] as const) {
      const i = mine.find(x => new RegExp(`(^|[=·\\s])${tone}$`, 'i').test(x.variant.trim()));
      if (!i) continue;
      const res = await fetch(`/api/figma-logos/full/${encodeURIComponent(i.id)}`);
      if (res.ok) out[tone] = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(await res.text())))}`;
    }
    return out;
  })().catch(() => ({})));
  return figma.get(key)!;
}

/** The brand's logo in one tone: the campaign's own file read as that tone, else the Figma library's, else none. */
function useToneLogo(brand: string, tone: 'black' | 'white') {
  const own = useContext(FeedCtx)?.logoTone?.(tone);
  const [lib, setLib] = useState<string | undefined>();
  useEffect(() => { let live = true; if (own || !brand) return;
    void figmaLogos(brand).then(x => { if (live) setLib(x[tone]); }); return () => { live = false; }; }, [brand, tone, own]);
  return own ?? lib;
}

function LogoFile({ id, brand, tone, x, y }: { id: string; brand: string; tone: 'black' | 'white'; x: number; y: number }) {
  const src = useToneLogo(brand, tone);
  const box: CSSProperties = { position: 'absolute', left: x, top: y, width: LOGO[0], height: LOGO[1] };
  return <>
    {/* (A white logo shown on a dark tile in the studio -- outside the file, which exports bare.) */}
    {tone === 'white' && <div data-export="skip" style={{ ...box, background: '#2B2B2B' }} />}
    <div data-export-slice="PNG" data-export-name={`PLP Card_Logo_${tone === 'black' ? 'Black' : 'White'}`} style={{ ...box, overflow: 'hidden' }}>
      {src ? <Media id={id} src={src} alt={`${brand} logo · ${tone}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
        : <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', whiteSpace: 'pre-line', boxSizing: 'border-box', border: `2px dashed ${tone === 'white' ? '#FFFFFF' : INK}`,
          font: `600 18px ${sans}`, color: tone === 'white' ? '#FFFFFF' : INK, textAlign: 'center', lineHeight: 1.1 }}>{`${brand || 'Brand'} logo · ${tone}\nneeded`}</div>}
    </div>
    <div style={{ position: 'absolute', left: x, top: y + LOGO[1] + 10, font: `600 22px ${sans}`, color: '#555' }}>
      {`Logo · ${tone}, PNG, 300 × 60 max${src ? '' : ' -- missing: ask the vendor'}`}</div>
  </>;
}

/** One of the spec's info cards (Blake's "CTA Link", "Alt Text"): a label and the words, editable. */
const card = (top: number, label: string, id: string, value: string, note: string) =>
  <div style={{ position: 'absolute', left: 0, top, width: IMG[0], boxSizing: 'border-box', padding: '22px 36px', background: '#F3F3F3', borderRadius: 20 }}>
    <div style={{ font: `700 40px ${condensed}`, color: INK }}>{label}<span style={{ font: `500 24px ${sans}`, color: '#777', marginLeft: 16 }}>{note}</span></div>
    <Editable id={id} style={{ font: `550 32px ${sans}`, color: INK, lineHeight: 1.4, minHeight: 45, whiteSpace: 'pre-wrap' }}>{value}</Editable>
  </div>;

export function CdpPlpFiles({ asset }: { asset: SheetAsset }) {
  const desk = plpDesktopOf(asset.id), brand = asset.media.brands?.[0] ?? '';
  const zone = ZONE_LIST.find(z => z.id === asset.media.photo) ?? photoFor('hike', 0);
  const files = useContext(BriefFiles);
  // The alt text: the file reader's description of the picture the card shows.
  const pic = files?.assign?.[`${desk}/image/photo`], about = pic ? files?.reads?.[pic]?.about ?? '' : '';
  const alt = about.length > 125 ? `${about.slice(0, 122).replace(/\s+\S*$/, '')}…` : about;
  const [W, H] = PLP_FILES_SIZE;
  return <Ground id={`${asset.id}/fill`} className="sheet" data-figma-compiled="" style={{ width: W, height: H, position: 'relative', background: '#FFFFFF' }}>
    <div data-export-slice="JPG" data-export-name="PLP Card_Image" style={{ position: 'absolute', left: 0, top: 0, width: IMG[0], height: IMG[1], overflow: 'hidden' }}>
      <Picture id={`${desk}/image/photo`} zone={zone} slot style={{ position: 'absolute', left: 0, top: 0, width: IMG[0], height: IMG[1], overflow: 'hidden' }} />
      {/* Blake's safe zone: what the card's crops keep on every screen. The editor's only. */}
      <div data-export="skip" style={{ position: 'absolute', ...SAFE, boxSizing: 'border-box', border: '4px dashed rgba(208,0,0,.85)', background: 'rgba(208,0,0,.08)',
        display: 'grid', placeItems: 'center', font: `600 64px ${condensed}`, color: 'rgba(208,0,0,.85)', pointerEvents: 'none' }}>SAFE ZONE</div>
    </div>
    <div style={{ position: 'absolute', left: 0, top: IMG[1] + 10, font: `600 22px ${sans}`, color: '#555' }}>Image · JPG, 1758 × 1314, 2 MB max</div>
    <LogoFile id={`${asset.id}/logo-black`} brand={brand} tone="black" x={0} y={1384} />
    <LogoFile id={`${asset.id}/logo-white`} brand={brand} tone="white" x={360} y={1384} />
    <div style={{ position: 'absolute', left: 0, top: 1500, width: IMG[0] }}>
      {card(0, 'Header', `${desk}/header`, asset.copy.title || '', '40 characters max, 2 lines')}
      {card(170, 'Subhead', `${desk}/subhead`, asset.copy.body || '', '82 characters max, 2 lines')}
      {card(340, 'CTA Link', `${asset.id}/cta-link`, '', 'the button’s link')}
      {card(510, 'Alt Text', `${asset.id}/alt`, alt, 'the image’s alt text')}
    </div>
  </Ground>;
}
