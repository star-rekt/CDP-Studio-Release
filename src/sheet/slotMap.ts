/** What each editable slot of a lab-made CDP design IS, read from the board's own Figma structure -- the
 *  map a brief is filled by (cdpFill), so copy goes in by role and pictures by what a slot wants, never by
 *  font-size rank or a slot-name hash. Rules only, nothing per template:
 *   - the design's slots are its frame's `<NAME>_FIGMA` map (slot id -> board node);
 *   - the node's row (sectionsOf: hero / product / closer / keep) and, in it, its place: a button is a cta;
 *     the other words by type size (hero: headline, line, body; product: name, line, body; closer: title,
 *     line); a keep row's words are chrome (nav, notes, footer) and never filled;
 *   - a picture slot: what lies under/over it in its row (slotsOf) -- a cut-out on a panel wants a product
 *     shot, a picture carrying the row's words is a card, else a photo; same-size stacked pictures are one
 *     slot's GIF frames;
 *   - words naming another brand, a price or a legal line are marked, so they are never left or rewritten. */
import type { Captured, FNode } from '../render/figma-model/FigmaModel';
import { sectionsOf } from '../render/figma-model/assemble';

type Section = ReturnType<typeof sectionsOf>[number];
type Box = { x: number; y: number; w: number; h: number };

/** Pictures: photo (a photo fills it), panel (a cut-out lies on it; a photo fills it when the row takes photos),
 *  cutout (a product shot cut out on a panel), card (a picture under the row's words), decor (drawn on a panel:
 *  a fold, an inset -- goes when a photo fills the panel), shape (a button ground, a shadow: never a picture). */
export type SlotRole = 'headline' | 'line' | 'body' | 'name' | 'title' | 'cta' | 'chrome'
  | 'photo' | 'panel' | 'cutout' | 'card' | 'decor' | 'shape' | 'logo';
export type MappedSlot = {
  id: string; node: string; kind: 'text' | 'picture';
  /** The row it's in: hero, product (with its index), closer, or keep (store chrome, notes, footer). */
  section: 'hero' | 'product' | 'closer' | 'keep'; product?: number;
  role: SlotRole;
  /** The board's own words, and the room they were set in. */
  words?: string; chars?: number; lines?: number; w: number; h: number;
  shape?: 'landscape' | 'portrait' | 'square'; frames?: number;
  marks: ('other-brand' | 'price' | 'legal')[];
};

