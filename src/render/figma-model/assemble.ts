/** A brief assembled into a captured Figma frame (FigmaModel.tsx), read from the frame's own
 *  structure -- no labels written by hand, nothing specific to one template:
 *   - its sections are the frame's top-level rows: the notes, nav and footer kept; the first row with a
 *     big picture is the hero; a later row with a product name (a large heading), copy and a picture is a
 *     product; a row of words (or words on a banner photo) after the products is the closer;
 *   - a text's role is its place in its row by type size; a button is a layer named as one, or words
 *     starting "shop";
 *   - a picture is a layer's topmost image fill; same-size pictures stacked in one place (a GIF's frames)
 *     are one; pictures under 2% of the row are swatches.
 *  Words go in by role (verbatim, cut to whole sentences when far longer than the box was sized for);
 *  the hero and a banner take lifestyle photos; a product row its product's pictures (its lifestyle photo
 *  first, then its shots; whole when a packshot); what the brief has nothing for -- another brand's
 *  products, swatches, spare product rows -- is hidden, and its auto layout closes up. */
import type { Captured, FNode, Overrides } from './FigmaModel';
import type { Content } from '../../model/briefContent';
import type { FileRead } from '../../sheet/types';

type Box = { x: number; y: number; w: number; h: number };
type Text = { n: FNode; size: number; box: Box; button: boolean };
type Pic = { n: FNode; box: Box; area: number };
type Kind = 'keep' | 'hero' | 'product' | 'closer';
type Section = { n: FNode; box: Box; texts: Text[]; pics: Pic[]; kind: Kind; single?: boolean };
export type File = { id: string; src: string; name: string; read: FileRead; catalogue?: boolean };

const boxOf = (n: FNode): Box => { const b = n.absoluteBoundingBox!; return { x: b.x, y: b.y, w: b.width, h: b.height }; };
const shown = (n: FNode) => n.visible !== false;
const hasImage = (n: FNode) => (n.fills ?? []).some(f => f.type === 'IMAGE' && f.visible !== false);

/** Alternates stacked in one place: sibling frames of one box and one kind, each with words in it (a hero drawn in
 *  four versions). Only the top one is the design; the others go. */
export function stackedOf(doc: FNode): FNode[] {
  const out: FNode[] = [];
  const near = (a: Box, b: Box) => Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 3 && Math.abs(a.w - b.w) < 3 && Math.abs(a.h - b.h) < 3;
  (function walk(n: FNode) {
    const kids = (n.children ?? []).filter(k => shown(k) && k.absoluteBoundingBox && /^(FRAME|GROUP|INSTANCE|COMPONENT)$/.test(k.type) && hasWords(k));
    kids.forEach((k, i) => { if (kids.slice(i + 1).some(o => o.type === k.type && near(boxOf(o), boxOf(k)))) out.push(k); });
    (n.children ?? []).forEach(k => { if (shown(k)) walk(k); });
  })(doc);
  return out;
}
let dupes = new Set<FNode>();
function collect(n: FNode, texts: Text[], pics: Pic[], inButton = false) {
  if (!shown(n) || dupes.has(n)) return;
  // A button by its layer's name, as a word ("Email Buttons", "CTA UP") -- not "Rectangle", which spells cta.
  // A button holds one label: a group named "Logo + Text + CTA" is not one.
  const labels = (k: FNode): number => shown(k) ? (k.type === 'TEXT' ? 1 : (k.children ?? []).reduce((a, c) => a + labels(c), 0)) : 0;
  const button = inButton || (/(^|[\s_\-/])(buttons?|cta)([\s_\-/]|$)/i.test(n.name) && labels(n) <= 1);
  if (n.type === 'TEXT') texts.push({ n, size: n.style?.fontSize ?? 0, box: boxOf(n), button: button || /^shop\b/i.test((n.characters ?? '').trim()) });
  else if (hasImage(n) && !button) { const b = boxOf(n); pics.push({ n, box: b, area: b.w * b.h }); }
  (n.children ?? []).forEach(c => collect(c, texts, pics, button));
}

