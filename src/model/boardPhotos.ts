/** The in-app pictures: the photographs on the CDP boards the templates were
 *  compiled from, as the template lab brought them in (each frame's layout.json
 *  lists its images). Each picture once, named by the first design it's on.
 *  Logos, icons and strips are left out by their size and shape. */
import { DESIGNS } from '../render/templates/cdp-campaigns/designs';

type Asset = { src: string; w: number; h: number };

// The whole layout, not its `assets`: a frame with no pictures (a text-only intro) has none.
const LAYOUTS = import.meta.glob<{ assets?: Record<string, Asset> }>('../render/templates/cdp-campaigns/frames/*/layout.json',
  { eager: true, import: 'default' });

export type BoardPhoto = { id: string; name: string; file: string; note: string };

export const BOARD_PHOTOS: BoardPhoto[] = (() => {
  const seen = new Set<string>(), out: BoardPhoto[] = [];
  for (const [path, { assets }] of Object.entries(LAYOUTS)) {
    // frames/<name>--<node>/layout.json: the node names the design.
    const node = /--(\d+)-(\d+)\/layout\.json$/.exec(path);
    const design = node && DESIGNS.find(d => d.node === `${node[1]}:${node[2]}`);
    for (const [hash, a] of Object.entries(assets ?? {})) {
      if (seen.has(hash) || !/\.(jpe?g|png)$/i.test(a.src)) continue;
      // A photograph: big enough to fill a slot, and not a strip or a lockup.
      if (Math.min(a.w, a.h) < 400 || Math.max(a.w / a.h, a.h / a.w) > 3) continue;
      seen.add(hash);
      out.push({ id: `board-${hash}`, file: a.src, name: design?.name ?? 'CDP board',
        note: `${design ? `${design.format} · ` : ''}${Math.round(a.w)}×${Math.round(a.h)}` });
    }
  }
  return out;
})();

/** What a picture slot offers: the campaign's photos and product shots (its brief's files, the catalogue's, uploads),
 *  newest first. The boards' own pictures (every vendor's) only for a campaign with none of its own -- Reset brings a
 *  slot's board picture back. */
export const galleryPhotos = <T extends { kind: string },>(library: T[]): (T | BoardPhoto)[] => {
  const own = library.filter(i => i.kind === 'photo' || i.kind === 'product').reverse();
  return own.length ? own : BOARD_PHOTOS;
};
