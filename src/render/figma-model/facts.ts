/** A captured Figma frame's facts, read from its structure alone -- no AI, nothing written by hand per
 *  template. What a brief has to be able to fill (pick.ts decides) and what the frame can carry:
 *   - family: which asset the frame is (email body / email section hero or secondary / LP / PLP card);
 *   - products: the product rows (a keep row of bare pictures with no words is a SKU grid: one product each);
 *   - pictures: every picture slot (assemble's slotsOf), by what it wants: a `photo` (lifestyle fills it
 *     whole), a `cutout` (a panel a product shot is laid on), a `card` (a card the words share: the product
 *     goes in the room they leave), a `thumb` (under ~150px: optional, hidden when unfilled);
 *   - gifs: same-size pictures stacked in one place (a GIF's frames), one per stack;
 *   - copy: each text's role by its place in its row and the characters the designer sized it for (`room`
 *     is what assemble's say() lets in without cutting: 1.4x, at least 24);
 *   - logos: layers named as a logo (the brand's own is kept; others get the brief's logo file). */
import type { Captured, FNode } from './FigmaModel';
import { sectionsOf, slotsOf } from './assemble';

export type Family = 'email-body' | 'hero' | 'secondary' | 'lp-desktop' | 'lp-mobile' | 'plp-card-desktop' | 'plp-card-mobile';
export type Wants = 'photo' | 'cutout' | 'card' | 'thumb';
export type Shape = 'landscape' | 'portrait' | 'square';
export type PicFact = { row: 'hero' | 'product' | 'closer' | 'grid' | 'other'; product?: number; wants: Wants; shape: Shape; w: number; h: number; gif: number };
export type CopyFact = { row: 'hero' | 'product' | 'closer' | 'text'; product?: number; role: 'headline' | 'line' | 'body' | 'cta'; chars: number; room: number };
export type Facts = {
  slug: string; nodeId: string; w: number; h: number; family: Family;
  products: number;
  /** The largest grid of bare same-size pictures with no words (a SKU grid, or a row of extra swatches). */
  grids: number;
  pictures: PicFact[];
  /** Totals by what the slots want (thumbs left out: they are optional). */
  photos: number; cutouts: number; cards: number;
  gifs: number;
  copy: CopyFact[];
  logos: number;
};

type Box = { x: number; y: number; w: number; h: number };
const box = (n: FNode): Box => { const b = n.absoluteBoundingBox!; return { x: b.x, y: b.y, w: b.width, h: b.height }; };
const shapeOf = (b: Box): Shape => b.w / b.h > 1.2 ? 'landscape' : b.w / b.h < 0.85 ? 'portrait' : 'square';
const covers = (a: Box, b: Box) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 && (w * h) / Math.min(a.w * a.h, b.w * b.h) >= 0.8; };
/** What assemble's say() lets a text hold before it cuts to whole sentences. */
export const roomOf = (chars: number) => Math.max(24, chars * 1.4);

export function familyOf(w: number, h: number, name: string): Family {
  if (/^secondary/i.test(name)) return 'secondary';
  if (/^hero/i.test(name) && h < 900) return 'hero';
  if (/plp card/i.test(name)) return w > 1200 ? 'plp-card-desktop' : 'plp-card-mobile';
  if (w <= 500) return 'lp-mobile';
  if (w >= 1250) return 'lp-desktop';
  return 'email-body';
}

function logosIn(doc: FNode) {
  let k = 0;
  (function walk(n: FNode, top: boolean) {
    if (n.visible === false) return;
    if (!top && /^(INSTANCE|COMPONENT|VECTOR|GROUP|FRAME|BOOLEAN_OPERATION)$/.test(n.type) && /\blogo\b/i.test(n.name) && !/backcountry|bc[_ ]|summit/i.test(n.name)) { k++; return; }
    (n.children ?? []).forEach(c => walk(c, false));
  })(doc, true);
  return k;
}