/** The frame's rows, and what each is. */
export function sectionsOf(doc: FNode): Section[] {
  dupes = new Set(stackedOf(doc));
  const rows = (doc.children ?? []).filter(c => shown(c) && c.absoluteBoundingBox);
  let hero = false;
  const out = rows.map(n => {
    const texts: Text[] = [], pics: Pic[] = [];
    collect(n, texts, pics);
    const box = boxOf(n), area = box.w * box.h;
    const words = texts.filter(t => !t.button).sort((a, b) => b.size - a.size);
    const notes = words.some(t => /^(SL|PH|Sender Name)\s*:/i.test((t.n.characters ?? '').trim()));
    const footer = /footer/i.test(n.name) || words.some(t => /unsubscribe/i.test(t.n.characters ?? ''));
    const nav = /header|nav/i.test(n.name) && words.every(t => t.size <= 32);
    const biggest = Math.max(0, ...pics.map(p => p.area));
    let kind: Kind = 'keep';
    if (notes || footer || nav) kind = 'keep';
    else if (!hero && biggest >= 0.4 * area && words.length) { kind = 'hero'; hero = true; }
    else if (hero && biggest >= 0.08 * area && words.length >= 2 && words[0].size >= 1.2 * (words[1]?.size ?? 0)
      && words.slice(1).some(t => (t.n.characters ?? '').trim().length >= 25)) kind = 'product';   // a name heading AND a line of copy: display type ("Up To 40% Off") is a promo, not a product
    else if (hero && (words.length || texts.length)) kind = 'closer';
    return { n, box, texts, pics, kind };
  });
  // Only a row after the last product closes; one before it is a promo or a product's, kept as it is.
  const lastProduct = out.map(s => s.kind).lastIndexOf('product');
  const email = rows.some(r => { const t: Text[] = []; collect(r, t, []); return t.some(x => /^(SL|PH|Sender Name)\s*:/i.test((x.n.characters ?? '').trim())); });
  // A closer is a short row of words after the products (or after the hero of an email with none): a page's
  // grid, filters and cards are not one.
  const fin = out.map((s, i) => {
    if (s.kind !== 'closer') return s;
    const words = s.texts.filter(t => !t.button).length, pics = s.pics.filter(p => p.area >= 0.02 * s.box.w * s.box.h).length;
    const promo = s.texts.some(t => /\d+\s*%|\$\s*\d/.test(t.n.characters ?? ''));   // "Up To 40% Off": the template's own promotion
    return i < lastProduct || (lastProduct < 0 && !email) || words > 8 || pics > 3 || promo ? { ...s, kind: 'keep' as Kind } : s;
  });
  // One closer: the last of them; an earlier one is a section the brief has nothing for, kept as drawn.
  const lastCloser = fin.map(s => s.kind).lastIndexOf('closer');
  fin.forEach((s, i) => { if (s.kind === 'closer' && i < lastCloser) s.kind = 'keep'; });
  // A single frame (a card, a hero banner): no rows to read -- the whole frame is one section.
  const b = boxOf(doc);
  if (fin.every(s => s.kind === 'keep') && !email && b.h < 1500) {
    const texts: Text[] = [], pics: Pic[] = [];
    collect(doc, texts, pics);
    if (texts.length) return [{ n: doc, box: b, texts, pics, kind: 'hero' as Kind, single: true }];
  }
  return fin;
}

const flat = (s = '') => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const wordsOf = (s = '') => new Set(flat(s).split(' ').filter(w => w.length > 1).map(w => w.length > 3 ? w.replace(/s$/, '') : w));
const overlap = (a: string, b: string) => { const x = wordsOf(a), y = wordsOf(b); let k = 0; for (const w of x) if (y.has(w)) k++; return k / Math.max(1, x.size); };
const shapeOf = (b: Box) => b.w / b.h > 1.2 ? 'landscape' : b.w / b.h < 0.85 ? 'portrait' : 'square';
const covers = (a: Box, b: Box) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 && (w * h) / Math.min(a.w * a.h, b.w * b.h) >= 0.8; };
const GENERIC_BUTTON = /^(shop( now| all)?|learn more|discover|explore|see more)\.?$/i;

/** A row's picture slots, as the designer built them: a slot is a panel -- the largest filled layer a picture
 *  lies on, under 60% of the row and with no words on it -- with everything drawn on it (a cut-out, a fold, an inset frame). A picture on
 *  no panel is its own slot; pictures inside a slot already taken (its cut-out, a GIF's frames) are part of it. */
