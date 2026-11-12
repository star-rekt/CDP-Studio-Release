/** The brief's own files, fed into a campaign's slots: its photos into the photo
 *  slots (a background, a framed photo, a hero), its products into the cut-out
 *  slots, its logo into the logo slots -- until a designer picks something else
 *  for a slot, and again after a reset. Read at render time, never written into
 *  the edits, so a reset returns a slot to the brief's picture.
 *
 *  Which files are the brief's is the campaign's own list (Sheet.media: what its
 *  Wrike attachments, zips, dropped files and catalogue SKUs added to the media
 *  library). The photos are dealt across the assets in order, so neighbouring
 *  assets don't all open on the same picture, and two photo slots in one asset
 *  take different ones. On this machine; no AI. */
import { createContext, useContext } from 'react';
import type { UserMedia } from '../model/userMedia';
import type { FileRead } from '../sheet/types';
import { sharedRootOf } from '../render/templates/cdp-campaigns/cplpIds';

export type Feed = {
  /** A photo for a photo slot, or nothing (a decorative panel, a product slot). */
  photo(slot: string): string | undefined;
  /** A product picture for a cut-out slot. */
  product(slot: string): string | undefined;
  /** Whether a file is a product shot (only these are cut out of their background; a photo never is). */
  isProduct?(src: string): boolean;
  /** Whether what the slot is fed is a product shot (shown whole, in the slot's room clear of its words). */
  whole?(slot: string): boolean;
  /** The brief's logo: one made for a dark ground (reversed) when the slot is on one. */
  logo(dark: boolean, slot?: string): string | undefined;
};

/** The campaign's own files and its assets' order, given by whoever draws the campaign. */
export const BriefFiles = createContext<{ files: string[]; order: string[];
  /** What each file is (the file reader's, cached): which go in photo slots, which in product slots, which nowhere. */
  reads?: Record<string, FileRead>;
  /** The brief's picture for a slot, by slot id (the CDP fill's: a product section takes its product's own). */
  assign?: Record<string, string>;
  /** Lifestyle photos in the order they're dealt (the fill's unplaced first). */
  photoOrder?: string[] } | null>(null);
/** The feed for the asset being drawn (One.tsx). */
export const FeedCtx = createContext<Feed | null>(null);

const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

export function briefFeed(library: UserMedia[], files: string[], order: string[], assetId: string,
  reads: Record<string, FileRead> = {}, assign: Record<string, string> = {}, photoOrder: string[] = []): Feed | null {
  const rank = new Map(files.map((id, i) => [id, i]));
  const mine = library.filter(m => rank.has(m.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  if (!mine.length) return null;
  // Each asset's turn -- content an asset shares (a paid set's three sizes, `paid/...`) takes one turn for all its sizes.
  // (Counted among the assets the fill didn't place a picture in: those it placed keep theirs, the rest share what's left.)
  const placed = Object.keys(assign);
  const roots = [...new Set(order.map(id => sharedRootOf(id) ?? id))].filter(r => !placed.some(k => k.startsWith(`${r}/`)));
  const turnOf = (slot: string) => { const r = roots.findIndex(x => slot.startsWith(`${x}/`)); return r < 0 ? Math.max(0, roots.indexOf(sharedRootOf(assetId) ?? assetId)) : r; };
  const at = turnOf(`${assetId}/`);
  // An EPS's own low-resolution preview is a last resort, not a photo to open on.
  // What a file is: the file reader's reading where there is one (a lifestyle photo, a product shot, a logo -- or a
  // finished creative, a reference or a texture, which go in no slot), else the intake's guess from its name.
  const kindOf = (m: UserMedia) => { const k = reads[m.id]?.kind;
    return !k ? m.kind : k === 'lifestyle' ? 'photo' : k === 'product' ? 'product' : k === 'logo' ? 'brand' : 'none'; };
  const ranked = (m: UserMedia) => { const i = photoOrder.indexOf(m.id); return i < 0 ? photoOrder.length : i; };
  const photos = mine.filter(m => kindOf(m) === 'photo' && !m.tags.includes('preview')).sort((a, b) => ranked(a) - ranked(b));
  const products = mine.filter(m => kindOf(m) === 'product');
  const main = products.filter(m => !m.tags.includes('angle'));
  const logos = mine.filter(m => kindOf(m) === 'brand');
  // The asset's background takes the asset's photo, a framed photo the next, numbered tiles and
  // products the ones after in turn; any other photo slot one by its name.
  const role = (slot: string) => {
    const own = slot.startsWith(assetId) ? slot.slice(assetId.length) : slot;
    const n = /\/(?:tile|product)-(\d+)\//.exec(own);
    return /\/background\//.test(own) ? 0 : /\/frame\//.test(own) ? 1 : n ? Number(n[1]) + 1 : hash(own);
  };
  // Content an asset shares with another (the brand page's desktop and mobile: `cplp/...`) is dealt
  // the same on both.
  const deal = (list: UserMedia[], slot: string) =>
    list.length ? list[(turnOf(slot) + role(slot) - (/\/product-\d+\//.test(slot) ? 2 : 0)) % list.length].file : undefined;
  // A slot the fill chose for (a product section's own product) takes that file.
  const chosen = (slot: string) => { const m = assign[slot] ? library.find(x => x.id === assign[slot]) : undefined; return m?.file; };
  return {
    // A decorative panel, a layout's light ground or the box behind a block of copy keeps its own picture.
    photo: slot => chosen(slot) ?? (/\/(panel|ground|product|collage|text-container)\//.test(slot) ? undefined : deal(photos, slot)),
    product: slot => chosen(slot) ?? deal(main.length ? main : products, slot),
    isProduct: src => { const m = library.find(x => x.file === src); return !!m && kindOf(m) === 'product'; },
    whole: slot => { const m = assign[slot] ? library.find(x => x.id === assign[slot]) : undefined; return !!m && kindOf(m) === 'product'; },
    // An uploaded logo can't be recoloured, so one made for the ground comes first, then a vector.
    logo: dark => [...logos].sort((a, b) =>
      (+(b.tags.includes('reversed') === dark) - +(a.tags.includes('reversed') === dark)) || (+b.vector - +a.vector))[0]?.file,
  };
}
