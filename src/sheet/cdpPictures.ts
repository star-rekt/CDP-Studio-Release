/** A CDP email's pictures, decided by what each slot is for (understand.ts `slotJobsOf`) and what each of the brief's
 *  files shows (the file reader: its kind, its product, its colourway, its product type, its view) -- the same rules
 *  for every template and every brief:
 *   - a background is a still lifestyle photo (the plan's header photo for the header's);
 *   - a header's GIF is one family of the brief's products -- the products of one type (skis, not skis and boots) --
 *     each one's whole shot, one colourway after another: the family with the most products shot whole (the lead
 *     product's family on a tie); a brief with no two products of a type, its lead product's whole shots;
 *   - a product row's or spec's GIF is that product's own shots: whole, each colourway, then other angles, then close-ups;
 *   - a still product slot takes its section's product -- the header's, its family's lead -- one SKU: its main
 *     colourway (its first whole shot's), whole, then its other angles and close-ups, another colourway only when that
 *     one runs out; never a picture of another product, and one the section's GIF isn't already showing where there's
 *     another;
 *   - a lifestyle photo of one of the brief's products (the reader names it) only in that product's sections, or a
 *     header's of its family -- never in another product's;
 *   - no two GIFs in an email show the same frames, and no lifestyle photo is placed twice while unused ones remain. */
import type { FileRead, EmailPart } from './types';
import type { Content } from '../model/briefContent';
import type { UserMedia } from '../model/userMedia';
import { describeSection, slotJobsOf } from '../render/templates/cdp-campaigns/understand';

type Product = Content['products'][number];
type Slot = { id: string; wants?: string; box: number[] };
export type SectionPictures = { assign: Record<string, string>; gif: Record<string, string[]> };