export type Slot = { surface: FNode; box: Box; on: FNode[]; cut: FNode; card: boolean };
export function slotsOf(row: FNode, rowBox: Box, pics: Pic[]): Slot[] {
  const all: FNode[] = [], up = new Map<FNode, FNode>();
  (function walk(n: FNode) { for (const c of n.children ?? []) { if (!shown(c) || !c.absoluteBoundingBox) continue; up.set(c, n); all.push(c); walk(c); } })(row);
  const area = (b: Box) => b.w * b.h;
  const within = (outer: Box, b: Box, by: number) => Math.max(0, Math.min(outer.x + outer.w, b.x + b.w) - Math.max(outer.x, b.x))
    * Math.max(0, Math.min(outer.y + outer.h, b.y + b.h) - Math.max(outer.y, b.y)) >= by * area(b);
  const hasText = (n: FNode): boolean => n.type === 'TEXT' || (n.children ?? []).some(hasText);
  const filled = (n: FNode) => (n.fills ?? []).some(f => f.visible !== false);
  // A layer with words on it is a card (a section's ground), not a picture's panel.
  const words = all.filter(n => n.type === 'TEXT').map(boxOf);
  const card = (b: Box) => words.some(w => within(b, w, 0.5));
  const slots: Slot[] = [];
  for (const p of [...pics].sort((a, b) => b.area - a.area)) {
    if (slots.some(sl => within(sl.box, p.box, 0.9))) continue;
    const panel = all.filter(n => filled(n) && !hasText(n) && area(boxOf(n)) > p.area * 1.05 && area(boxOf(n)) < 0.6 * area(rowBox) && within(boxOf(n), p.box, 0.95) && !card(boxOf(n)))
      .sort((a, b) => area(boxOf(b)) - area(boxOf(a)))[0];
    const surface = panel ?? p.n, box = boxOf(surface), above = new Set<FNode>();
    for (let a = up.get(surface); a; a = up.get(a)) above.add(a);
    const on = all.filter(n => n !== surface && !above.has(n) && !hasText(n) && within(box, boxOf(n), 0.9));
    slots.push({ surface, box, on, cut: panel ? p.n : surface, card: card(box) });
  }
  return slots;
}

const findNode = (n: FNode, id: string): FNode | undefined => n.id === id ? n : (n.children ?? []).map(c => findNode(c, id)).find(Boolean);
/** The ink of a mark: any solid fill, at any depth, that is dark (the logo wanted is the dark one). */
const darkInk = (n: FNode): boolean => (n.fills ?? []).some(f => f.type === 'SOLID' && f.visible !== false && f.color && f.color.r + f.color.g + f.color.b < 0.6) || (n.children ?? []).some(darkInk);
const hasWords = (n: FNode): boolean => shown(n) && (n.type === 'TEXT' || (n.children ?? []).some(hasWords));
const ownLogo = (n: FNode): boolean => /backcountry|\bbc[_ ]?logos?\b/i.test(n.name) || (n.children ?? []).some(ownLogo);
/** A brand mark drawn on a section: a group of nothing but vectors, a few percent of the section. */
function marksOf(sec: Section): FNode[] {
  const out: FNode[] = [], area = sec.box.w * sec.box.h, photos = sec.pics.filter(p => p.area >= 0.1 * area).map(p => p.box);
  const onlyVectors = (n: FNode): boolean => n.type === 'VECTOR' || n.type === 'BOOLEAN_OPERATION' || (n.type !== 'TEXT' && !hasImage(n) && (n.children ?? []).length > 0 && n.children!.every(onlyVectors));
  (function walk(n: FNode) {
    if (!shown(n) || !n.absoluteBoundingBox) return;
    const b = boxOf(n), a = b.w * b.h;
    if (/^(GROUP|FRAME|INSTANCE|COMPONENT)$/.test(n.type) && onlyVectors(n) && a >= 0.01 * area && a <= 0.3 * area && b.w / b.h > 0.3 && b.w / b.h < 3 && !ownLogo(n) && !hasWords(n)
      && photos.some(q => b.x >= q.x - 2 && b.y >= q.y - 2 && b.x + b.w <= q.x + q.w + 2 && b.y + b.h <= q.y + q.h + 2)) { out.push(n); return; }   // a mark on a photo

    (n.children ?? []).forEach(walk);
  })(sec.n);
  return out;
}

