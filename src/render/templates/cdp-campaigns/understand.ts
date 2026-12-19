/** What a CDP email section IS, read off its template's own structure (designs.ts: its slots' boxes, words and sizes;
 *  the frame's slot map) -- never off the board's words, which name another campaign's product ("Tapered Directional
 *  Twin", "Section · Up"). Rules only, nothing per template, so a template added later is read the same way:
 *   - its pictures: a backdrop (as wide as the email, most of the section's height) or not; a product shot or a photo
 *     (what each slot wants);
 *   - its words: a headline (its biggest, 60 px or more), a paragraph (room for a sentence or more), an offer (a % or a
 *     price), buttons (button fields, or a button's own words), and callouts -- three or more short labels set round the
 *     section's product picture (beside it, not over its middle), as a product's spec is;
 *   - its colour swatches (the lab's swatch strip).
 *  Its role, then a plain list of what it holds: "Product spec · SKU image, 4 callouts, button". */
import type { EmailPart } from '../../../sheet/types';
import { cdpDesign, cdpSectionOf, cdpGroupOf, isButtonField, cdpSections, cdpVisibleBox, REMOVED_SLOTS, cdpLayerShows } from './sections';

export type SectionRole = 'nav' | 'header' | 'product-row' | 'product-grid' | 'product-spec' | 'sale-banner' | 'banner'
  | 'split-banner' | 'body-copy' | 'button' | 'footer' | 'section';
/** What a role is CALLED in the app: only the user's own types, the ones the Add section menu shows (Nav, Hero, Body copy,
 *  Product row, Product grid, Section, Button, Footer). The finer roles (a spec, a banner, a sale banner) are this file's
 *  reading, for the fill -- the app never names a section for them: any other is a Section, its holds said after. */
export const ROLE_NAMES: Record<SectionRole, string> = {
  nav: 'Nav', header: 'Hero', 'product-row': 'Product row', 'product-grid': 'Product grid', 'product-spec': 'Section',
  'sale-banner': 'Section', banner: 'Section', 'split-banner': 'Section', 'body-copy': 'Body copy', button: 'Button',
  footer: 'Footer', section: 'Section',
};

const FRAMES = import.meta.glob('./frames/*/*.tsx', { eager: true }) as Record<string, Record<string, unknown>>;
type Layer = { x: number; y: number; w: number; h: number; visible: boolean; image?: boolean; parent?: string; fill?: string;
  paints?: { type: string; ref?: string }[]; images?: { ref: string }[]; text?: { family: string; size: number; weight?: number; lineHeight?: number } };
const LAYOUTS = import.meta.glob('./frames/*/layout.json', { eager: true, import: 'default' }) as Record<string, { layers: Record<string, Layer>;
  assets?: Record<string, { src: string }> }>;

/** A design's frame: its slot map (slot -> board layer) and its layers. */
function boardOf(design: string): { figma: Record<string, string>; L: Record<string, Layer>; W: number; assets: Record<string, { src: string }> } | undefined {
  const d = cdpDesign(design), path = d && Object.keys(FRAMES).find(x => d.component in FRAMES[x]);
  if (!d || !path) return undefined;
  const figma = Object.entries(FRAMES[path]).find(([k]) => k.endsWith('_FIGMA'))?.[1] as Record<string, string> | undefined;
  const lay = LAYOUTS[path.replace(/[^/]+\.tsx$/, 'layout.json')];
  return figma && lay ? { figma, L: lay.layers, W: d.size[0], assets: lay.assets ?? {} } : undefined;
}

/** Whether a picture slot's board picture is a cut-out: a product with its background removed (a transparent PNG). */
export function isCutOut(design: string, slot: string): boolean {
  const b = boardOf(design), l = b?.L[b.figma[slot]];
  const ref = l?.images?.[0]?.ref ?? l?.paints?.find(x => x.type === 'IMAGE')?.ref;
  return !!ref && /\.png(\?|$)/i.test(b?.assets[ref]?.src ?? '');
}