export function factsOf(data: Captured): Facts {
  const doc = data.document, b = box(doc);
  const family = familyOf(b.w, b.h, doc.name);
  const secs = sectionsOf(doc);
  const pictures: PicFact[] = [], copy: CopyFact[] = [];
  let products = 0, product = -1, grids = 0;
  const textOnly = !secs.some(s => s.kind !== 'keep');
  for (const s of secs) {
    const words = s.texts.filter(t => !t.button).sort((x, y) => y.size - x.size);
    const area = s.box.w * s.box.h;
    const notes = words.some(t => /^(SL|PH|Sender Name)\s*:/i.test((t.n.characters ?? '').trim()));
    const chrome = notes || /footer|header|nav/i.test(s.n.name) || words.some(t => /unsubscribe/i.test(t.n.characters ?? ''));
    if (chrome) continue;
    // An LP's rows after its hero are the store's own (filters, grids, terms): not the brief's to fill.
    if (family.startsWith('lp-') && s.kind !== 'hero') continue;
    const pics = s.pics.filter(p => p.area >= 0.02 * area);
    // Same-size stacked pictures are one slot's GIF frames.
    const stacks: typeof pics[] = [];
    for (const p of [...pics].sort((x, y) => y.area - x.area)) {
      const g = stacks.find(g => covers(g[0].box, p.box) && Math.abs(g[0].area - p.area) / g[0].area < 0.2);
      if (g) g.push(p); else stacks.push([p]);
    }
    const grid = s.kind === 'keep' && !words.length && stacks.length >= 3;
    const row: PicFact['row'] = s.kind === 'keep' ? (grid ? 'grid' : 'other') : s.kind;
    if (s.kind === 'product') product++;
    if (s.kind === 'product') products++;
    if (grid) grids = Math.max(grids, stacks.length);
    const slots = s.kind === 'keep' && !grid && !stacks.length ? [] : slotsOf(s.n, s.box, pics);
    for (const sl of slots) {
      const sb = sl.box, big = sb.w * sb.h >= 0.25 * area || sb.w >= 0.8 * s.box.w;
      const wants: Wants = Math.min(sb.w, sb.h) < 150 ? 'thumb'
        : sl.card ? (s.kind === 'hero' || s.kind === 'closer' ? 'photo' : 'card')
        : s.kind === 'hero' || s.kind === 'closer' ? 'photo'
        : s.kind === 'product' || grid ? (sl.cut !== sl.surface || !big ? 'cutout' : 'photo')
        : big ? 'photo' : 'cutout';
      const frames = stacks.find(g => covers(g[0].box, sb))?.length ?? 1;
      pictures.push({ row, ...(s.kind === 'product' ? { product } : {}), wants, shape: shapeOf(sb), w: Math.round(sb.w), h: Math.round(sb.h), gif: frames > 1 ? frames : 0 });
    }
    // Copy: hero / product / closer rows by their words; a frame of only words (a hero, a secondary block) by all of them.
    if (s.kind !== 'keep' || textOnly) {
      const kind: CopyFact['row'] = s.kind === 'keep' ? 'text' : s.kind;
      const base = { row: kind, ...(s.kind === 'product' ? { product } : {}) };
      words.forEach((t, i) => { const chars = (t.n.characters ?? '').replace(/\s+/g, ' ').trim().length;
        if (chars) copy.push({ ...base, role: i === 0 ? 'headline' : i === 1 ? 'line' : 'body', chars, room: Math.round(roomOf(chars)) }); });
      s.texts.filter(t => t.button).forEach(t => { const chars = (t.n.characters ?? '').trim().length; if (chars) copy.push({ ...base, role: 'cta', chars, room: Math.round(roomOf(chars)) }); });
    }
  }
  // A frame with no product rows but a grid of bare pictures (a SKU grid) takes one product a picture.
  if (!products) products = grids;
  else for (const p of pictures) if (p.row === 'grid') p.wants = 'thumb';
  const need = (w: Wants) => pictures.filter(p => p.wants === w).length;
  return {
    slug: data.slug, nodeId: (data as Captured & { nodeId?: string }).nodeId ?? '', w: Math.round(b.w), h: Math.round(b.h), family,
    products, grids, pictures, photos: need('photo'), cutouts: need('cutout'), cards: need('card'),
    gifs: new Set(pictures.filter(p => p.gif).map(p => `${p.row}${p.product ?? ''}${p.w}x${p.h}`)).size,
    copy,
    logos: logosIn(doc),
  };
}

/** The frame's words, top to bottom, each once (what a concept reader is shown). */
export function wordsIn(data: Captured): string {
  const out: string[] = [], seen = new Set<string>();
  (function walk(n: FNode) {
    if (n.visible === false) return;
    if (n.type === 'TEXT') { const t = (n.characters ?? '').replace(/\s+/g, ' ').trim(); if (t && !seen.has(t)) { seen.add(t); out.push(t); } }
    (n.children ?? []).forEach(walk);
  })(data.document);
  return out.join(' | ');
}