/** The frame's logo layers: a component or vector named as a logo, or as the brand whose board it is. */
function logosOf(doc: FNode, brands: RegExp) {
  const out: FNode[] = [];
  (function walk(n: FNode, top: boolean) {
    if (!shown(n)) return;
    if (!top && /^(INSTANCE|COMPONENT|VECTOR|GROUP|FRAME|BOOLEAN_OPERATION)$/.test(n.type) && (/\blogo\b/i.test(n.name) || brands.test(n.name))
      && !/backcountry|bc[_ ]|summit/i.test(n.name) && !ownLogo(n) && !hasWords(n)) { out.push(n); return; }   // a logo carries no words: "Logo + Text + CTA" is a layout

    (n.children ?? []).forEach(c => walk(c, false));
  })(doc, true);
  return out;
}

export function assembleModel(data: Captured, c: Content, files: File[]) {
  const over: Overrides = { text: {}, image: {}, hidden: {}, logo: {} }, needs: string[] = [];
  // Logos: the brief's logo file (white or black for its ground), else the brand's name as a wordmark.
  const logoFiles = files.filter(f => f.read.kind === 'logo');
  const BRANDS = /^(poc|rossignol|patagonia|picture( organic)?|cardiff|vallon|the north face|tnf|columbia|arva|hyperice|smith|oakley)\b/i;
  // The brief brand's own logo on its own board stays as drawn.
  for (const n of logosOf(data.document, BRANDS).filter(n => !c.brand || !flat(n.name).includes(flat(c.brand)))) {
    const dark = darkInk(n);
    const f = [...logoFiles].sort((a, b) => +((b.read.tone === 'black') === dark) - +((a.read.tone === 'black') === dark))[0];
    over.logo![n.id] = f ? { src: f.src } : { wordmark: c.brand, dark };
    if (!f) needs.push(`${n.name}: no logo file in the brief -- the brand's name set as a wordmark`);
  }
  const sections = sectionsOf(data.document);
  stackedOf(data.document).forEach(n => { over.hidden![n.id] = true; });
  const lifestyle = files.filter(f => f.read.kind === 'lifestyle'), used = new Set<string>();
  const pickLife = (b: Box) => {
    const rank = (f: File) => (f.read.orientation === shapeOf(b) ? 0.2 : 0) - (used.has(f.id) ? 1 : 0);
    const f = [...lifestyle].sort((x, y) => rank(y) - rank(x))[0];
    if (f) used.add(f.id); return f;
  };
  const scoreFor = (i: number) => (f: File) => {
    const p = c.products[i]; if (!p) return 0;
    const style = (p.sku ?? '').toUpperCase().split('-')[0];
    if (style.length >= 6 && `${f.name} ${f.read.product ?? ''}`.toUpperCase().includes(style)) return 3;
    return overlap(p.name, f.read.product ?? '') + overlap(p.name, f.name) * 0.5 + overlap(p.name, f.read.about ?? '') * 0.5;
  };
  /** Product i's pictures, best first: the brand's own before the store's, its lifestyle photos before its shots. */
  const picturesFor = (i: number) => {
    const score = scoreFor(i);
    const rank = (f: File) => Math.min(score(f), 1) + (f.catalogue ? 0 : 0.3) + (f.read.kind === 'lifestyle' ? 0.2 : 0);
    return files.filter(f => (f.read.kind === 'product' || f.read.kind === 'lifestyle') && score(f) > 0.3).sort((a, b) => rank(b) - rank(a));
  };
  // A product picture placed on a match under 1 (no SKU hit, the name only partly shared) is recorded, for a review to flag.
  const weak = (i: number, f: File) => { const p = c.products[i], sc = scoreFor(i)(f);
    if (p && sc < 1) needs.push(`weak match: ${p.name} -> ${f.name} (${sc.toFixed(2)})`); };
  /** A brand mark drawn on a section becomes the brief's logo (its file, else its name as a wordmark). */
  const inside = (a: FNode, b: FNode): boolean => a === b || (a.children ?? []).some(k => inside(k, b));
  const remark = (s: Section) => marksOf(s).forEach(n => {
    if (Object.keys(over.logo!).some(id => { const l = findNode(data.document, id); return !!l && (inside(l, n) || inside(n, l)); })) return;   // already a logo (or part of one)
    const dark = darkInk(n), f = [...logoFiles].sort((a, b) => +((b.read.tone === 'black') === dark) - +((a.read.tone === 'black') === dark))[0];
    over.logo![n.id] = f ? { src: f.src } : { wordmark: c.brand, dark };
    if (!f) needs.push(`${n.name}: no logo file in the brief -- the brand's name set as a wordmark`);
  });
  const put = (p: Pic, f: File) => { over.image![p.n.id] = { src: f.src, fit: f.read.kind === 'lifestyle' ? 'cover' : 'contain', upright: true }; used.add(f.id); };
  const hide = (n: FNode) => { over.hidden![n.id] = true; };
  // Words into a text: the brief's, verbatim -- cut back to its opening whole sentences when it runs far longer
  // than the words the designer sized the box for (about 1.4 times).
  // `alts`: shorter words of the brief for the same role, tried when the first would not fit the box.
  const say = (t: Text | undefined, v: string | undefined, ...alts: (string | undefined)[]) => {
    if (!t) return;
    const room = Math.max(24, (t.n.characters ?? '').length * 1.4);
    if (v && v.length > room) v = [v, ...alts].find(x => x && x.length <= room) ?? v;
    if (!v) v = alts.find(Boolean);
    if (!v) return;
    if (v.length > room) {
      const sentences = v.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [v];
      let fit = '';
      for (const x of sentences) { if ((fit + x).trim().length > room && fit) break; fit += x; }
      if (fit.trim() && fit.trim().length < v.length) { needs.push(`"${v.slice(0, 40)}…" cut to its first sentences to fit`); v = fit.trim(); }
    }
    over.text![t.n.id] = v;
  };
  /** A row's pictures as groups: same-size pictures stacked in one place are one (a GIF's frames). */
  const groups = (pics: Pic[]) => {
    const out: Pic[][] = [];
    for (const p of [...pics].sort((a, b) => b.area - a.area)) {
      const g = out.find(g => covers(g[0].box, p.box) && Math.abs(g[0].area - p.area) / g[0].area < 0.2);
      if (g) g.push(p); else out.push([p]);
    }
    return out;
  };
  let product = 0;
  for (const s of sections) {
    if (s.kind === 'keep') continue;
    const words = s.texts.filter(t => !t.button).sort((a, b) => b.size - a.size);
    const area = s.box.w * s.box.h;
    const swatch = (p: Pic) => p.area < 0.02 * area;
    const gs = groups(s.pics.filter(p => !swatch(p)));
    s.pics.filter(swatch).forEach(p => hide(p.n));
    if (s.single) {
      const byY = (a: Text, b: Text) => a.box.y - b.box.y;
      const lead = c.products[0];
      // A one-frame format's boxes are sized for few words: a box holds its width over the type size (about 0.5 em a
      // letter) times the lines its height gives. The brief's words that fit go in; when none does the headline
      // takes the shortest (recorded) and a line is hidden (it is optional).
      const cap = (t: Text) => Math.max(1, Math.floor(t.box.h / (t.size * 1.15))) * Math.max(1, Math.floor(t.box.w / (t.size * 0.5)));
      const first = (x?: string) => x && (x.match(/^[^.!?]+[.!?]?/)?.[0] ?? x).trim();
      const fill = (t: Text | undefined, cands: (string | undefined)[], optional: boolean) => {
        if (!t) return;
        const list = cands.filter((x): x is string => !!x).flatMap(x => [x, first(x)!]);
        const fit = list.find(x => x.length <= Math.max(cap(t), (t.n.characters ?? '').length));
        if (fit) { over.text![t.n.id] = fit; return; }
        if (optional) { hide(t.n); needs.push(`No fit: "${(t.n.characters ?? '').slice(0, 30)}" has room for ~${cap(t)} letters, the brief's line is longer -- hidden`); return; }
        const short = [...list].sort((x, y) => x.length - y.length)[0];
        if (short) { over.text![t.n.id] = short; needs.push(`No fit: the headline box holds ~${cap(t)} letters, "${short}" set in it anyway`); }
      };
      fill(words[0], [c.headline, lead?.name, c.brand], false);
      fill([...words.slice(1)].sort(byY)[0], [c.subheadline, c.intro, lead?.line], true);
      s.texts.filter(t => t.button && !GENERIC_BUTTON.test((t.n.characters ?? '').trim())).forEach(t => { over.text![t.n.id] = c.closer?.cta ?? lead?.cta ?? 'Shop Now'; });
      // The picture that is most of the frame is its photo: a lifestyle photo, best matched to the lead product
      // (a packshot only when there is no lifestyle photo -- recorded). Any other picture is a product's.
      const [bg, ...rest] = gs;
      if (bg && bg[0].area >= 0.15 * area) {
        const sc = scoreFor(0), life = [...lifestyle].sort((a, b) => (sc(b) - sc(a)) || ((b.read.orientation === shapeOf(bg[0].box) ? 1 : 0) - (a.read.orientation === shapeOf(bg[0].box) ? 1 : 0)) || (+used.has(a.id) - +used.has(b.id)))[0];
        if (life) { put(bg[0], life); weak(0, life); }
        else { const shot = picturesFor(0)[0]; if (shot) { put(bg[0], { ...shot, read: { ...shot.read, kind: 'lifestyle' } }); weak(0, shot); needs.push(`Forced: ${shot.name} is a product shot, no lifestyle photo in the brief`); }
          else { needs.push('Missing: a lifestyle photo for the frame\'s picture'); } }
        bg.slice(1).forEach(p => hide(p.n));
      } else if (bg) rest.unshift(bg);
      rest.forEach(g => { const f = picturesFor(0).find(f => f.read.kind === 'product' && !used.has(f.id));
        if (f) { put(g[0], f); weak(0, f); } else { hide(g[0].n); needs.push('Missing: a product picture for a slot of the frame'); } g.slice(1).forEach(p => hide(p.n)); });
      remark(s);
    } else if (s.kind === 'hero') {
      say(words[0], c.headline);
      // The hero's line is the brief's subheadline (its intro, an email's own paragraph, belongs under the hero).
      say([...words.slice(1)].sort((a, b) => a.box.y - b.box.y)[0], c.subheadline ?? c.intro);
      const [bg, ...rest] = gs;
      if (bg) { const f = pickLife(bg[0].box); if (f) put(bg[0], f); bg.slice(1).forEach(p => hide(p.n)); }
      // Pictures on the hero (a product, a GIF's frames): the lead product's shot in the first, the rest hidden.
      rest.forEach((g, k) => { const f = k === 0 ? picturesFor(0).find(f => f.read.kind === 'product') : undefined;
        if (f) { put(g[0], f); weak(0, f); } else hide(g[0].n); g.slice(1).forEach(p => hide(p.n)); });
      remark(s);
    } else if (s.kind === 'product') {
      const p = c.products[product];
      if (!p) { hide(s.n); product++; continue; }   // the brief has fewer products: the row goes
      say(words[0], p.name);
      say(words[1], [p.line, p.body].filter(Boolean).join(' ') || undefined);
      s.texts.filter(t => t.button && !GENERIC_BUTTON.test((t.n.characters ?? '').trim())).forEach(t => { over.text![t.n.id] = p.cta ?? 'Shop Now'; });
      // Its pictures, one treatment for the whole row (never mixed). On a card, as drawn (above). Otherwise with photos, every picture fills its whole
      // slot and what was drawn on the slot (a cut-out, a fold, an inset) goes -- no borders anywhere; with only
      // product shots, each is cut out and laid on its slot as the designer drew it. A slot left over is hidden
      // (never another brand's product).
      const mine = picturesFor(product).filter(f => !used.has(f.id));
      const slots = slotsOf(s.n, s.box, s.pics.filter(p => !swatch(p)));
      // A slot with the row's words on it is a card: the product goes in the room the words leave, as drawn.
      const cards = slots.every(sl => sl.card);
      const photos = !cards && mine.some(f => f.read.kind === 'lifestyle');
      const shotsFirst = (a: File, b: File) => +(a.read.kind === 'lifestyle') - +(b.read.kind === 'lifestyle');
      const order = cards ? [...mine].sort(shotsFirst) : [...mine].sort((a, b) => -shotsFirst(a, b));
      slots.forEach(sl => {
        const f = order.shift();
        if (!f) { hide(sl.surface); sl.on.forEach(hide); return; }
        used.add(f.id); weak(product, f);
        if (cards) put({ n: sl.surface, box: sl.box, area: sl.box.w * sl.box.h }, f);
        else if (photos) {
          over.image![sl.surface.id] = { src: f.src, fit: f.read.kind === 'lifestyle' ? 'cover' : 'contain', upright: true };
          sl.on.forEach(hide);
        } else {
          over.image![sl.cut.id] = { src: f.src, fit: 'contain', cut: true, upright: true };
          sl.on.filter(n => n !== sl.cut && s.pics.some(p => p.n === n)).forEach(hide);
        }
      });
      if (!picturesFor(product).length) needs.push(`${p.name}: no picture among the brief's files`);
      product++;
    } else if (s.kind === 'closer') {
      const titleIsButton = /^shop\b/i.test(c.closer?.title ?? '');
      say(words[0], titleIsButton ? c.closer?.line : c.closer?.title, c.closer?.line, c.closer?.cta, c.headline);
      say(words[1], titleIsButton ? c.closer?.body : c.closer?.line ?? c.closer?.body);
      // Its button: the brief's, else "Shop All <brand>" where it named the template's brand.
      s.texts.filter(t => t.button && !GENERIC_BUTTON.test((t.n.characters ?? '').trim()))
        .forEach(t => { over.text![t.n.id] = c.closer?.cta ?? (titleIsButton ? c.closer?.title : undefined) ?? `Shop All ${c.brand}`; });
      // A banner photo behind it: a lifestyle photo of the brand's.
      gs.forEach(g => { const f = pickLife(g[0].box); if (f) put(g[0], f); else hide(g[0].n); g.slice(1).forEach(q => hide(q.n)); });
    }
  }
  // Words naming another brand, left in the template (a page title "Cardiff", "Shop Patagonia", a paragraph about
  // the template's product): a short one takes the brief's brand in its place; a long one is the template's own copy,
  // taken from the brief's intro (whole sentences) -- or flagged. Never left silently.
  const others = /\b(poc|rossignol|patagonia|picture organic|cardiff|vallon|the north face|tnf|columbia|arva|hyperice|oakley)\b/gi;
  (function walk(n: FNode, hidden: boolean) {
    if (!shown(n) || over.hidden![n.id]) return;
    if (n.type === 'TEXT' && !over.text![n.id] && !hidden && !/^(SL|PH|Sender Name)\s*:/i.test((n.characters ?? '').trim())) {
      const v = n.characters ?? '', named = [...v.matchAll(others)].filter(m => c.brand && flat(m[0]) !== flat(c.brand));
      if (named.length && c.brand) {
        if (v.length <= 60) over.text![n.id] = v.replace(others, m => flat(m) === flat(c.brand!) ? m : c.brand!);
        else { const t: Text = { n, size: n.style?.fontSize ?? 0, box: boxOf(n), button: false }, k = over.text![n.id];
          say(t, c.about ?? c.intro ?? c.subheadline); if (over.text![n.id] === k) needs.push(`Template copy left: "${v.slice(0, 50)}…" names ${named[0][0]} and the brief has no words for it`); }
      }
    }
    (n.children ?? []).forEach(k => walk(k, hidden));
  })(data.document, false);
  sections.forEach(s => { if (s.kind === 'keep' && !s.single && !/footer/i.test(s.n.name) && !s.texts.some(t => /unsubscribe/i.test(t.n.characters ?? ''))) { const t = s.texts.find(t => /\d+\s*%|\$\s*\d/.test(t.n.characters ?? '') && (t.n.characters ?? '').length <= 14 && !over.text![t.n.id] && t.size >= 40);
    if (t) needs.push(`Template promo left: "${(t.n.characters ?? '').slice(0, 30)}" in ${s.n.name} -- the brief has no promotion for it`); } });
  if (product < c.products.length && sections.some(s => s.kind === 'product')) needs.push(`${c.products.length - product} product(s) beyond this template's ${product} product rows`);
  return { over, needs, sections: sections.map(s => ({ name: s.n.name, kind: s.kind })) };
}