/** What a text slot is set as, read off its board layer: its face, size, how many lines its box holds, how many
 *  characters it was given (the slot map's max), and whether it sits on a button -- a painted shape round it, not much
 *  bigger than it (a pill or a tag), or a field the template lab made a button. */
type TextStyle = { field: string; family: string; size: number; lines: number; max: number; box: number[]; button: boolean };
function textStyleOf(design: string, field: string): TextStyle | undefined {
  const d = cdpDesign(design), b = boardOf(design), sl = (d?.slots ?? []).find(x => x.id === field && x.kind === 'text');
  if (!d || !sl) return undefined;
  const l = b?.L[b.figma[field]];
  const size = l?.text?.size ?? sl.size ?? 0, lh = l?.text?.lineHeight || size * 1.2;
  const painted = (x: Layer) => !!x.fill || !!x.paints?.length || !!x.image;
  let onPill = false;
  for (let up = l?.parent, n = 0; b && l && up && b.L[up] && n < 3; up = b.L[up].parent, n++) {
    const c = b.L[up];
    if (painted(c) && c.h <= l.h * 3.5 && c.w <= b.W * 0.75 && c.x <= l.x + 1 && c.x + c.w >= l.x + l.w - 1) { onPill = true; break; }
  }
  return { field, family: l?.text?.family ?? '', size, lines: l ? Math.max(1, Math.round(l.h / lh)) : 1, max: sl.max ?? 0, box: sl.box,
    button: sl.role === 'cta' || isButtonField(field) || /(^|\/)button/i.test(field) || onPill };
}

/** A design's type scale, read off all its sections' copy (not its nav or footer): its body face -- the one its
 *  roomiest text (the most characters) is set in -- and its display face, the one its biggest text is set in when that
 *  isn't the body face (a design in one face: display by size). A headline is display type; a paragraph is body type
 *  with room for a sentence or more. */
function typeScaleOf(design: string): { body: string; display?: string; bodySize: number; standout?: number } {
  const all = cdpSections(design).filter(s => !['nav', 'footer', 'notes', 'strip'].includes(s.kind))
    .flatMap(s => (s.texts ?? []).map(t => textStyleOf(design, t.field))).filter((t): t is TextStyle => !!t && !t.button);
  const roomiest = [...all].sort((a, b) => b.max - a.max)[0], body = roomiest?.family ?? '';
  const big = [...all].sort((a, b) => b.size - a.size)[0];
  // (One face: its biggest text is display when it stands well over the next size down.)
  const next = [...new Set(all.map(t => t.size))].sort((a, b) => b - a)[1] ?? 0;
  return { body, display: big && big.family !== body ? big.family : undefined, bodySize: roomiest?.size ?? 0,
    standout: big && next && big.size >= next * 1.6 ? big.size : undefined };
}

/** What a text slot is by its type alone: a button, display type, a paragraph (body type, two lines or room for a
 *  sentence), a short label (one line, a few words), else a line. */
type TextClass = 'button' | 'display' | 'paragraph' | 'label' | 'line';
function textClassOf(design: string, t: TextStyle): TextClass {
  if (t.button) return 'button';
  const scale = typeScaleOf(design);
  if (scale.display && t.family === scale.display) return 'display';
  // (A design set in one face: its display type is by size -- well over its body text's.)
  // (Only in a single-frame asset -- a card, a social: in an email, a spec's callouts are bigger than its body too.)
  if (!scale.display && design.startsWith('asset:') && ((scale.bodySize && t.size >= scale.bodySize * 1.6) || (scale.standout && t.size >= scale.standout))) return 'display';
  if (t.family === scale.body && (t.lines >= 2 || t.max >= 40)) return 'paragraph';
  return t.lines <= 1 && t.max <= 32 ? 'label' : 'line';
}

type Box = number[];
const words = (s = '') => s.trim().split(/\s+/).filter(Boolean).length;
/** A design's slots by where each shows on the board (cut by the frames that clip it); those that show nowhere left out. */
const seen = (d: NonNullable<ReturnType<typeof cdpDesign>>) => (d.slots ?? []).map(sl => ({ ...sl, box: cdpVisibleBox(d, sl.id) }))
  .filter((sl): sl is typeof sl & { box: number[] } => !!sl.box);