export function emailPictures(o: {
  files: UserMedia[]; reads: Record<string, FileRead>; products: Product[];
  filesFor: (p: Product) => UserMedia[];
  /** A lifestyle photo not yet placed, of a shape, among those `ok` allows. */
  pickLife: (shape: string, ok?: (m: UserMedia) => boolean) => UserMedia | undefined;
  /** The header's photo from Claude's picture plan, when it planned one. */
  headerPhoto?: () => UserMedia | undefined;
}) {
  const { reads } = o;
  const kind = (m: UserMedia) => reads[m.id]?.kind ?? (m.kind === 'photo' ? 'lifestyle' : m.kind);
  // (A catalogue SKU's main shot is its whole product; its numbered angles the rest -- whatever the reader called them.)
  const viewOf = (m: UserMedia) => m.tags.includes('main') ? 'whole' : reads[m.id]?.view || (m.tags.includes('angle') ? 'angle' : 'whole');
  const RANK: Record<string, number> = { whole: 0, angle: 1, detail: 2, 'in-use': 3 };
  // One of each colourway first, then the next of each: a GIF and a row show the product's range, not one colourway's
  // close-ups.
  // (A catalogue shot is its SKU's: its style code, then its colourway.)
  const codeOf = (m: UserMedia) => m.name.toUpperCase().match(/\b([A-Z]{3}[A-Z0-9]{4})(?=-|\))/)?.[1] ?? '';
  const spread = (list: UserMedia[]) => {
    const by = new Map<string, UserMedia[]>();
    for (const m of list) { const k = `${codeOf(m)}|${(reads[m.id]?.variant ?? '').toLowerCase()}`; by.set(k, [...(by.get(k) ?? []), m]); }
    const out: UserMedia[] = [];
    for (let i = 0; out.length < list.length; i++) for (const l of by.values()) if (l[i]) out.push(l[i]);
    return out;
  };
  // A product's shots: whole, then other angles, then close-ups -- each a colourway at a time.
  const shotsOf = (p: Product) => {
    const all = o.filesFor(p).filter(m => kind(m) === 'product');
    return [0, 1, 2, 3].flatMap(r => spread(all.filter(m => (RANK[viewOf(m)] ?? 1) === r)));
  };
  const wholesOf = (p: Product) => { const s = shotsOf(p), w = s.filter(m => viewOf(m) === 'whole'); return w.length ? w : s.slice(0, 1); };
  // A product's type: what the reader called its shots, the most said ("ski" and "skis" one).
  const norm = (t = '') => t.toLowerCase().trim().replace(/s$/, '');
  const typeOf = (p: Product) => {
    const n = new Map<string, number>();
    for (const m of o.filesFor(p)) { const t = norm(reads[m.id]?.type); if (t) n.set(t, (n.get(t) ?? 0) + 1); }
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const lead = o.products.find(p => shotsOf(p).length) ?? o.products[0];

  // The header's family: products of one type, the most of them shot whole; the lead's on a tie.
  const family = (() => {
    const groups = new Map<string, Product[]>();
    for (const p of o.products) { if (!shotsOf(p).length) continue; const k = typeOf(p) ?? `#${p.name}`; groups.set(k, [...(groups.get(k) ?? []), p]); }
    const ranked = [...groups.values()].sort((a, b) => b.length - a.length || +b.includes(lead) - +a.includes(lead)
      || b.reduce((t, p) => t + wholesOf(p).length, 0) - a.reduce((t, p) => t + wholesOf(p).length, 0));
    return ranked[0] ?? (lead ? [lead] : []);
  })();

  const usedGifs = new Set<string>();
  const unique = (frames: UserMedia[]) => {
    // Never the same frames as another GIF of the email: started one later, else one fewer.
    for (let k = 0; k < frames.length; k++) {
      const f = [...frames.slice(k), ...frames.slice(0, k)], key = f.map(m => m.id).join('|');
      if (!usedGifs.has(key) && ![...usedGifs].some(u => new Set(u.split('|')).size === f.length && f.every(m => u.split('|').includes(m.id)))) return f;
    }
    return frames.slice(1);
  };
  const familyFrames = (n: number) => {
    const lists = family.map(p => spread(wholesOf(p)));
    const out: UserMedia[] = [];
    for (let i = 0; out.length < n && lists.some(l => l[i]); i++) for (const l of lists) if (l[i] && out.length < n) out.push(l[i]);
    // One product only: its other angles too.
    if (family.length === 1) for (const m of shotsOf(family[0])) if (out.length < n && !out.includes(m) && viewOf(m) !== 'detail') out.push(m);
    return out;
  };
  const productFrames = (p: Product, n: number, life: boolean) => {
    const photos = life ? o.filesFor(p).filter(m => kind(m) === 'lifestyle') : [];
    return [...(photos.length >= 2 ? photos : []), ...shotsOf(p)].slice(0, n);
  };

  /** A section's pictures: by its slots' jobs, for its product (a row's, a spec's) or none (the header: its family's). */
  return (p: EmailPart, slots: Slot[], product?: Product): SectionPictures => {
    const role = describeSection(p).role, jobs = slotJobsOf(p, slots);
    const out: SectionPictures = { assign: {}, gif: {} };
    const shape = (b: number[]) => b[2] / b[3] > 1.2 ? 'landscape' : b[2] / b[3] < 0.85 ? 'portrait' : 'square';
    const mine = product ?? (role === 'header' ? family[0] : lead);
    const shown = new Set<string>();
    // A photo of one of the brief's products belongs to that product's sections (a header's: its family's).
    const named = (m: UserMedia) => o.products.find(x => x.name === reads[m.id]?.product || o.filesFor(x).includes(m));
    const fits = (m: UserMedia) => { const n = named(m); return !n || (product ? n === product : role === 'header' && family.includes(n)); };
    const life = (b: number[]) => o.pickLife(shape(b), fits);
    // GIFs first: the section's stills then show what its GIF doesn't.
    for (const j of jobs.filter(x => x.job === 'gif')) {
      const n = Math.max(2, j.frames ?? 4);
      const raw = j.shows === 'family' ? familyFrames(n) : j.shows === 'product' && mine ? productFrames(mine, n, false)
        : j.shows === 'lifestyle' && product ? productFrames(product, n, true)
        : Array.from({ length: n }, () => life(j.box)).filter((m): m is UserMedia => !!m);
      const frames = unique([...new Set(raw)]);
      if (frames.length >= 2) {
        usedGifs.add(frames.map(m => m.id).join('|'));
        out.gif[j.slot] = frames.map(m => m.id);
        frames.forEach(m => shown.add(m.id));
      } else Object.assign(j, { job: j.shows === 'lifestyle' && !product ? 'lifestyle' : 'product' });
    }
    // Its stills: one SKU -- the main colourway's, one of each view first (whole, angle, close-up: never two of its whole
    // shot side by side while it has another view), then its repeats, then the other colourways'.
    const all = mine ? shotsOf(mine) : [], vr = (m: UserMedia) => `${codeOf(m)}|${(reads[m.id]?.variant ?? '').toLowerCase()}`;
    const main = all[0] && vr(all[0]), sku = all.filter(m => vr(m) === main);
    const firsts = sku.filter((m, i) => sku.findIndex(x => viewOf(x) === viewOf(m)) === i);
    const stills = [...firsts, ...sku.filter(m => !firsts.includes(m)), ...all.filter(m => vr(m) !== main)];
    for (const j of jobs) {
      if (j.job === 'gif') continue;
      let m: UserMedia | undefined;
      if (j.job === 'background') m = (role === 'header' ? o.headerPhoto?.() : undefined) ?? life(j.box);
      else if (j.job === 'lifestyle') {
        // A product row's photo: one of its product's, if the brief has one; else any not yet used.
        const own = product ? o.filesFor(product).filter(x => kind(x) === 'lifestyle' && !shown.has(x.id)) : [];
        m = own[0] ?? life(j.box);
      } else {
        // In order, one the section isn't already showing -- a header's still is its product's whole shot (its hero, the
        // GIF beside it moving through the family).
        const pool = role === 'header' ? [...stills.filter(x => viewOf(x) === 'whole'), ...stills] : stills;
        m = pool.find(x => !shown.has(x.id) && (role !== 'header' || viewOf(x) === 'whole')) ?? pool[0];
      }
      if (m) { out.assign[j.slot] = m.id; shown.add(m.id); }
    }
    return out;
  };
}