const BRANDS = /\b(poc|rossignol|patagonia|picture organic|cardiff|vallon|l\.?l\.? ?bean|the north face|arc'?teryx|smith|oakley|salomon|black diamond)\b/i;
const shapeOf = (w: number, h: number) => w / h > 1.2 ? 'landscape' : w / h < 0.85 ? 'portrait' : 'square';

/** The design's slots, each with what it is. `figma` is the frame's `<NAME>_FIGMA` map; `brand` the board's own
 *  brand (its name in its own copy is the brand to replace, like any other brand's). */
export function slotMap(data: Captured, figma: Record<string, string>): MappedSlot[] {
  const byId = new Map<string, FNode>();
  (function walk(n: FNode) { byId.set(n.id, n); (n.children ?? []).forEach(walk); })(data.document);
  const sections = sectionsOf(data.document);
  let productIx = -1;
  const rows = sections.map(s => ({ s, product: s.kind === 'product' ? ++productIx : undefined }));
  const inRow = (id: string) => rows.find(({ s }) => { let hit = false; (function w(n: FNode) { if (n.id === id) hit = true; else (n.children ?? []).forEach(w); })(s.n); return hit; });

  const rolesOf = new Map<Section, Map<string, { role: SlotRole; frames?: number }>>();
  const out: MappedSlot[] = [];
  for (const [id, node] of Object.entries(figma)) {
    const n = byId.get(node); if (!n?.absoluteBoundingBox) continue;
    const r = inRow(node); if (!r) continue;
    const { s, product } = r, b = n.absoluteBoundingBox, w = Math.round(b.width), h = Math.round(b.height);
    const base = { id, node, section: s.kind, ...(product !== undefined ? { product } : {}), w, h };
    if (n.type === 'TEXT') {
      const words = (n.characters ?? '').replace(/[\u2028\n]+/g, ' ').trim();
      const marks: MappedSlot['marks'] = [];
      if (BRANDS.test(words)) marks.push('other-brand');
      if (/\$\s?\d/.test(words)) marks.push('price');
      if (/unsubscribe|©|all rights|terms|privacy|\d{3,} .*(street|st\.|ave|suite)/i.test(words)) marks.push('legal');
      const t = s.texts.find(t => t.n.id === node);
      const lh = n.style?.lineHeightPx || (n.style?.fontSize ?? 16) * 1.2;
      let role: SlotRole = 'chrome';
      if (s.kind !== 'keep' && t) {
        if (t.button) role = 'cta';
        else {
          const rank = s.texts.filter(x => !x.button).sort((a, c) => c.size - a.size).findIndex(x => x.n.id === node);
          const order = s.kind === 'hero' ? ['headline', 'line', 'body'] : s.kind === 'product' ? ['name', 'line', 'body'] : ['title', 'line', 'body'];
          role = (order[Math.min(rank, order.length - 1)] ?? 'body') as SlotRole;
        }
      }
      out.push({ ...base, kind: 'text', role, words, chars: words.length, lines: Math.max(1, Math.round(h / lh)), marks });
    } else {
      const pr = (rolesOf.get(s) ?? rolesOf.set(s, pictureRoles(s)).get(s)!).get(node);
      const role: SlotRole = /\/brand\/\d+$|\/wordmark$/.test(id) || /logo|wordmark/i.test(n.name) ? 'logo'
        : s.kind === 'keep' ? 'chrome' : pr?.role ?? 'shape';
      const frames = pr?.frames ?? 1;
      out.push({ ...base, kind: 'picture', role, shape: shapeOf(w, h), ...(frames > 1 ? { frames } : {}), marks: BRANDS.test(n.name) ? ['other-brand'] : [] });
    }
  }
  return out;
}

/** A row's pictures and what's drawn with them, as the designer built each picture unit:
 *  - same-size pictures stacked in one place are one slot's frames (a GIF);
 *  - a slot's panel is the largest filled layer it lies on (bigger than it, under 60% of the row, no words on
 *    it) -- the picture on it is a cut-out, and whatever else is drawn on the panel (a fold, an inset, a
 *    shadow) is decor;
 *  - a picture with the row's words on it and no panel is a card;
 *  - anything inside a button, and any other layer without a picture, is a shape. */
function pictureRoles(s: Section) {
  const out = new Map<string, { role: SlotRole; frames?: number }>();
  const boxOf = (n: FNode): Box => { const b = n.absoluteBoundingBox!; return { x: b.x, y: b.y, w: b.width, h: b.height }; };
  const area = (b: Box) => b.w * b.h;
  const within = (o: Box, b: Box, by: number) => Math.max(0, Math.min(o.x + o.w, b.x + b.w) - Math.max(o.x, b.x))
    * Math.max(0, Math.min(o.y + o.h, b.y + b.h) - Math.max(o.y, b.y)) >= by * area(b);
  const BUTTON = /(^|[\s_\-/])(buttons?|cta)([\s_\-/]|$)/i;
  const all: FNode[] = [], up = new Map<FNode, FNode>();
  (function walk(n: FNode) { for (const c of n.children ?? []) { if (c.visible === false || !c.absoluteBoundingBox) continue; up.set(c, n); all.push(c); walk(c); } })(s.n);
  const inButton = (n: FNode) => { for (let a: FNode | undefined = n; a; a = up.get(a)) if (BUTTON.test(a.name)) return true; return false; };
  const hasText = (n: FNode): boolean => n.type === 'TEXT' || (n.children ?? []).some(hasText);
  const words = all.filter(n => n.type === 'TEXT').map(boxOf);
  const carriesWords = (b: Box) => words.some(w => within(b, w, 0.5));
  const filled = (n: FNode) => (n.fills ?? []).some(f => f.visible !== false);
  const rowArea = area(s.box);

  const pics = s.pics.filter(p => !inButton(p.n)), groups: (typeof pics)[] = [];
  for (const p of [...pics].sort((a, b) => b.area - a.area)) {
    const g = groups.find(g => Math.abs(g[0].box.x - p.box.x) < 2 && Math.abs(g[0].box.y - p.box.y) < 2 && Math.abs(g[0].box.w - p.box.w) < 2 && Math.abs(g[0].box.h - p.box.h) < 2);
    if (g) g.push(p); else groups.push([p]);
  }
  const panels: FNode[] = [];
  for (const g of groups) {
    const L = g[0], frames = g.length > 1 ? g.length : undefined;
    if (L.area < 0.02 * rowArea) { g.forEach(p => out.set(p.n.id, { role: 'decor' })); continue; }   // a swatch
    const panel = all.filter(n => !g.some(p => p.n === n) && filled(n) && !hasText(n) && !inButton(n)
      && area(boxOf(n)) > L.area * 1.05 && area(boxOf(n)) < 0.6 * rowArea && within(boxOf(n), L.box, 0.95) && !carriesWords(boxOf(n)))
      .sort((a, b) => area(boxOf(b)) - area(boxOf(a)))[0];
    if (panel) { out.set(panel.id, { role: 'panel' }); panels.push(panel); g.forEach(p => out.set(p.n.id, { role: 'cutout', frames })); }
    else g.forEach(p => out.set(p.n.id, { role: carriesWords(L.box) ? 'card' : 'photo', frames }));
  }
  for (const n of all) {
    if (out.has(n.id) || hasText(n)) continue;
    const onPanel = panels.some(p => { if (p === n) return false; for (let a = up.get(p); a; a = up.get(a)) if (a === n) return false; return within(boxOf(p), boxOf(n), 0.9); });
    out.set(n.id, { role: onPanel && !inButton(n) ? 'decor' : 'shape' });
  }
  return out;
}