const count = (n: number, one: string, many = `${one}s`) => n === 1 ? `${one}` : `${n} ${many}`;

export function describeSection(p: EmailPart): { role: SectionRole; name: string; holds: string[] } {
  const s = cdpSectionOf(p), d = cdpDesign(p.design);
  if (!s || !d) return { role: 'section', name: ROLE_NAMES.section, holds: [] };
  const top = s.top, bottom = s.top + s.height, width = d.size[0];
  // Its slots: those whose middle is in the section (a picture far taller than it -- a backdrop for the whole email --
  // by its top).
  const inside = (b: Box) => { const mid = b[1] + b[3] / 2; return b[3] > s.height * 1.5 ? b[1] >= top - 1 && b[1] < bottom : mid >= top && mid < bottom; };
  // Copies in one place are one thing: a GIF's frames (stacked pictures) and their words.
  const same = (a: Box, b: Box) => a.every((v, i) => Math.abs(v - b[i]) < 2);
  // (Each by where it shows on the board: cut by the frames that clip it; one that shows nowhere isn't the section's.)
  const slots = seen(d).filter(sl => inside(sl.box));
  const stacks = new Map<string, number>();
  // A GIF's frames are copies of one picture: stacked in its place, or laid out in a strip off the email's edge, the
  // same size and height as the one inside it.
  const frameOf = (b: Box, of: Box) => same(b, of) || (b[0] >= width - 1 && Math.abs(b[1] - of[1]) < 2 && Math.abs(b[2] - of[2]) < 2 && Math.abs(b[3] - of[3]) < 2);
  const allPics = slots.filter(sl => sl.kind === 'picture'), seenPics = allPics.filter(sl => sl.box[0] < width - 1);
  const pics = seenPics.filter((sl, i, all) => all.findIndex(o => same(o.box, sl.box)) === i);
  for (const pc of pics) stacks.set(pc.id, allPics.filter(o => frameOf(o.box, pc.box)).length);
  const texts = slots.filter(sl => sl.kind === 'text' && (sl.words ?? '').trim())
    .filter((sl, i, all) => all.findIndex(o => same(o.box, sl.box) && o.words === sl.words) === i);
  // Each text by its type (textClassOf): a button, display type (its headline: the biggest), a paragraph...
  const cls = (sl: typeof texts[number]) => { const st = textStyleOf(p.design, sl.id); return st ? textClassOf(p.design, st) : 'line'; };
  const buttons = texts.filter(t => cls(t) === 'button'), copy = texts.filter(t => cls(t) !== 'button');
  // (A callout -- a short label round the section's product picture -- is never its headline, whatever its type, as
  // textRolesOf reads it.)
  const mainPic = pics.filter(pc => takesOf(p, pc) === 'product').sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0];
  // A short label round a picture: near it (within a third of its size of its edge), off its middle (outside its middle
  // 60%, across or down), as a product's spec is -- round the picture's whole frame, not the part a clipping frame shows.
  const roundOf = (pic?: (typeof pics)[number]) => (t: typeof texts[number]) => { if (!pic || words(t.words) > 7) return false;
    const [x, y, w, h] = (d.slots ?? []).find(sl => sl.id === pic.id)?.box ?? pic.box, cx = t.box[0] + t.box[2] / 2, cy = t.box[1] + t.box[3] / 2;
    return cx >= x - w / 3 && cx <= x + w * 4 / 3 && cy >= y - h / 3 && cy <= y + h * 4 / 3 && !(cx > x + w * 0.2 && cx < x + w * 0.8 && cy > y + h * 0.2 && cy < y + h * 0.8); };
  const round = roundOf(mainPic);
  const rounds = copy.filter(round).length;
  const display = copy.filter(t => cls(t) === 'display' && !(round(t) && rounds >= 3)), biggest = Math.max(0, ...display.map(t => t.size ?? 0));
  const headline = display.find(t => (t.size ?? 0) === biggest);
  // An offer: a reduction or a price ("Up to 40% off", "$129") -- not any % ("50% Cedar").
  const offer = copy.some(t => /\d+\s*%\s*off|\bup\s+to\b|\bsave\b|\$\s?\d/i.test(t.words ?? ''));
  const paragraph = copy.some(t => cls(t) === 'paragraph');
  const big = (b: Box) => b[2] >= width * 0.9 && b[3] >= s.height * 0.6;
  const backdrop = pics.find(pc => big(pc.box));
  // A picture covering the whole section from another (the header's photo running on behind the next one).
  // (Not one under the whole email: that's the page's ground, not this section's.)
  const under = !backdrop && seen(d).some(sl => sl.kind === 'picture' && !inside(sl.box) && sl.box[0] <= 1 && sl.box[2] >= width * 0.9
    && sl.box[1] <= top + 2 && sl.box[1] + sl.box[3] >= bottom - 2 && sl.box[3] < d.size[1] * 0.8);
  const products = pics.filter(pc => pc !== backdrop && takesOf(p, pc) === 'product');
  const photos = pics.filter(pc => pc !== backdrop && takesOf(p, pc) !== 'product');
  // Callouts: three or more short labels set round the section's biggest product picture.
  const main = [...products].sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0];
  const callouts = main ? copy.filter(t => t !== headline && roundOf(main)(t)) : [];
  // Its colour swatches: a swatch strip (the lab's) in the section.
  const path = Object.keys(FRAMES).find(x => d.component in FRAMES[x]);
  const figma = path ? Object.entries(FRAMES[path]).find(([k]) => k.endsWith('_FIGMA'))?.[1] as Record<string, string> | undefined : undefined;
  const L = path ? LAYOUTS[path.replace(/[^/]+\.tsx$/, 'layout.json')]?.layers : undefined;
  const swatches = !!figma && !!L && Object.entries(figma).some(([k, n]) => /^swatches(-\d+)?$/.test(k) && L[n] && L[n].y >= top - 1 && L[n].y < bottom);
  // A photo the board fills a frame with (no slot of its own: the section's ground), as wide as the email.
  // (One the board shows: not clipped away, not under its own solid panels.)
  const ground = under || !backdrop && !!L && Object.entries(L).some(([id, l]) => l.visible && (l.image || l.paints?.some(x => x.type === 'IMAGE'))
    && l.y >= top - 2 && l.y + l.h <= bottom + 2 && big([l.x, l.y, l.w, l.h]) && cdpLayerShows(d, id));
  const gif = [...stacks.values()].some(n => n > 1);

  const first = cdpSections(p.design).findIndex(x => !['notes', 'nav'].includes(x.kind)) === p.section;
  const role: SectionRole = s.kind === 'nav' ? 'nav' : s.kind === 'footer' ? 'footer' : s.kind === 'secondary' ? 'split-banner'
    : s.kind === 'hero' || first ? 'header'
    : callouts.length >= 3 ? 'product-spec'
    : cdpGroupOf(p) === 'grid' ? 'product-grid'
    // A product row by the app's own reading (the fill fills it with a product), whatever its board shows.
    : cdpGroupOf(p) === 'row' ? 'product-row'
    : offer && pics.length ? 'sale-banner'
    : s.kind === 'cta' || (!copy.length && buttons.length && !pics.length) ? 'button'
    : !pics.length && !ground ? 'body-copy'
    : 'banner';

  const holds: string[] = [];
  if (role !== 'nav' && role !== 'footer') {
    if (backdrop) holds.push('lifestyle photo behind');
    else if (ground) holds.push(under ? 'photo behind' : 'image behind');
    if (products.length) holds.push(count(products.length, 'SKU image'));
    if (photos.length) holds.push(count(photos.length, 'lifestyle photo'));
    if (headline) holds.push('headline');
    if (offer) holds.push('offer');
    if (role === 'product-spec') holds.push(`${callouts.length} callouts`);
    else if (paragraph) holds.push('paragraph');
    if (gif) holds.push('GIF');
    if (swatches) holds.push('colour swatches');
    if (buttons.length) holds.push(count(buttons.length, 'button'));
  }
  // A button holding a button is just a Button.
  const shown = role === 'button' ? holds.filter(h => !/^\d* ?buttons?$/.test(h)) : holds;
  return { role, name: shown.length ? `${ROLE_NAMES[role]} · ${shown.join(', ')}` : ROLE_NAMES[role], holds };
}

/** A design's GIF slots (the user, 2026-12-07: GIF slots always fill themselves): a picture slot whose board has more
 *  frames of it -- pictures of its size stacked in its place, or laid out in a strip off the email's edge, hidden or not
 *  (the layer's own fill drawn again, `<id>~image`, is no frame) -- and what it takes, by what lies directly under it: a
 *  picture (a background image) -- product shots; anything else -- lifestyle photos. Buttons' textures aren't GIFs. */
export function gifSlotsOf(design: string): { slot: string; frames: number; takes: 'product' | 'lifestyle'; box: number[] }[] {
  const d = cdpDesign(design);
  const path = d && Object.keys(FRAMES).find(x => d.component in FRAMES[x]);
  if (!d || !path) return [];
  const figma = Object.entries(FRAMES[path]).find(([k]) => k.endsWith('_FIGMA'))?.[1] as Record<string, string> | undefined;
  const lay = LAYOUTS[path.replace(/[^/]+\.tsx$/, 'layout.json')];
  if (!figma || !lay) return [];
  const L = lay.layers, order = Object.keys(L), W = d.size[0];
  const img = (l: typeof L[string]) => !!(l.image || l.paints?.some(p => p.type === 'IMAGE'));
  const painted = (l: typeof L[string]) => img(l) || !!(l as { fill?: string }).fill || !!l.paints?.length;
  const near = (a: typeof L[string], b: typeof L[string]) => Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2 && Math.abs(a.w - b.w) < 2 && Math.abs(a.h - b.h) < 2;
  const shown = (id: string) => { for (let p: string | undefined = id; p && L[p]; p = (L[p] as { parent?: string }).parent) if (!L[p].visible) return false; return true; };
  const out: { slot: string; frames: number; takes: 'product' | 'lifestyle'; box: number[] }[] = [];
  for (const [slot, n] of Object.entries(figma)) {
    const l = L[n];
    if (!l || !/(^|\/)(photo|background)(-\d+)?(\/|$)/.test(slot) || /button/i.test(slot) || !img(l) || !shown(n) || l.x >= W - 1) continue;
    // (One its frame clips away shows nowhere: no GIF.)
    if (!cdpVisibleBox(d, slot)) continue;
    // (A layer's own fill drawn again -- `<id>~image` -- is the same picture, whichever of the two is the slot.)
    const frames = order.filter(id => id !== n && !id.startsWith(`${n}~`) && !n.startsWith(`${id}~`) && img(L[id])
      && (near(L[id], l) || (L[id].x >= W - 1 && Math.abs(L[id].y - l.y) < 2 && Math.abs(L[id].w - l.w) < 2 && Math.abs(L[id].h - l.h) < 2)));
    if (!frames.length) continue;
    // Two slots stacked as each other's frames are one GIF: the top one's (later in the stacking order).
    const slotted = new Set(Object.values(figma));
    if (frames.some(f => slotted.has(f) && near(L[f], l) && order.indexOf(f) > order.indexOf(n))) continue;
    const i = order.indexOf(n), covers = (o: typeof L[string]) => o.x <= l.x + 2 && o.y <= l.y + 2 && o.x + o.w >= l.x + l.w - 2 && o.y + o.h >= l.y + l.h - 2;
    const under = order.slice(0, i).reverse().find(id => !id.startsWith(`${n}~`) && shown(id) && painted(L[id]) && covers(L[id]) && !frames.includes(id) && !near(L[id], l));
    out.push({ slot, frames: frames.length + 1, takes: under && img(L[under]) ? 'product' : 'lifestyle', box: [l.x, l.y, l.w, l.h] });
  }
  return out;
}

/** What a picture slot takes: a backdrop -- as wide as the email, behind most of its section -- a lifestyle photo
 *  (a product shot is never a section's ground: the slot maps called some of them product); a GIF slot what lies under
 *  it says (gifSlotsOf); any other what the template's slot map says. */
export function takesOf(p: EmailPart, slot: { id: string; wants?: string; box: number[] }): 'product' | 'lifestyle' | 'any' {
  const s = cdpSectionOf(p), d = cdpDesign(p.design);
  if (s && d && slot.box[2] >= d.size[0] * 0.9 && slot.box[3] >= s.height * 0.6) return 'lifestyle';
  const gif = gifSlotsOf(p.design).find(g => g.slot === slot.id);
  if (gif) return gif.takes;
  return slot.wants === 'product' ? 'product' : slot.wants === 'lifestyle' ? 'lifestyle' : 'any';
}

export type TextRole = 'headline' | 'eyebrow' | 'line' | 'paragraph' | 'offer' | 'callout' | 'button';
/** Each text slot of a section and what it is, by its type (textClassOf) -- never by its words or by how big it is next
 *  to the section's other words (a body-copy section's only paragraph was taken for its headline):
 *   - a button: on a button;
 *   - a callout: in a spec, a short label set round its product picture (beside it, not over its middle);
 *   - an offer: the board's own reduction or price;
 *   - the headline: the section's biggest display type; any other display type, a line;
 *   - a paragraph: body type with room for a sentence or more;
 *   - an eyebrow: a short label (one line, a few words); anything else, a line.
 *  Copies of a line (a GIF's frames, stacked) share its role. */
export function textRolesOf(p: EmailPart): { field: string; role: TextRole; chars: string }[] {
  const s = cdpSectionOf(p), d = cdpDesign(p.design);
  if (!s || !d) return [];
  const all = (s.texts ?? []).filter(t => t.chars.trim());
  const style = new Map(all.map(t => [t.field, textStyleOf(p.design, t.field)]));
  const cls = (t: typeof all[number]): TextClass => { const st = style.get(t.field); return st ? textClassOf(p.design, st) : 'line'; };
  // A spec's callouts: short labels round its biggest product picture.
  const what = describeSection(p);
  // (Whether the picture shows goes by where it's seen; what's "round" it by its whole frame -- callouts are set round
  // the product, not round the part of it a clipping frame lets show.)
  const main = what.role === 'product-spec' ? seen(d).map(sl => ({ ...sl, box: (d.slots ?? []).find(x => x.id === sl.id)?.box ?? sl.box })).filter(sl => sl.kind === 'picture' && takesOf(p, sl) === 'product'
    && sl.box[1] + sl.box[3] / 2 >= s.top && sl.box[1] + sl.box[3] / 2 < s.top + s.height).sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0] : undefined;
  const callout = (t: typeof all[number]) => {
    const b = style.get(t.field)?.box; if (!main || !b || cls(t) === 'button' || words(t.chars) > 7) return false;
    const [x, y, w, h] = main.box, cx = b[0] + b[2] / 2, cy = b[1] + b[3] / 2;
    return cx >= x - w / 3 && cx <= x + w * 4 / 3 && cy >= y - h / 3 && cy <= y + h * 4 / 3
      && !(cx > x + w * 0.2 && cx < x + w * 0.8 && cy > y + h * 0.2 && cy < y + h * 0.8);
  };
  const display = all.filter(t => cls(t) === 'display' && !callout(t));
  const head = [...display].sort((a, b) => (style.get(b.field)?.size ?? 0) - (style.get(a.field)?.size ?? 0))[0];
  return all.map(t => {
    const c = cls(t);
    const role: TextRole = c === 'button' ? 'button' : callout(t) ? 'callout'
      : /\d+\s*%\s*off|\bup\s+to\b|\bsave\b|\$\s?\d/i.test(t.chars) ? 'offer'
      : c === 'display' ? head && t.chars === head.chars ? 'headline' : 'line'
      : c === 'paragraph' ? 'paragraph' : c === 'label' ? 'eyebrow' : 'line';
    return { field: t.field, role, chars: t.chars };
  });
}

/** A header that draws no button (designs 1 and 5): one is drawn on it (FigmaLayers `patchBand`; the user, 2026-12-18:
 *  the email team's hard requirement -- on the header, not a section under it). */
export const headerWantsButton = (p: EmailPart) => describeSection(p).role === 'header' && !textRolesOf(p).some(r => r.role === 'button');

/** A PLP card's header and subhead at Blake Hedges's mock sizes (BC26_0516 Figma, PLP Card_Desktop/Mobile Mock; the
 *  user, 2026-12-18): Flama 700 48/50 and Flama 600 32/37 -- by board layer (FigmaLayers `BoardType`). */
export function plpType(component: string): Record<string, { size: number; lineHeight: number }> | undefined {
  // (By its board's component: a design's id names one design of each asset type.)
  const path = Object.keys(FRAMES).find(x => component in FRAMES[x]);
  const figma = path ? Object.entries(FRAMES[path]).find(([k]) => k.endsWith('_FIGMA'))?.[1] as Record<string, string> | undefined : undefined;
  if (!figma?.header || !figma.subhead) return undefined;
  return { [figma.header]: { size: 48, lineHeight: 50 }, [figma.subhead]: { size: 32, lineHeight: 37 } };
}

/** A header's button labels, as board layers: its buttons grow round their words (FigmaLayers `patchBand`). */
export function headerButtons(p: EmailPart): string[] | undefined {
  if (describeSection(p).role !== 'header') return undefined;
  const b = boardOf(p.design); if (!b) return undefined;
  const ids = textRolesOf(p).filter(r => r.role === 'button').map(r => b.figma[r.field]).filter((x): x is string => !!x);
  return ids.length ? ids : undefined;
}

/** The board layers a design has taken out (REMOVED_SLOTS), in a section: not drawn (FigmaLayers, Band.hide). */
export function removedLayers(p: EmailPart): string[] | undefined {
  const b = boardOf(p.design), gone = REMOVED_SLOTS[p.design]; if (!b || !gone) return undefined;
  const ids = gone.map(f => b.figma[f]).filter((x): x is string => !!x);
  return ids.length ? ids : undefined;
}

/** A copy section's button labels, as board layers, to take out (the user, 2026-12-18: no button under the header's
 *  copy -- the header carries the email's first button). */
export function copyButtons(p: EmailPart): string[] | undefined {
  if (describeSection(p).role !== 'body-copy') return undefined;
  const b = boardOf(p.design); if (!b) return undefined;
  const ids = textRolesOf(p).filter(r => r.role === 'button').map(r => b.figma[r.field]).filter((x): x is string => !!x);
  return ids.length ? ids : undefined;
}

/** A product row's title, body lines and button labels as board layers, to draw in the house's row styles
 *  (FigmaLayers `restyleRow`; the user, 2026-12-18: every product row design); undefined for anything else. */
export function rowRestyle(p: EmailPart): { title: string[]; body: string[]; labels: string[] } | undefined {
  if (cdpGroupOf(p) !== 'row') return undefined;
  const b = boardOf(p.design); if (!b) return undefined;
  const roles = textRolesOf(p);
  const ids = (ok: (role: TextRole) => boolean) => [...new Set(roles.filter(r => ok(r.role)).map(r => b.figma[r.field]).filter((x): x is string => !!x))];
  return { title: ids(r => r === 'headline'), body: ids(r => r === 'paragraph' || r === 'line'), labels: ids(r => r === 'button') };
}

/** A board's own words that belong to no campaign -- the house's labels -- may stay where the brief has nothing for
 *  them; anything else a board says (another brand's product, its offer, its line) never does. */
export const houseWords = (s: string) => /^(shop( now| all)?|new arrivals?|more new arrivals|just in|all[- ]new( from)?|new( arrival)?|featured|top picks|gearhead top picks|shop the collection|shop men['’]?s|shop women['’]?s|learn more|explore|discover more|see more|sale|men'?s|women'?s|kids)[.!]?$/i
  .test(s.replace(/[\u2028\n]+/g, ' ').replace(/\s+/g, ' ').trim());

/** What each picture slot of a section is for -- its job -- read off the board, the same rules for every template:
 *   - a background: a picture as wide as the email behind most of its section, or one with another picture set on it
 *     (a container for a product or a GIF): always a still lifestyle photo, never a GIF, never a product shot;
 *   - a GIF: a slot the board draws more frames of (gifSlotsOf) -- and in a header with none, its one product container
 *     on its background (biggest first): a header's GIF is its products', so the header moves.
 *     What a GIF shows: in a header, the main shots of one family of the brief's products ('family'); in a product row
 *     or spec, that product's own shots ('product'); elsewhere, on a background, product shots, else lifestyle photos;
 *   - any other: a still product shot or lifestyle photo, as the slot takes (takesOf).
 *  A section's slots, biggest first; a GIF's own frames (copies stacked or off the email's edge) aren't slots. */
export type SlotJob = { slot: string; box: number[]; job: 'background' | 'gif' | 'product' | 'lifestyle';
  shows?: 'family' | 'product' | 'lifestyle'; frames?: number; cutOut?: boolean };
export function slotJobsOf(p: EmailPart, slots: { id: string; wants?: string; box: number[] }[]): SlotJob[] {
  const s = cdpSectionOf(p), d = cdpDesign(p.design);
  if (!s || !d) return [];
  const role = describeSection(p).role, W = d.size[0];
  const within = (a: number[], b: number[]) => a !== b && a[0] >= b[0] - 2 && a[1] >= b[1] - 2 && a[0] + a[2] <= b[0] + b[2] + 2 && a[1] + a[3] <= b[1] + b[3] + 2
    && a[2] * a[3] < b[2] * b[3] * 0.8;
  const gifs = gifSlotsOf(p.design);
  const background = (sl: typeof slots[number]) => (sl.box[2] >= W * 0.9 && sl.box[3] >= s.height * 0.6)
    || slots.some(o => o !== sl && within(o.box, sl.box));
  const out: SlotJob[] = slots.map(sl => {
    if (background(sl)) return { slot: sl.id, box: sl.box, job: 'background' };
    const g = gifs.find(x => x.slot === sl.id);
    if (g) return { slot: sl.id, box: sl.box, job: 'gif', frames: g.frames, cutOut: isCutOut(p.design, sl.id) };
    const t = takesOf(p, sl);
    return { slot: sl.id, box: sl.box, job: t === 'lifestyle' ? 'lifestyle' : 'product', cutOut: t !== 'lifestyle' && isCutOut(p.design, sl.id) };
  });
  // A header moves once: of several GIFs its board draws, the one that isn't a cut-out moves; a cut-out product beside
  // it stays still (its hero shot, background removed).
  if (role === 'header') {
    const moving = out.filter(j => j.job === 'gif');
    if (moving.length > 1) {
      const keep = moving.find(j => !isCutOut(p.design, j.slot)) ?? [...moving].sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0];
      for (const j of moving) if (j !== keep) Object.assign(j, { job: 'product', frames: undefined, cutOut: isCutOut(p.design, j.slot) });
    }
  }
  // A header with no GIF of its board's: its product container on its background moves.
  if (role === 'header' && !out.some(j => j.job === 'gif')) {
    const bg = out.filter(j => j.job === 'background');
    const box = out.filter(j => j.job === 'product' && bg.some(b => within(j.box, b.box))).sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0];
    if (box) Object.assign(box, { job: 'gif', frames: 4 });
  }
  for (const j of out) if (j.job === 'gif') {
    const onBg = out.some(b => b.job === 'background' && within(j.box, b.box));
    j.shows = role === 'header' ? 'family' : role === 'product-row' || role === 'product-spec' ? 'product' : onBg ? 'product' : 'lifestyle';
  }
  return out;
}
