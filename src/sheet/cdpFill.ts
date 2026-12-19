/** A CDP brief filled into its campaign: rules only, on what was read (the brief's content, once, verbatim and checked
 *  against the brief; what each file is, from the file reader, cached). Written as the campaign's own copy, section
 *  texts and picture choices -- the editor, smart placement and export work on them as on anything else.
 *
 *  - An email's products go into its product sections, each section's lines by their place in it (name, line, body),
 *    its button the product's call to action; the hero takes the headline and its line; the closer the brief's closer.
 *  - Another brand's name in campaign copy (the board's "Shop All POC") becomes the brief's brand.
 *  - Copy far longer than the line the designer set is cut to its opening whole sentences (and said); the Copy panel's
 *    fit check (copyFit) judges what's drawn.
 *  - Pictures: a product section takes that product's own files (by SKU, else by name), product shots first; a hero or
 *    a banner a lifestyle photo, its shape matched where it can be. A finished creative, a reference or a texture is
 *    never placed (the feed skips them too). */
import type { Sheet, FileRead, EmailPart } from './types';
import { briefAssetOf, type BriefAsset, type Content } from '../model/briefContent';
import type { UserMedia } from '../model/userMedia';
import { titleContentProducts } from '../model/productName';
import { DESIGNS } from '../render/templates/cdp-campaigns/designs';
import { takesOf, textRolesOf, describeSection, houseWords, slotJobsOf, type TextRole } from '../render/templates/cdp-campaigns/understand';
import { emailPictures } from './cdpPictures';
import { readCdpBrief } from '../model/cdpBrief';
import { PAID_SIZES, cplpIndex, cplpRoot, sharedRootOf } from '../render/templates/cdp-campaigns/cplpIds';
import { boardTerms, TERMS_PLACEHOLDER, cplpPageWords, cplpAbout } from '../render/templates/cdp-campaigns/cplpPage';
import { cdpBriefEmail, cdpEmailFor, cdpOwnParts, cdpSectionOf, cdpSections, cdpDesign, cdpVisibleBox, slotWants, isButtonField, isProductRow, isProductGrid } from '../render/templates/cdp-campaigns/sections';

export const BRANDS = /\b(poc|rossignol|patagonia|picture organic|cardiff|vallon|l\.?l\.? ?bean|the north face|arc'?teryx|smith|oakley|salomon)\b/i;

/** The brief's words, whole. A character count can't tell what fits a box (it cut "Layer Smarter. Ride Longer." to its
 *  first sentence, and the text contract downstream never saw the rest): the line goes in as written, the renderer
 *  fits it to its box, and a line still over its contract is marked in the Copy panel and fitted by Claude there.
 *  A line far longer than the board's is noted. */
export function fit(v: string, board: string, said: string[]): string {
  if (v.length > Math.max(24, board.length * 1.4)) said.push(`Long for its line (the Copy panel fits it): "${v.slice(0, 50)}…"`);
  return v;
}

// Words and numbers ("Soul 92 W" is soul, 92, w: the numbers tell one product from its sibling).
const words = (s = '') => new Set(s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 2 || /\d/.test(w)).map(w => w.length > 3 ? w.replace(/s$/, '') : w));
const overlap = (a: string, b: string) => { const x = words(a), y = words(b); let k = 0; for (const w of x) if (y.has(w)) k++; return k / Math.max(1, x.size); };

/** A lab frame's own slots, from its slot map (`<NAME>_FIGMA`: slot -> board layer) and its layout (each layer's words,
 *  size, box, drawn or hidden, and its place in the stacking order). */
type FrameSlot = { key: string; kind: 'text' | 'picture'; words: string; size: number; x: number; y: number; w: number; h: number; order: number; button: boolean };
const FRAMES = import.meta.glob('../render/templates/cdp-campaigns/frames/*/*.tsx', { eager: true }) as Record<string, Record<string, unknown>>;
const LAYOUTS = import.meta.glob('../render/templates/cdp-campaigns/frames/*/layout.json', { eager: true, import: 'default' }) as
  Record<string, { size: number[]; layers: Record<string, { type: string; parent?: string; visible?: boolean; x: number; y: number; w: number; h: number;
    image?: boolean; text?: { chars: string; size: number } }> }>;
function frameOf(a: Sheet['assets'][number]): { w: number; slots: FrameSlot[] } | undefined {
  const list = DESIGNS.filter(d => d.format === a.format), base = a.variant.replace(/~flip$/, '');
  const d = list.find(x => x.id === base) ?? (a.format === 'lp-desktop' ? list.find(x => x.id === 'design-2') : undefined) ?? list[0];
  const path = d && Object.keys(FRAMES).find(p => d.component in FRAMES[p]);
  if (!path) return undefined;
  const figma = Object.entries(FRAMES[path]).find(([k]) => k.endsWith('_FIGMA'))?.[1] as Record<string, string> | undefined;
  const layout = LAYOUTS[path.replace(/[^/]+\.tsx$/, 'layout.json')];
  if (!figma || !layout) return undefined;
  const L = layout.layers, order = Object.keys(L);
  const drawn = (id: string) => { for (let p: string | undefined = id; p && L[p]; p = L[p].parent) if (L[p].visible === false) return false; return true; };
  const slots: FrameSlot[] = [];
  for (const [key, node] of Object.entries(figma)) {
    const l = L[node]; if (!l || !drawn(node)) continue;
    const kind = l.type === 'TEXT' ? 'text' : /\/photo(-\d+)?$/.test(key) ? 'picture' : undefined; if (!kind) continue;
    slots.push({ key, kind, words: (l.text?.chars ?? '').replace(/[\u2028\n]+/g, ' ').trim(), size: l.text?.size ?? 0, x: l.x, y: l.y, w: l.w, h: l.h,
      order: order.indexOf(node), button: isButtonField(key) || /button/i.test(key) });
  }
  return { w: layout.size[0], slots };
}

/** A PLP card's or an LP's own slots by what they are, read from its frame (slot map and layout): its hero is the band of
 *  its large pictures (an LP's; a PLP card is all hero); there its largest line the headline, the line under it the
 *  subhead (not a bare brand name), a paragraph its body, a button; its hero picture the large picture drawn on top. */
function heroRoles(a: Sheet['assets'][number]) {
  const f = frameOf(a); if (!f) return undefined;
  const pics = f.slots.filter(x => x.kind === 'picture' && x.w * x.h >= f.w * f.w * 0.1);
  const top = Math.min(...pics.map(x => x.y)), bottom = Math.max(...pics.map(x => x.y + x.h));
  const inHero = (x: FrameSlot) => !/^lp-/.test(a.format) || !pics.length || x.y >= top - 120 && x.y < bottom;
  const lines = f.slots.filter(x => x.kind === 'text');
  const heroLines = lines.filter(x => inHero(x) && !x.button).sort((x, y) => y.size - x.size);
  const head = heroLines[0];
  const under = heroLines.slice(1).filter(x => head && x.y > head.y && x.words.replace(BRANDS, '').trim().length > 2);
  const sub = heroLines.find(x => /subhead/.test(x.key)) ?? under.find(x => x.words.length <= 80);
  // Its paragraph: the first long one below the headline, in the hero or just under it (an LP desktop's sits below
  // its picture band).
  const para = lines.filter(x => !x.button && head && x.y > head.y && x.words.length > 80).sort((x, y) => x.y - y.y)[0];
  const button = lines.find(x => x.button && inHero(x));
  // (Among pictures at least a quarter the biggest's size: a strip of texture isn't a hero.)
  const biggest = Math.max(0, ...pics.map(x => x.w * x.h));
  const hero = pics.filter(x => x.w * x.h >= biggest * 0.25).sort((x, y) => y.order - x.order)[0];
  // Its large pictures, largest first (a hero and the picture behind or beside it), paired by rank with its twin's.
  const large = pics.filter(x => x.w * x.h >= biggest * 0.25).sort((x, y) => y.w * y.h - x.w * x.h);
  return { inHero, lines, head, sub, para, button, hero, large };
}

/** Men's or women's, in a SKU's or a file's words ("men's", "Women's, Fluo Coral/Overcast"); '' where it says neither. */
export const genderWord = (v = '') => /\bwom[ae]n/i.test(v) ? 'w' : /\bmen\b|\bmen'?s\b|\bmens\b/i.test(v) ? 'm' : '';
/** The genders a brief product is sold in, measured -- never guessed from its name alone: its SKU's variant (the brief's),
 *  the campaign's SKU records of its style code (their recorded gender), and what the reader saw each of its SKU images
 *  as. Empty where none says. */
export function productGenders(p: Content['products'][number], files: UserMedia[], reads: Record<string, FileRead>,
  skus: { sku?: string; styleCode?: string; gender?: string }[] = []): Set<string> {
  const code = (p.sku ?? '').toUpperCase().split('-')[0];
  const records = code.length >= 5 ? skus.filter(x => (x.styleCode ?? '').toUpperCase() === code || (x.sku ?? '').toUpperCase().split('-')[0] === code) : [];
  return new Set([genderWord(p.variant), ...records.map(x => genderWord(x.gender)), ...productFiles(p, files, reads).map(m => genderWord(reads[m.id]?.variant))]
    .filter(Boolean));
}
/** The product decides its row's style (the user, 2026-12-19): only one measured as sold to both genders gets the
 *  two-button row (ROW_PAIR); one gender's -- or one no gender is found for -- a one-button row with the product's own
 *  button. Never patch the words to fit a wrong style. */
export const rowButtonCount = (genders: Set<string>) => genders.has('m') && genders.has('w') ? 2 : 1;
/** A two-button product row's words: never two identical labels. */
export const ROW_PAIR: [string, string] = ["Shop Men's", "Shop Women's"];
/** How many different buttons a section draws (a label set twice, desktop and mobile, is one). */
export const buttonsIn = (p: EmailPart) => new Set((cdpSectionOf(p)?.texts ?? []).filter(t => t.role === 'cta' || isButtonField(t.field)).map(t => t.chars)).size;

/** The button words of a composed email's block (compose.ts applyComposition), where the plan only gave the house's
 *  "Shop Now": a header's one button the brief's call to action, else "Shop <brand>"; a product row's two buttons ROW_PAIR (never
 *  "Shop Now" twice). Undefined where the plan's own words (the brief's, cited) stand. */
export function blockButtons(sheet: Sheet, b: { kind: string; product?: number | null; text?: { button?: (string | { text: string })[] } }, count: number): string[] | undefined {
  const content = sheet.content; if (!content || !count) return undefined;
  const said = b.text?.button?.[0], words = typeof said === 'string' ? said : said?.text;
  if (words && !/^house:/i.test(words)) return undefined;
  const brand = content.brand || '';
  if (b.kind === 'header') return [content.cta || `Shop ${brand}`.trim()];
  if (b.kind !== 'product-row' || count < 2) return undefined;
  return ROW_PAIR;
}

/** A stored email's button words repaired (on load): the app's own, written by older code -- a restyled two-button row's
 *  "Shop Now" beside the board's "Shop Women's", an added row's "Shop Now" twice, a header still on the board's words --
 *  become the coherent pair / the header's CTA (ROW_PAIR, else "Shop <brand>"). A word is the app's when its slot has
 *  no edit (the board's), or the edit is what the fill wrote or the guide styled (fillText, styled), or is one of the
 *  app's default labels (Shop Now / Shop All / Shop Men's / Shop Women's / Shop [All] <brand> / the brief's own button
 *  words, any case). A section with a button whose words are none of these is the designer's: left alone. (Risk: a
 *  designer who typed exactly one of those default labels is read as the app and gets the pair.) */
export function repairButtons(sheet: Sheet, library: UserMedia[]): Sheet {
  const content = sheet.content;
  if (sheet.templateId !== 'cdp_campaigns' || !content) return sheet;
  const brand = content.brand || '', files = library.filter(m => (sheet.media ?? []).includes(m.id)), reads = sheet.reads ?? {};
  const norm = (x = '') => x.replace(/[\u2018\u2019]/g, "'").replace(/[\[\]]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const text = { ...sheet.edits.text };
  let changed = false;
  for (const a of sheet.assets) {
    if (a.format !== 'email-body' || !a.parts) continue;
    for (const p of a.parts) {
      if (p.off || !cdpSectionOf(p)) continue;
      const id = p.key ? `${a.id}~${p.key}` : a.id, role = describeSection(p).role;
      const btn = textRolesOf(p).filter(r => r.role === 'button');
      if (!btn.length || (role !== 'header' && role !== 'product-row')) continue;
      const prod = content.products.find(x => (x.sku || x.name) === p.product);
      const defaults = new Set(['shop now', 'shop all', "shop men's", "shop women's", norm(`Shop All ${brand}`), norm(`Shop ${brand}`),
        norm(content.cta), norm(content.closer?.cta), norm(prod?.cta)].filter(Boolean));
      const app = btn.every(r => { const k = `${id}/${r.field}`, v = text[k];
        return v === undefined || v === '' || v === sheet.fillText?.[k] || v === sheet.styled?.[k]?.text || defaults.has(norm(v)); });
      if (!app) continue;
      const groups = [...new Set(btn.map(r => r.chars))];
      const want = role === 'header' ? [content.cta || `Shop ${brand}`.trim()] : groups.length > 1 && prod
        // (Only a product the two-button row is for: a one-gender product's stored words are left, never patched to fit.)
        && rowButtonCount(productGenders(prod, files, reads, sheet.layout?.campaign.products)) === 2 ? ROW_PAIR : undefined;
      if (!want) continue;
      for (const r of btn) { const k = `${id}/${r.field}`, w = want[groups.indexOf(r.chars)] ?? want[want.length - 1]; if (text[k] !== undefined && norm(text[k]) === norm(w)) continue; text[k] = w.toUpperCase(); changed = true; }
    }
  }
  // (Written in the guide's case for an email button -- full caps -- and nothing else touched; the sheet itself when nothing changed.)
  return changed ? { ...sheet, edits: { ...sheet.edits, text } } : sheet;
}

/** A desktop and its mobile (an LP, a PLP card) are one piece of content: each one's headline, subhead, paragraph,
 *  button and hero picture, keyed to the other's (both ways). Read from the frames, so any campaign has them. */
/** A product's own files among the campaign's: its SKU's style code in the file's name or tags, else its name in what
 *  the reader saw -- product shots first, then photos of it. */
export function productFiles(p: Content['products'][number], files: UserMedia[], reads: Record<string, FileRead>, notes: string[] = []): UserMedia[] {
  const kind = (m: UserMedia) => reads[m.id]?.kind ?? (m.kind === 'photo' ? 'lifestyle' : m.kind === 'brand' ? 'logo' : m.kind);
  const lifestyle = files.filter(m => kind(m) === 'lifestyle' && !m.tags.includes('preview'));
  const shots = files.filter(m => kind(m) === 'product');
  const style = (p.sku ?? '').toUpperCase().split('-')[0];
  const norm = (x = '') => x.toLowerCase().replace(/[^a-z0-9]+/g, '');
  // A file that names a style code (a catalogue shot: "… (PLZ00T7-DARINK)") is that product's and no other's: the code
  // decides, not what the reader said it shows (it called a women's jersey "The Foundation", a row named for a copy block).
  const CODE = /\b([A-Z]{3}[A-Z0-9]{4})(?:-[A-Z0-9]{1,10}){0,2}\b/g;
  const score = (m: UserMedia) => {
    const hay = `${m.name} ${m.tags.join(' ')}`.toUpperCase();
    if (style.length >= 5 && hay.includes(style)) return 3;
    const codes = [...m.name.matchAll(CODE)].map(x => x[1]);
    if (style.length >= 5 && codes.length) return 0;
    // What the reader saw it as: the product's very name, else how many of its words and numbers.
    const named = reads[m.id]?.product ?? '';
    if (named && norm(named) === norm(p.name)) return 2;
    return overlap(p.name, named) + overlap(p.name, reads[m.id]?.about ?? '') * 0.25;
  };
  // Every word and number of the product's name must be there (Soul 92 W is not Soul 102).
  // An angle that matches brings its main shot with it (a catalogue SKU's main view is named for the full model).
  const mainOf = (m: UserMedia) => m.tags.includes('angle') ? shots.find(x => !x.tags.includes('angle') && x.name === m.name.replace(/ · angle \d+$/, '')) : undefined;
  const all = [...shots, ...lifestyle].map(m => ({ m, s: score(m) }));
  for (const x of [...all]) { const main = mainOf(x.m); const at = main && all.find(y => y.m === main); if (at && at.s < x.s) at.s = x.s; }
  let scored = all.filter(x => x.s >= 1);
  // Files named for it exactly (its style code, or the reader's name for it): those alone -- another product that only
  // shares its words ("SOUL W 92", the women's ski, for Soul 92) is another SKU, never mixed into its pictures.
  if (scored.some(x => x.s >= 2)) scored = scored.filter(x => x.s >= 2);
  // None with every word: the best partial match (half its words at least), said.
  if (!scored.length) { scored = all.filter(x => x.s >= 0.5); if (scored.length) notes.push(`${p.name}: no file named exactly for it; its closest pictures are used (check them)`); }
  // Product shots before photos (a product section is drawn for its product); the brief's own files before the
  // catalogue's; the best match, then the main shot before its angles.
  return scored.sort((a, b) => +(kind(a.m) !== 'product') - +(kind(b.m) !== 'product') || +a.m.tags.includes('angle') - +b.m.tags.includes('angle') || b.s - a.s
    || +a.m.tags.includes('from:catalogue') - +b.m.tags.includes('from:catalogue')
    || +a.m.tags.includes('angle') - +b.m.tags.includes('angle')).map(x => x.m);
}

/** The brief product a product row is for: the one the fill recorded on it, else -- a campaign filled before rows
 *  recorded it -- the products whose name its title begins with (titles are fitted short: "PEARL iZUMi Attack" fits
 *  three), narrowed by the row's pictures, then by its lines; one left, or none. */
export function rowProduct(assetId: string, p: EmailPart, products: Content['products'], assign: Record<string, string>,
  pics: Record<string, { url?: string } | undefined>, texts: Record<string, string>, files: UserMedia[],
  reads: Record<string, FileRead> = {}, taken: string[] = []): Content['products'][number] | undefined {
  const keyOf = (x: Content['products'][number]) => x.sku || x.name;
  const at = p.key ? `${assetId}~${p.key}` : assetId;
  const norm = (x = '') => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const s = cdpSectionOf(p);
  const big = s?.texts?.filter(t => t.role !== 'cta' && !isButtonField(t.field)).sort((x, y) => (y.size ?? 0) - (x.size ?? 0))[0];
  // A field's words as typed: saved under the field's name, or under its start (a long name is kept cut short).
  const textOf = (field: string) => texts[`${at}/${field}`] ?? Object.entries(texts)
    .find(([k]) => k.startsWith(`${at}/`) && k.length > at.length + 12 && field.startsWith(k.slice(at.length + 1)))?.[1];
  const said = (s?.texts ?? []).map(t => textOf(t.field)).filter((v): v is string => !!v).map(v => norm(v));
  // A line of its says the product's line or body -- whole, or opening a longer line it was set in ("For Standing Still
  // In The Cold. The warmest in the series." is the parka's: its line, then a sentence of its body). A title fitted short
  // ("StretchDown" begins all three of a range's names) can't tell the rows apart; their lines can.
  const says = (x: Content['products'][number]) => [x.line, x.body].some(l => { const w = norm(l);
    return w.length >= 8 && said.some(v => v === w || v.startsWith(`${w} `)); });
  if (p.product) {
    const x = products.find(y => keyOf(y) === p.product);
    // The product it was recorded with, unless its lines are plainly another's (a restyle before this matched by
    // pictures dealt from the whole campaign and recorded the wrong one).
    const other = x && !says(x) ? products.find(y => y !== x && says(y)) : undefined;
    if (other || x) return other ?? x;
  }
  const title = norm(big ? textOf(big.field) ?? '' : '');
  if (!title) return undefined;
  let cands = products.filter(x => norm(x.name).startsWith(title));
  const narrow = (keep: (x: Content['products'][number]) => boolean) => { const n = cands.filter(keep); if (n.length) cands = n; };
  // The row's lines first (the brief's words: "For Cold Hands" is the glove's), then the pictures it shows (a row restyled
  // before may show another product's).
  if (cands.length > 1) {
    // Its own fields only: a row of the email's own design shares its prefix with every other section of it.
    narrow(says);
  }
  if (cands.length > 1) {
    const shown = pictureSlots(p).map(sl => { const k = `${at}/${sl.id}`, url = pics[k]?.url;
      return url ? files.find(m => m.file === url) : files.find(m => m.id === assign[k]); }).filter((m): m is UserMedia => !!m);
    narrow(x => { const own = productFiles(x, files, reads); return shown.some(m => own.includes(m)); });
  }
  // Still more than one ("PEARL iZUMi Attack": a men's and a women's jersey, a jacket): the one no other row shows,
  // else the first -- one product of the title's, never pictures dealt from all of them.
  if (cands.length > 1) narrow(x => !taken.includes(keyOf(x)));
  return cands[0];
}

/** A section restyled that isn't a product row (a header, a section): its main picture -- the new style's biggest slot
 *  -- keeps the one the old style showed (the designer's swap, else the brief's), else takes a lifestyle photo of the
 *  brief's; never a product shot, which a header style drawn with a cut-out would otherwise be dealt. The style's other
 *  slots are fed as drawn. */
export function carryMain(assetId: string, from: EmailPart, to: EmailPart, assign: Record<string, string>,
  pics: Record<string, { url?: string } | undefined>, files: UserMedia[], reads: Record<string, FileRead> = {}): Record<string, string> {
  const at = (p: EmailPart) => p.key ? `${assetId}~${p.key}` : assetId;
  const [main] = pictureSlots(to);
  if (!main) return {};
  const life = (m: UserMedia) => (reads[m.id]?.kind ?? (m.kind === 'photo' ? 'lifestyle' : m.kind)) === 'lifestyle' && !m.tags.includes('preview');
  const [old] = pictureSlots(from);
  const key = old && `${at(from)}/${old.id}`, url = key && pics[key]?.url;
  const was = key ? url ? files.find(m => m.file === url) : files.find(m => m.id === assign[key]) : undefined;
  const pick = was && (url || life(was)) ? was : files.find(life);
  if (!pick) return {};
  const out: Record<string, string> = { [`${at(to)}/${main.id}`]: pick.id };
  // Its other photo slots, and any slot as wide as the email (design 5's header draws a full-width cut-out over its
  // photo): the brief's other lifestyle photos. Its product cards (design 3's): the campaign's product shots, one each --
  // none in the campaign, the board's way.
  const width = cdpDesign(to.design)?.size[0] ?? 1200;
  const more = files.filter(m => life(m) && m !== pick);
  const shots = files.filter(m => (reads[m.id]?.kind ?? m.kind) === 'product' && !m.tags.includes('angle'));
  let shot = 0;
  pictureSlots(to).slice(1).forEach((sl, n) => {
    if (slotWants(to.design, sl) === 'lifestyle' || sl.box[2] >= width * 0.8) out[`${at(to)}/${sl.id}`] = (more[n % Math.max(1, more.length)] ?? pick).id;
    else if (slotWants(to.design, sl) === 'product' && shots.length) out[`${at(to)}/${sl.id}`] = shots[shot++ % shots.length].id;
  });
  return out;
}

/** A CDP email section's picture slots, biggest first (a GIF's off-frame frames aside). A slot is the section's that
 *  holds most of it: design 3's hero picture starts 24 px up in the nav, which by its top edge made it the nav's --
 *  never filled, so the board's own product shot stayed as the hero. One far taller than that section (design 2's
 *  backdrop, the whole email's height) stays with the section its top is in. */
export function pictureSlots(p: EmailPart) {
  const s = cdpSectionOf(p), d = cdpDesign(p.design);
  if (!s) return [];
  const all = cdpSections(p.design);
  const home = (box: number[]) => {
    const overlap = (x: { top: number; height: number }) => Math.max(0, Math.min(box[1] + box[3], x.top + x.height) - Math.max(box[1], x.top));
    const most = all.reduce((a, b) => overlap(b) > overlap(a) ? b : a, all[0]);
    return box[3] <= most.height * 1.5 ? most : all.find(x => box[1] >= x.top - 1 && box[1] < x.top + x.height);
  };
  // (Each by where it shows on the board -- cut by the frames that clip it; one that shows nowhere is no slot.)
  return (d?.slots ?? []).map(sl => ({ ...sl, box: d ? cdpVisibleBox(d, sl.id) : sl.box })).filter((sl): sl is typeof sl & { box: number[] } => !!sl.box)
    .filter(sl => sl.kind === 'picture' && home(sl.box) === s)
    .filter(sl => sl.box[0] >= -1 && sl.box[0] < (d?.size[0] ?? 1200))
    .sort((x, y) => y.box[2] * y.box[3] - x.box[2] * x.box[3]);
}

/** A product row restyled keeps its product's pictures: the new style's slots, biggest first, take the old row's in
 *  the order they sat (a picture the designer swapped in counts as its own), then -- where the new style has more slots
 *  -- the same product's other shots in the campaign (its angles, or files read as the same product), and only then
 *  repeat; never another product's. Returns the new slots' assignments, by slot id. */
export function carryPictures(assetId: string, from: EmailPart, to: EmailPart, assign: Record<string, string>,
  pics: Record<string, { url?: string } | undefined>, files: UserMedia[], reads: Record<string, FileRead> = {},
  product?: Content['products'][number]): Record<string, string> {
  const at = (p: EmailPart) => p.key ? `${assetId}~${p.key}` : assetId;
  // The row's product known (its title is a brief product): its own files, the fill's way -- what the row shows now is
  // only kept where it's one of them or the designer put it there (a row restyled before this kept pictures dealt from
  // the whole campaign: those don't travel).
  const own = product ? productFiles(product, files, reads) : [];
  const had: UserMedia[] = [];
  for (const sl of pictureSlots(from)) {
    const key = `${at(from)}/${sl.id}`, url = pics[key]?.url;
    const m = url ? files.find(x => x.file === url) : files.find(x => x.id === assign[key]);
    if (m && !had.includes(m) && (url || !product || own.includes(m))) had.push(m);
  }
  if (own.length) {
    const list = [...had, ...own.filter(m => !had.includes(m))], out: Record<string, string> = {};
    pictureSlots(to).forEach((sl, i) => { out[`${at(to)}/${sl.id}`] = list[i % list.length].id; });
    return out;
  }
  if (!had.length) return {};
  const stem = (m: UserMedia) => m.name.replace(/ · angle \d+$/, '').trim().toLowerCase();
  const prod = (m: UserMedia) => (reads[m.id]?.product ?? '').trim().toLowerCase();
  const same = (m: UserMedia) => had.some(h => stem(h) === stem(m) || (!!prod(h) && prod(h) === prod(m)));
  const more = files.filter(m => !had.includes(m) && same(m) && reads[m.id]?.kind !== 'reference' && reads[m.id]?.kind !== 'finished')
    .sort((x, y) => +x.tags.includes('angle') - +y.tags.includes('angle'));
  const list = [...had, ...more], out: Record<string, string> = {};
  pictureSlots(to).forEach((sl, i) => { out[`${at(to)}/${sl.id}`] = list[i % list.length].id; });
  return out;
}

export function cdpTwins(sheet: Sheet): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [desk, mob] of [['plp-card-desktop', 'plp-card-mobile'], ['lp-desktop', 'lp-mobile']]) {
    const ds = sheet.assets.filter(a => a.format === desk), ms = sheet.assets.filter(a => a.format === mob);
    ds.forEach((d, i) => {
      const m = ms[i]; if (!m) return;
      const x = heroRoles(d), y = heroRoles(m); if (!x || !y) return;
      const pair = (a?: FrameSlot, b?: FrameSlot) => { if (!a || !b) return; out[`${d.id}/${a.key}`] = `${m.id}/${b.key}`; out[`${m.id}/${b.key}`] = `${d.id}/${a.key}`; };
      for (const k of ['head', 'sub', 'para', 'button'] as const) pair(x[k], y[k]);
      pair(x.hero, y.hero);
      // The other large pictures by rank; one with no counterpart (a desktop's second large picture, its mobile having
      // one) goes to the other's hero, one way.
      const restX = x.large.filter(a => a !== x.hero), restY = y.large.filter(b => b !== y.hero);
      restX.forEach((a, n) => { if (restY[n]) pair(a, restY[n]); else if (y.hero) out[`${d.id}/${a.key}`] = `${m.id}/${y.hero.key}`; });
      restY.forEach((b, n) => { if (!restX[n] && x.hero) out[`${m.id}/${b.key}`] = `${d.id}/${x.hero.key}`; });
    });
  }
  return out;
}

/** The email design a brief's products suit: one whose product sections ask for no more pictures than every product
 *  has shots for (design never takes a hit: no section half-filled with photos it wasn't drawn for), its section count
 *  nearest the products'; else the one asking for fewest, said. `shots`: each product's own product shots. */
function emailDesign(shots: number[], notes: string[]): string | undefined {
  if (!shots.length) return undefined;
  const have = Math.min(...shots);
  const options = DESIGNS.filter(d => d.format === 'email-body').map(d => {
    // Its product rows (however the lab labelled them; a grid is not one).
    const prods = (d.sections ?? []).filter((_, section) => isProductRow({ design: d.id, section, key: '' }));
    const need = Math.max(0, ...prods.map(s => (d.slots ?? []).filter(sl => sl.kind === 'picture' && sl.box[1] >= s.top - 1
      && sl.box[1] < s.top + s.height && sl.box[0] >= -1 && sl.box[0] < d.size[0]).length));
    return { id: d.id, sections: prods.length, need };
  }).filter(o => o.sections > 0);
  const fits = options.filter(o => o.need <= Math.max(1, have))
    .sort((x, y) => Math.abs(x.sections - shots.length) - Math.abs(y.sections - shots.length) || y.need - x.need);
  if (fits.length) return fits[0].id;
  const least = [...options].sort((x, y) => x.need - y.need)[0];
  if (least) notes.push(`No email design's product sections fit the brief's pictures (${have} shot(s) for some product): ${least.id} asks for the fewest`);
  return least?.id;
}

/** `only`: one email switched to another design (the Design menu) -- that email refilled into it, the rest untouched. */
/** A section's name for a note ("The product row section", "The section"). */
const ROLE_NOTE = (name: string) => { const w = name.split(' · ')[0].toLowerCase(); return w === 'section' ? 'The section' : `The ${w} section`; };

/** A reading with its empty fields taken as missing (the reader leaves "" for what a brief doesn't give): so every
 *  fallback after one is reached ("Shop Now" for a product with no button of its own, not an empty button). */
function blankless(c: Content): Content {
  const v = (x?: string) => x?.trim() ? x : undefined;
  return { ...c, headline: v(c.headline), subheadline: v(c.subheadline), intro: v(c.intro), about: v(c.about), cta: v(c.cta),
    subject: v(c.subject), preview: v(c.preview), tagline: v(c.tagline), offer: v(c.offer),
    closer: c.closer && { title: v(c.closer.title), line: v(c.closer.line), body: v(c.closer.body), cta: v(c.closer.cta) },
    products: c.products.map(x => ({ ...x, line: v(x.line), body: v(x.body), cta: v(x.cta), variant: v(x.variant), sku: v(x.sku) })) };
}

/** A brief that lists its featured SKUs but names no product ("Product SKU list included": style numbers only, the
 *  email "a product round-up ... the jackets and pants"): its products are those SKUs, each one product -- one style in
 *  one colourway, its own catalogue shots its pictures (a row never mixes SKUs) -- ordered by kind, the kind with the
 *  most SKUs first, as the file reader saw each one's main shot ("ski jackets"), and named by that kind in the brief's
 *  own words where the brief uses them ("Ski Jacket"). A brief that names its products keeps them as named. (The rules'
 *  own answer, for when Claude's composition can't be had: compose.ts.) */
export function skuFamilies(content: Content, featured: { sku: string }[], files: UserMedia[], reads: Record<string, FileRead>, brief: string): Content {
  if (content.products.length || featured.length < 2) return content;
  const styleOf = (sku: string) => sku.toUpperCase().split('-')[0];
  const kind = (m: UserMedia) => reads[m.id]?.kind ?? (m.kind === 'photo' ? 'lifestyle' : m.kind);
  const shotsOf = (sku: string) => files.filter(m => kind(m) === 'product' && `${m.name} ${m.tags.join(' ')}`.toUpperCase().includes(styleOf(sku)));
  const typeOf = (sku: string) => { const s = shotsOf(sku), main = s.find(m => m.tags.includes('main')) ?? s[0];
    return ((main && reads[main.id]?.type) || s.map(m => reads[m.id]?.type).find(Boolean) || '').toLowerCase().trim(); };
  const title = (t: string) => t.replace(/\b\w/g, c => c.toUpperCase());
  // Its kind in the brief's words, one of it: "ski jackets" where the brief says "ski jacket".
  const named = (t: string) => {
    if (!t) return `${content.brand}`.trim();
    const one = t.replace(/s$/, ''), head = one.split(/\s+/).pop()!;
    // (The reader's words, as written: "c++ gear" or "jacket (insulated" match as text, never as a pattern.)
    const lit = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const found = brief.match(new RegExp(`\\b(${lit(one).replace(/\s+/g, '\\s+')}|${lit(head)})\\b`, 'i'));
    return title(found ? found[0].toLowerCase() : one);
  };
  const shot = featured.filter(f => shotsOf(f.sku).length);
  const count = new Map<string, number>(); for (const f of shot) count.set(typeOf(f.sku), (count.get(typeOf(f.sku)) ?? 0) + 1);
  const products = [...shot].sort((a, b) => (count.get(typeOf(b.sku)) ?? 0) - (count.get(typeOf(a.sku)) ?? 0))
    .map(f => ({ name: named(typeOf(f.sku)), sku: f.sku }));
  return { ...content, products };
}

export function cdpFill(sheet: Sheet, given: Content, reads: Record<string, FileRead>, library: UserMedia[],
  only?: { asset: string; design: string }): { sheet: Sheet; notes: string[] } {
  const content0 = skuFamilies(blankless(given), readCdpBrief(sheet.brief.text).featured, library.filter(m => (sheet.media ?? []).includes(m.id)), reads, sheet.brief.text);
  const content = { ...content0, products: titleContentProducts(content0.products, sheet.layout?.campaign, content0.brand || '') };
  const notes: string[] = [];
  const brand = content.brand || '';
  const files = library.filter(m => (sheet.media ?? []).includes(m.id));
  const kind = (m: UserMedia) => reads[m.id]?.kind ?? (m.kind === 'photo' ? 'lifestyle' : m.kind === 'brand' ? 'logo' : m.kind);
  const lifestyle = files.filter(m => kind(m) === 'lifestyle' && !m.tags.includes('preview'));
  const shots = files.filter(m => kind(m) === 'product');
  // Lifestyle photos spread: each placement takes one not yet used (its shape where it can), repeating only when
  // they've run out; the rest go to the other assets first (photoOrder, the feed's deal).
  const usedLife = new Set<string>();
  const pickLife = (want: string, ok: (m: UserMedia) => boolean = () => true) => {
    const allowed = lifestyle.filter(ok), fresh = allowed.filter(m => !usedLife.has(m.id)), pool = fresh.length ? fresh : allowed.length ? allowed : lifestyle;
    const m = [...pool].sort((x, y) => +(reads[y.id]?.orientation === want) - +(reads[x.id]?.orientation === want))[0];
    if (m) usedLife.add(m.id);
    return m;
  };
  // Claude's plan of which picture goes where (Create, server/planCampaign.ts): an id is used only when it's one of the
  // campaign's own files and of the kind the slot takes; anything else, and no plan, leaves it to the rules below.
  const plan = sheet.aiPlan;
  const planned = (fileId: string | undefined, want: 'lifestyle' | 'product' | 'any') => {
    const m = fileId ? files.find(x => x.id === fileId) : undefined;
    if (!m || (want !== 'any' && kind(m) !== want)) return undefined;
    if (kind(m) === 'lifestyle') usedLife.add(m.id);
    return m;
  };
  const filesFor = (p: Content['products'][number]) => productFiles(p, files, reads, notes);

  // Every line the fill writes is recorded (fillText): what the Copy panel's Restore goes back to.
  const wrote = new Set<string>();
  const texts: Record<string, string> = new Proxy({ ...sheet.edits.text }, {
    set: (t, k: string, v: string) => { t[k] = v; wrote.add(k); return true; } });
  const heroSlot = new Map<string, string>();
  // The brief's call to action, as written: one too long for its button is fitted in the Copy panel like any line,
  // never swapped for the house's "Shop Now" (a vendor's own button copy was lost that way).
  const cta = content.cta || undefined;
  // The copy the brief gives one kind of asset (a PLP card's headline, the paid posts' caption): that asset's own,
  // before the campaign's. A story's frames and a product's lines are placed by their own rules.
  // (Never a line the brief places in another part -- a product block, a story frame, a card, the closer: Rossignol's
  // header took its closer's "Shop All Rossignol" -- and the header's own first.)
  const lineFor = (k: BriefAsset, role: string) => {
    const all = (content.copy ?? []).filter(l => l.for === k && l.role === role
      && !/frame|slide|product|block|card|closer|clos|footer|grid|banner|section|row|secondary/i.test(l.part ?? ''));
    return (all.find(l => /hero|header|top|main|lead|opening/i.test(l.part ?? '')) ?? all.find(l => !l.part) ?? all[0])?.text;
  };
  const ownOf = (format: string) => {
    const k = briefAssetOf(format);
    const ks: BriefAsset[] = k === 'paid-social' ? ['paid-social', 'social'] : k === 'story' ? ['story'] : k === 'other' ? [] : [k];
    const get = (role: string) => ks.map(x => lineFor(x, role)).find(Boolean);
    return { headline: get('headline'), sub: get('subheadline') ?? get('body'), cta: get('cta') };
  };
  const other = (w: string) => !!brand && BRANDS.test(w) && !new RegExp(`\\b${brand}\\b`, 'i').test(w);
  /** A PLP card's or an LP's own slots (the frame's slot map and layout: each layer's words, size, place, whether it's
   *  drawn): its hero is the band of its large pictures; there its largest line the headline, a subhead the brief's
   *  line, a button the call to action; a line naming another brand, anywhere, is the brief's brand when it's only the
   *  name, else emptied (another brand's product) -- a paragraph about another brand takes the brief's About. */
  const frameTexts = (a: Sheet['assets'][number]) => {
    const r = heroRoles(a); if (!r) return;
    const { inHero, lines, head, sub, para } = r;
    const own = ownOf(a.format), headline = own.headline ?? content.headline, subline = own.sub ?? content.subheadline ?? content.intro;
    const paraCopy = content.about ?? content.intro ?? content.products[0]?.body;
    for (const sl of lines) {
      const key = `${a.id}/${sl.key}`, words = sl.words;
      if (sl === head && headline) texts[key] = fit(headline, words, notes);
      else if ((sl === sub || /subhead/.test(sl.key) && inHero(sl)) && subline) texts[key] = fit(subline, words, notes);
      else if (sl === para && paraCopy) texts[key] = fit(paraCopy, words, notes);
      else if (sl.button && inHero(sl) && /^plp/.test(a.format)) texts[key] = own.cta ?? cta ?? 'Shop Now';
      // A template's own placeholder for campaign copy, wherever on the page (the LP's in-grid campaign card says
      // "Subheader"): the brief's copy for that role.
      // (No copy of the brief's for it: emptied -- a "Subheader" never shows.)
      else if (/^head(line|er)$/i.test(words.trim())) texts[key] = headline ? fit(headline, words, notes) : '';
      else if (/^sub-?head(er|line)?$/i.test(words.trim())) texts[key] = subline ? fit(subline, words, notes) : '';
      else if (/^body( copy)?$/i.test(words.trim())) texts[key] = paraCopy ? fit(paraCopy, words, notes) : '';
      else if (other(words)) {
        if (words.replace(BRANDS, '').trim().length <= 2) texts[key] = brand;
        else if (words.length > 60) { const about = paraCopy; texts[key] = about ? fit(about, words, notes) : '';
          if (!about) notes.push(`${a.format}: a paragraph about another brand was emptied ("${words.slice(0, 40)}…"): the brief has no About for it`); }
        else { texts[key] = ''; notes.push(`${a.format}: "${words}" (another brand's) was emptied`); }
      }
    }
    if (r.hero) heroSlot.set(a.id, `${a.id}/${r.hero.key}`);
  };
  const assign: Record<string, string> = { ...(sheet.assign ?? {}) };
  if (only) for (const k of Object.keys(assign)) if (k.startsWith(`${only.asset}/`) || k.startsWith(`${only.asset}~`)) delete assign[k];
  // The GIF slots' frames (understand.ts gifSlotsOf), by slot: filled again with the email, so a design switched to fills
  // its own GIFs.
  const gifAssign: Record<string, string[]> = { ...(sheet.gifAssign ?? {}) };
  if (only) for (const k of Object.keys(gifAssign)) if (k.startsWith(`${only.asset}/`) || k.startsWith(`${only.asset}~`)) delete gifAssign[k];
  // Words kept only when they're the brief's own.
  const briefText = plainWords(sheet.brief.text ?? '');
  const briefs = (v?: string) => v && briefText.includes(plainWords(v)) ? v : undefined;
  const slides = briefSlides(sheet.brief.text, content);
  // The brief's email lines, for a subject or preview it doesn't label: its first of a role, or its email copy's first
  // sentence short enough to preview (90 characters).
  const emailCopy = (content.copy ?? []).filter(l => l.for === 'email' || l.for === 'any');
  const emailLine = (role: string) => emailCopy.find(l => l.role === role)?.text.trim() || undefined;
  const emailSentence = () => emailCopy.filter(l => l.role === 'body').flatMap(l => l.text.split(/(?<=[.!?])\s+|\n+/))
    .map(x => x.trim()).find(x => x.length >= 12 && x.length <= 90);
  const stories = sheet.assets.filter(a => a.format === 'paid-social-story').map(a => a.id);
  const assets = sheet.assets.map(a => {
    if (only && a.id !== only.asset) return a;
    // Every format's own copy: what the brief gives this kind of asset, else the campaign's headline, line and button.
    const own = ownOf(a.format);
    const title = own.headline ?? content.headline, line = own.sub ?? content.subheadline ?? content.intro;
    const button = a.format === 'paid-social-story' ? storyButton(sheet.brief.text, content, stories.indexOf(a.id)) : own.cta ?? cta;
    let copy = { ...a.copy, ...(title ? { title } : {}), ...(line ? { body: line } : {}), ...(button ? { cta: button } : {}),
      // The email's subject and preview, however the brief labelled them -- and only the brief's: a template's own
      // (another campaign's "Insulation that keeps up with any kind of cold") is never left in. A brief giving none:
      // its headline and line, still its own words (the user, 2026-12-06); neither, empty (the band shows a placeholder).
      ...(a.format === 'email-body' ? { subject: briefs(a.copy.subject) ?? content.subject ?? content.headline ?? emailLine('subject') ?? emailLine('headline') ?? '',
        preview: briefs(a.copy.preview) ?? content.preview ?? content.subheadline ?? emailLine('preview') ?? emailSentence() ?? '' } : {}) };
    // A story frame the brief scripts: its own lines, never the email's. No line of its own (a list): the campaign's
    // headline above it; no second line: none.
    const slide = a.format === 'paid-social-story' ? slides[stories.indexOf(a.id)] : undefined;
    if (slide) {
      const { body: _, ...rest } = copy;
      copy = { ...rest, title: slide.headline || content.headline || a.copy.title, ...(slide.body ? { body: slide.body } : {}) };
    }
    // A lab-made PLP card or LP: its own text slots by what they are.
    if (/^(plp-card|lp)-/.test(a.format) && a.format !== 'plp-card-files') frameTexts(a);
    // A PLP card's files: the button's link, where the brief gives one for it (else the team fills it in).
    if (a.format === 'plp-card-files') { const url = plpLink(sheet.brief.text); if (url) texts[`${a.id}/cta-link`] = url; }
    // An LP's terms line is another campaign's (the board's "T&C's: 20% off… valid 6/7-6/9"): a placeholder in its place.
    if (/^lp-(desktop|mobile)$/.test(a.format)) {
      const list = DESIGNS.filter(d => d.format === a.format), base = a.variant.replace(/~flip$/, '');
      const d = list.find(x => x.id === base) ?? (a.format === 'lp-desktop' ? list.find(x => x.id === 'design-2') : undefined) ?? list[0];
      if (d) for (const f of boardTerms(`asset:${a.format}:${d.id}`)) texts[`${a.id}/${f}`] = TERMS_PLACEHOLDER;
    }
    // The CPLP page (cplpPage.ts): its Card Hero filled from its copy as before; the LP's words round it the brief's -- its
    // page title the brand, its About the brand's About -- and another campaign's terms a placeholder. The store's own stay.
    // (cplpPageWords: the same words desktop and mobile, and what a campaign loaded later is repaired with.)
    for (const w of cplpPageWords(a.format, brand, cplpAbout(content)))
      texts[`${a.id}/${w.field}`] = w.text === brand || w.text === TERMS_PLACEHOLDER ? w.text : fit(w.text, w.board, notes);
    if (a.format !== 'email-body') return { ...a, copy };

    // An email, by the rules (a composed campaign's is laid out over this by compose.ts).
    const products = content.products;
    const design = only?.design
      ?? emailDesign(products.map(p => filesFor(p).filter(m => kind(m) === 'product').length), notes)
      ?? cdpEmailFor(products.length) ?? (a.variant !== 'base' ? a.variant : DESIGNS.find(d => d.format === 'email-body')!.id);
    const built = cdpBriefEmail(design, a.id, { blocks: products.map(p => ({ title: p.name, tagline: p.line, body: p.body })),
      copy: { headline: own.headline ?? content.headline, subheadline: own.sub ?? content.subheadline, body: content.intro } });
    // (A design change keeps what was typed for the old design: its slots are its own, there if it's picked again.)
    if (!only) for (const k of Object.keys(texts)) if (k === a.id || k.startsWith(`${a.id}/`) || k.startsWith(`${a.id}~`)) delete texts[k];
    let parts: EmailPart[] = (built.parts ?? cdpOwnParts(design)).map(p => ({ ...p }));
    // Every product shown, whatever the design holds: a row each for the first four (the design's own product row,
    // again), the rest in a grid (the design's own, else the lab's) -- a design never loses the brief's products.
    {
      const on = () => parts.filter(p => !p.off);
      const rows = () => on().filter(isProductRow);
      const gridRoom = () => on().filter(isProductGrid).reduce((t, p) => t + pictureSlots(p).length, 0);
      // The row to repeat: the design's own; a design with none, the lab's first.
      const anyRow = (ids: string[]) => ids.map(id => { const at = id.lastIndexOf(':'); return { design: id.slice(0, at), section: Number(id.slice(at + 1)), key: '' }; })
        .find(x => cdpSectionOf(x) && isProductRow(x));
      // (A row that shows its product: a product shot or its GIF, not only a photo.)
      const shows = (x: EmailPart) => isProductRow(x) && slotJobsOf(x, pictureSlots(x)).some(j => j.job === 'product' || (j.job === 'gif' && j.shows === 'product'));
      const row = rows().find(shows) ?? cdpOwnParts(design).find(shows)
        ?? anyRow(DESIGNS.filter(d => d.format === 'email-body').flatMap(d => cdpSections(d.id).map((_, i) => `${d.id}:${i}`))
          .filter(id => { const at = id.lastIndexOf(':'); return shows({ design: id.slice(0, at), section: Number(id.slice(at + 1)), key: '' }); }));
      const ROWS = 4;
      // Where more rows and a grid go: after the last row, else before the first grid, the closing button or the footer.
      const after = () => { const r = rows(), last = r.length ? parts.lastIndexOf(r[r.length - 1]) : -1;
        if (last >= 0) return last + 1;
        const at = parts.findIndex(p => isProductGrid(p) || ['button', 'banner', 'sale-banner', 'footer'].includes(describeSection(p).role));
        return at < 0 ? parts.length : at; };
      if (row && products.length > rows().length + gridRoom()) {
        const add: EmailPart[] = [];
        for (let k = rows().length; k < Math.min(ROWS, products.length - gridRoom()); k++) add.push({ design: row.design, section: row.section, key: `more-row-${k}` });
        parts.splice(after(), 0, ...add);
        if (add.length) notes.push(`${add.length} more product row(s), so every product has a place`);
      }
      if (products.length > rows().length + gridRoom()) {
        const grids = [design, ...DESIGNS.filter(d => d.format === 'email-body').map(d => d.id).filter(d => d !== design)]
          .flatMap(d => cdpSections(d).map((_, section) => ({ design: d, section, key: 'more-grid' }))).filter(x => isProductGrid(x));
        // (The design's own where it has room for the rest and isn't on already; else the roomiest.)
        const rest = products.length - rows().length - gridRoom();
        const grid = grids.filter(g => !on().some(p => p.design === g.design && p.section === g.section))
          .sort((a, b) => +(b.design === design && pictureSlots(b).length >= rest) - +(a.design === design && pictureSlots(a).length >= rest)
            || pictureSlots(b).length - pictureSlots(a).length)[0];
        if (grid) {
          const g = on().filter(isProductGrid), at = g.length ? parts.lastIndexOf(g[g.length - 1]) + 1 : after();
          parts.splice(at, 0, grid);
          notes.push(`A product grid for the ${products.length - rows().length} products past the rows`);
        }
      }
      if (products.length > rows().length + gridRoom()) notes.push(`${products.length - rows().length - gridRoom()} product(s) past the email's rows and grid`);
    }
    // The brief's Featured SKUs for the email: a product grid of them, after the product rows and before the closer --
    // the design's own grid where it has one, else the lab's grid with a header (design 7's), added.
    const featured = readCdpBrief(sheet.brief.text).featured;
    if ((featured.length >= 2 || plan?.email.grid) && !parts.some(isProductGrid)) {
      const grids = DESIGNS.filter(d => d.format === 'email-body').flatMap(d => (d.sections ?? []).map((s, section) => ({ design: d.id, section, key: 'brief-grid', s })))
        .filter(x => isProductGrid(x));
      const grid = grids.find(x => (x.s.texts ?? []).some(t => (t.size ?? 0) >= 40)) ?? grids[0];
      if (grid) {
        const at = parts.findIndex(p => ['cta', 'footer'].includes(cdpSectionOf(p)?.kind ?? ''));
        parts.splice(at < 0 ? parts.length : at, 0, { design: grid.design, section: grid.section, key: 'brief-grid' });
        notes.push(`The brief's ${featured.length} featured SKUs: a product grid in the email.`);
      }
    }
    // The email's pictures, decided section by section with one memory: no GIF shows another's frames.
    const pictures = emailPictures({ files, reads, products, filesFor, pickLife,
      headerPhoto: () => planned(plan?.email.header, 'lifestyle') });
    // Every row's product, decided before any section is filled (a grid above a row still knows what the row shows): the
    // next product with no row yet.
    const rowTaken = new Set<Content['products'][number]>();
    const rowProduct = new Map<EmailPart, Content['products'][number]>();
    for (const p of parts) {
      if (p.off || !cdpSectionOf(p) || !isProductRow(p)) continue;
      const x = products.find(y => !rowTaken.has(y)); if (x) { rowTaken.add(x); rowProduct.set(p, x); }
    }
    // The product decides its row's style (rowButtonCount): a row with the wrong number of buttons for its product's genders
    // takes the design's own product row that has the right number -- else the lab's -- under a key of its own.
    {
      const rowsOf = (d: string) => cdpSections(d).map((_, section) => ({ design: d, section, key: '' })).filter(x => isProductRow(x)
        && slotJobsOf(x, pictureSlots(x)).some(j => j.job === 'product' || (j.job === 'gif' && j.shows === 'product')));
      const pool = [...rowsOf(design), ...DESIGNS.filter(d => d.format === 'email-body' && d.id !== design).flatMap(d => rowsOf(d.id))];
      const skus = sheet.layout?.campaign.products;
      let n = 0;
      for (const [p, prod] of rowProduct) {
        const want = rowButtonCount(productGenders(prod, files, reads, skus));
        if (buttonsIn(p) === want) continue;
        // (The design's own such rows in turn, as its rows alternate; a design with none, the lab's first.)
        const right = pool.filter(x => buttonsIn(x) === want), own = right.filter(x => x.design === design);
        const alt = own.length ? own[n % own.length] : right[0]; if (!alt) continue;
        p.design = alt.design; p.section = alt.section; p.key = `fit-row-${n++}`;
      }
    }
    const gridShown = new Set<string>();
    for (const p of parts) {
      const s = cdpSectionOf(p); if (!s || p.off) continue;
      const id = p.key ? `${a.id}~${p.key}` : a.id;
      const isProduct = isProductRow(p), prod = rowProduct.get(p);
      if (prod) p.product = prod.sku || prod.name;
      // A copy line (the email's own paragraph) takes the brief's intro; with none, the section goes rather than keep
      // another campaign's words (the Sections panel turns it back on).
      if (s.kind === 'copy') {
        const lines = (s.texts ?? []).filter(t => t.role === 'text' && !isButtonField(t.field));
        const own = !!brand && new RegExp(`\\b${brand}\\b`, 'i').test(cdpDesign(p.design)?.brand ?? '');
        if (content.intro && lines.length) lines.slice(0, 1).forEach(t => { texts[`${id}/${t.field}`] = fit(content.intro!, t.chars, notes); });
        else if (own) { /* the brand's own board: its own words stay */ }
        else { p.off = true; notes.push('The email\u2019s copy line was turned off: the brief has no intro for it (Sections panel turns it back on).'); continue; }
      }
      // What each of its text slots says, by the section's role and the slot's (understand.ts): the brief's own words for
      // what it is -- never a line meant for another part -- and a section the brief has nothing true for is turned off.
      const what = describeSection(p), decided = new Map<string, string | undefined>();
      const roles = textRolesOf(p);
      const set = (r: TextRole, values: (string | undefined)[]) => {
        const groups = [...new Map(roles.filter(x => x.role === r).map(x => [x.chars, x])).values()];
        groups.forEach((g, n) => { for (const x of roles.filter(y => y.role === r && y.chars === g.chars)) decided.set(x.field, values[n]); });
      };
      // The header's headline, always the brief's own words: its header line, else its headline, its subject, its closing
      // line, any email headline it gives, its first product, its brand -- never left empty.
      const headline = own.headline ?? content.headline ?? content.subject ?? content.closer?.title ?? emailLine('headline')
        ?? content.products[0]?.name ?? brand, sub = own.sub ?? content.subheadline, intro = content.intro;
      const closer = content.closer;
      const specProduct = what.role === 'product-spec' ? prod ?? products.find(x => x.features?.length) ?? products[0] : undefined;
      let off = '';
      if (what.role === 'header') {
        set('headline', [headline]); set('eyebrow', [content.tagline]); set('offer', [content.offer]);
        set('line', [sub, intro && intro !== sub ? intro : undefined]);
        set('paragraph', [roles.some(x => x.role === 'line') ? intro : intro ?? sub]);
        set('button', [own.cta ?? cta ?? `Shop ${brand}`.trim()]);
      } else if (what.role === 'product-row' && prod) {
        set('headline', [prod.name]); set('line', [prod.line]); set('paragraph', [prod.body ?? prod.line]); set('eyebrow', [brand]);
        set('offer', []);
        // Two buttons: ROW_PAIR; one: the product's own.
        set('button', buttonsIn(p) > 1 ? ROW_PAIR : [prod.cta ?? 'Shop Now']);
      } else if (what.role === 'product-grid') {
        set('button', [parts.some(x => !x.off && cdpSectionOf(x)?.kind === 'cta') ? 'Shop Now' : closer?.cta ?? `Shop All ${brand}`.trim()]);
      } else if (what.role === 'product-spec' && specProduct) {
        // A spec: its product's features as its callouts, as the brief lists them ("ENDUROedge / 2.2mm 48-Rockwell steel
        // edges"); a brief listing none, a placeholder in each (the user: "if not callouts then placeholder is fine").
        // Each callout as long as its room on the board allows: a feature's name and its detail where they fit (a quarter
        // over the board's own words at most), else its name -- callouts are set freely round the product and can't push
        // one another, so a long one runs into the next.
        const groups = [...new Map(roles.filter(x => x.role === 'callout').map(x => [x.chars, x])).values()];
        const feats = specProduct.features ?? [];
        if (!feats.length) notes.push(`${specProduct.name}: the brief lists no features for its spec section -- its callouts are placeholders`);
        set('callout', groups.map((g, i) => { const f = feats[i]; if (!f) return `[Feature ${i + 1}]`;
          const room = g.chars.replace(/\s+/g, ' ').trim().length * 1.25;
          return f.value && `${f.name} ${f.value}`.length <= room ? `${f.name}\n${f.value}` : f.name; }));
        set('headline', [specProduct.name]); set('line', [specProduct.line]); set('paragraph', [specProduct.body]); set('offer', []);
        set('button', [specProduct.cta ?? `Shop the ${specProduct.name}`]);
      } else if (what.role === 'sale-banner') {
        if (!content.offer) off = 'the brief has no offer for its sale banner';
        set('offer', [content.offer]); set('headline', [content.tagline ?? brand]); set('eyebrow', [brand]); set('line', [sub]);
        set('button', [own.cta ?? cta ?? 'Shop Now']);
      } else if (what.role === 'banner') {
        const body = closer?.body ?? content.about ?? intro;
        if (!closer?.title && !body && !headline) off = 'the brief has no copy for its banner';
        set('headline', [closer?.title ?? headline]); set('line', [closer?.line ?? sub]); set('paragraph', [body]); set('eyebrow', [brand]);
        set('offer', [content.offer]); set('button', [closer?.cta ?? `Shop All ${brand}`.trim()]);
      } else if (what.role === 'body-copy') {
        const body = intro ?? content.about ?? closer?.body;
        if (!body) off = 'the brief has no intro for its body copy';
        set('paragraph', [body]); set('line', [body === intro ? undefined : sub]); set('headline', [closer?.title]); set('offer', []);
        set('button', [own.cta ?? cta ?? 'Shop Now']);
      } else if (what.role === 'button') {
        set('button', [closer?.cta ?? (closer?.title && /^shop\b/i.test(closer.title) ? closer.title : undefined) ?? `Shop All ${brand}`.trim()]);
        set('headline', [closer?.title && !/^shop\b/i.test(closer.title) ? closer.title : undefined]); set('line', [closer?.line]);
      }
      if (off) { p.off = true; notes.push(`${ROLE_NOTE(what.name)} was turned off: ${off} (Sections panel turns it back on).`); continue; }
      for (const t of s.texts ?? []) {
        const key = `${id}/${t.field}`;
        // Decided: the brief's words, fitted -- or, where the brief has none, the board's only if they're the house's own
        // label ("Shop Now", "New Arrivals"); another campaign's words go.
        if (decided.has(t.field)) {
          const v = decided.get(t.field);
          texts[key] = v ? fit(v, t.chars, notes) : houseWords(t.chars) ? t.chars : '';
          continue;
        }
        const said = built.texts[key];
        if (said) { texts[key] = fit(said, t.chars, notes); continue; }
        // Its button: the product's own call to action, else "Shop Now" (never another product's name).
        const button = t.role === 'cta' || isButtonField(t.field);
        if (button && isProduct) {
          // (A row with no product of the brief's: its two buttons the default pair, its one the house's "Shop Now".)
          const labels = [...new Set(roles.filter(x => x.role === 'button').map(x => x.chars))];
          texts[key] = labels.length > 1 ? ROW_PAIR[Math.min(1, labels.indexOf(t.chars))] : prod?.cta ?? 'Shop Now'; continue;
        }
        // A grid's button where the email has its own closer: Shop Now (one Shop All per email).
        if (button && isProductGrid(p) && parts.some(x => !x.off && cdpSectionOf(x)?.kind === 'cta')) { texts[key] = 'Shop Now'; continue; }
        // The closer's button: the brief's, else "Shop All <brand>".
        if (button && /^shop\s+all\b/i.test(t.chars)) { texts[key] = content.closer?.cta ?? `Shop All ${brand}`; continue; }
        // Another brand's name in the campaign's own copy becomes the brief's brand.
        // (Its nav and footer too: a board's own "Shop POC" is the campaign's brand's.)
        if (['hero', 'products', 'cta', 'section', 'copy', 'nav', 'footer'].includes(s.kind) && brand && BRANDS.test(t.chars) && !new RegExp(`\\b${brand}\\b`, 'i').test(t.chars)
          // (Only a label naming the brand -- "Shop POC"; a sentence of another brand's copy with its name swapped is still another brand's copy.)
          && t.chars.replace(BRANDS, '').trim().split(/\s+/).filter(Boolean).length <= 3)
          texts[key] = t.chars.replace(BRANDS, brand);
        // Anything else in a section of the campaign's (not the nav, not the footer) that nothing above decided: the
        // board's words only if they're the house's own label; another campaign's never stay.
        else if (!['nav', 'footer', 'notes'].includes(s.kind) && !(key in texts && texts[key] !== t.chars) && !houseWords(t.chars)) texts[key] = '';
      }
      const slots = pictureSlots(p);
      if (!slots.length) continue;
      if (isProductGrid(p)) {
        // A grid: the featured SKUs' own shots (the catalogue's, by style code), else the brief's products', across its
        // pictures, one product after another.
        const ofSku = (sku: string) => { const style = sku.split('-')[0].toUpperCase();
          return files.filter(m => `${m.name} ${m.tags.join(' ')}`.toUpperCase().includes(style))
            .sort((x, y) => +x.tags.includes('angle') - +y.tags.includes('angle')); };
        // The SKUs without a row of their own first: a grid shows the rest of the range, not the rows again.
        // (A row that pictures its product: a row of only a photo names it, the grid still shows it.)
        const pictured = [...rowProduct].filter(([r]) => !r.off && slotJobsOf(r, pictureSlots(r)).some(j => j.job === 'product' || (j.job === 'gif' && j.shows === 'product')));
        const inRows = new Set(pictured.flatMap(([, x]) => filesFor(x).map(m => m.id)));
        // (And those no other grid shows.)
        const seen = (l: UserMedia[]) => 2 * +l.some(m => inRows.has(m.id)) + +l.some(m => gridShown.has(m.id));
        const bySku = featured.map(f => ofSku(f.sku)).filter(l => l.length).sort((x, y) => seen(x) - seen(y));
        // (With no featured SKUs, the brief's products -- the ones no row shows first, so a grid added for the products
        // past the rows shows them.)
        const each = bySku.length ? bySku : content.products.map(x => filesFor(x).filter(m => kind(m) === 'product')).filter(l => l.length)
          .sort((x, y) => seen(x) - seen(y));
        // (Its GIF slots, a "shop the look" carousel: by the same rules as every other section's.)
        const moving = pictures(p, slots).gif;
        const pics = { assign: {} as Record<string, string>, gif: moving };
        slots.filter(sl => !moving[sl.id]).forEach((sl, i) => { const list = each[i % Math.max(1, each.length)] ?? []; const m = list[Math.floor(i / Math.max(1, each.length)) % Math.max(1, list.length)];
          if (m) pics.assign[sl.id] = m.id; });
        for (const [slot, m] of Object.entries(pics.assign)) { assign[`${id}/${slot}`] = m; const sku = bySku.find(l => l.some(x => x.id === m)); sku?.forEach(x => gridShown.add(x.id)); }
        for (const [slot, f] of Object.entries(pics.gif)) gifAssign[`${id}/${slot}`] = f;
      } else {
        // Every other section: its pictures by what each slot is for and what each file shows (cdpPictures.ts).
        const pics = pictures(p, slots, prod ?? (what.role === 'product-spec' ? specProduct : undefined));
        if (prod && !filesFor(prod).length) notes.push(`${prod.name}: no picture of it among the brief's files -- its section keeps the board's`);
        for (const [slot, m] of Object.entries(pics.assign)) assign[`${id}/${slot}`] = m;
        for (const [slot, f] of Object.entries(pics.gif)) gifAssign[`${id}/${slot}`] = f;
      }
    }
    return { ...a, copy, variant: design, parts };
  });
  // A desktop and its mobile (a PLP card, the LP) show one picture: the i-th of each, the same lifestyle photo in its
  // main picture slot (the largest).
  const mainSlot = (a: Sheet['assets'][number]) => heroSlot.get(a.id);
  for (const [desk, mob] of only ? [] : [['plp-card-desktop', 'plp-card-mobile'], ['lp-desktop', 'lp-mobile']]) {
    const ds = assets.filter(a => a.format === desk), ms = assets.filter(a => a.format === mob);
    for (let i = 0; i < Math.max(ds.length, ms.length); i++) {
      const m = (i === 0 ? planned(desk === 'lp-desktop' ? plan?.lp : plan?.plp, 'lifestyle') : undefined) ?? pickLife('landscape'); if (!m) break;
      for (const a of [ds[i], ms[i]]) { const slot = a && mainSlot(a); if (slot) assign[slot] = m.id; }
    }
  }
  // The homepage card's two sizes (HP_SIZES) are one creative: the same lifestyle photo in both, the i-th of each. A 4:3
  // added to a campaign that has its 2:1 (only it is being filled) takes the 2:1's photo; the 2:1 with none chosen yet
  // (the feed's) gets the one picked for both.
  if (!only) {
    const cards = assets.filter(a => a.format === 'hp-card'), fours = assets.filter(a => a.format === 'hp-card-4x3');
    const has21 = (sheet.plan?.formats ?? []).includes('hp-card');
    for (let i = 0; i < Math.max(cards.length, fours.length); i++) {
      const twin = !cards[i] && fours[i] && has21 ? `${fours[i].id.replace(/^hp-card-4x3/, 'hp-card')}/background/photo` : undefined;
      const id = (twin && assign[twin]) || pickLife('landscape')?.id; if (!id) break;
      if (cards[i]) assign[`${cards[i].id}/background/photo`] = id;
      if (twin) assign[twin] = id;
      if (fours[i]) assign[`${fours[i].id}/photo`] = id;
    }
  }
  // The socials, the story frames and the billboard: their background picture from the plan (the paid sizes share one).
  if (!only && plan) {
    let story = 0;
    for (const a of assets) {
      const slot = `${sharedRootOf(a.id) ?? a.id}/background/photo`;
      const m = PAID_SIZES.has(a.format) ? planned(plan.social, 'lifestyle')
        : a.format === 'paid-social-story' ? planned(plan.story[story++], 'lifestyle')
        : a.format === 'brand-billboard' ? planned(plan.billboard, 'lifestyle') : undefined;
      if (m) assign[slot] = m.id;
    }
  }
  // Unplaced first; then, when they run out, the placed ones latest-first -- the email's hero last of all.
  const photoOrder = only && sheet.photoOrder ? sheet.photoOrder : [...lifestyle.filter(m => !usedLife.has(m.id)).map(m => m.id), ...[...usedLife].reverse()];
  // The brand page's category cards: each labelled with its category as the brief names them ("Viz nav categories:
  // Skis / Women's Skis / Ski Boots / Shop All Rossignol"), not the house's stock labels or the hero's headline.
  if (!only) {
    const nav = readCdpBrief(sheet.brief.text).nav;
    for (const a of assets.filter(x => x.format === 'cplp-card')) {
      const n = cplpIndex(a.id), label = nav[n - 1];
      if (label) texts[`${cplpRoot(a.id)}/card-${n}/label`] = label;
    }
  }
  // Every line of copy the brief supplies, checked against what's now in the assets: a line placed nowhere is listed.
  const unplaced = only ? sheet.unplaced : unplacedLines(content, assets, texts);
  const fillText = { ...(only ? sheet.fillText ?? {} : {}), ...Object.fromEntries([...wrote].map(k => [k, texts[k]])) };
  // (Products made from the brief's SKUs go back with the sheet: the Sections panel's restyle and add read them.)
  const kept = content.products.length && !sheet.content?.products?.length && sheet.content ? { content: { ...sheet.content, products: content.products } } : {};
  return { sheet: { ...sheet, ...kept, assets, edits: { ...sheet.edits, text: { ...texts } }, fillText, reads, assign, gifAssign, photoOrder, unplaced }, notes: [...new Set(notes)] };
}

/** Words compared as a reader would: quotes, dashes, spacing and closing stops evened out. */
const plainWords = (x: string) => x.replace(/[‘’`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
  // A list written "a / b / c" in the brief and set a line each in the asset reads the same.
  .replace(/\s+\/\s+/g, ' ').replace(/\s+/g, ' ')
  .toLowerCase().trim().replace(/^["']+|["'.!:,;]+$/g, '').trim();

/** The brief's copy lines no asset carries (whole, or as the start of a longer line it was set into). */
export function unplacedLines(content: Content, assets: Sheet['assets'], texts: Record<string, string>): NonNullable<Sheet['unplaced']> {
  const shown = [...assets.flatMap(a => Object.values(a.copy ?? {})), ...Object.values(texts)]
    .filter((v): v is string => typeof v === 'string' && !!v.trim()).map(plainWords);
  const placed = (t: string) => { const w = plainWords(t); return shown.some(x => x.includes(w)); };
  const seen = new Set<string>(), out: NonNullable<Sheet['unplaced']> = [];
  for (const l of content.copy ?? []) {
    const k = plainWords(l.text);
    if (seen.has(k) || k.length < 3) continue;
    seen.add(k);
    if (!placed(l.text)) out.push({ text: l.text, for: l.for, role: l.role, ...(l.part ? { part: l.part } : {}) });
  }
  return out;
}

/** The story's frames, in order, each with the lines the brief scripts for it ("Frame 1: …"); where the brief reader
 *  found none (labelled another way), the frames Claude read: its story lines by their frame. */
export function briefSlides(briefText: string, content: Content): ({ headline: string; body?: string; cta?: string } | undefined)[] {
  const read = readCdpBrief(briefText).slides;
  const fromCopy: { headline: string; body?: string; cta?: string }[] = [];
  for (const l of (content.copy ?? []).filter(x => x.for === 'story')) {
    const n = Number(/(?:frame|slide)\s*(\d+)/i.exec(l.part ?? '')?.[1] ?? 0) - 1;
    if (n < 0 || n > 19) continue;
    const f = fromCopy[n] ??= { headline: '' };
    if (l.role === 'cta') f.cta ??= l.text;
    else if (!f.headline && l.role !== 'body') f.headline = l.text;
    else f.body = f.body ? `${f.body}\n${l.text}` : l.text;
  }
  // (Each frame at its own place: a brief giving frame 2 and not frame 1 gives frame 1 nothing -- packed, frame 2's lines
  // had gone to frame 1.)
  return read.length ? read : Array.from(fromCopy);
}

/** A story frame's link sticker words (the user, 2026-12-18): what the brief gives that frame, else what it gives its
 *  stories, else the template's "Shop Now" (Blake Hedges's story blank 1_3) -- never the campaign's or the email's
 *  button ("Shop All StretchDown", the email's closer, had reached a frame). `frame` counts from 0. */
export function storyButton(briefText: string, content: Content, frame: number): string {
  const own = briefSlides(briefText, content)[frame]?.cta?.trim();
  const stories = (content.copy ?? []).filter(l => l.for === 'story' && l.role === 'cta' && !/frame|slide/i.test(l.part ?? ''))[0]?.text.trim();
  return own || stories || 'Shop Now';
}

/** The link a brief gives its PLP card (Blake Hedges's PLP card spec: the CTA's URL): a web address that is about the PLP
 *  card or its landing page -- on a line saying so, or in its section (the nearest heading or label above it: "PLP Card
 *  copy", "PLP Card link:"), the address itself on the line after its label if need be. A link about anything else (a
 *  video embed, a PDP's A+ content, an email's or a brand page's button) is never taken for it; else none -- never a guess. */
export function plpLink(briefText: string): string | undefined {
  const about = /\bplp\b|landing\s*page|product\s+listing/i;
  const other = /video|youtube|youtu\.be|vimeo|embed|\bpdp\b|a\+|product\s+detail|\bemail\b|\bhero\b|\bstor(?:y|ies)\b|social|instagram|\bcplp\b|brand\s+page|\blp\b/i;
  const lines = briefText.split(/\r?\n/), hasUrl = (l: string) => /https?:\/\//i.test(l);
  for (let i = 0; i < lines.length; i++) {
    const url = /https?:\/\/[^\s)>\]"']+/i.exec(lines[i])?.[0]?.replace(/[.,;:]+$/, '');
    if (!url || /^https?:\/\/(?:[\w-]+\.)*(?:youtube\.com|youtu\.be|vimeo\.com)\b/i.test(url)) continue;
    // What it's about: its own line first, then each line above it in the same section (a blank line or two ends it),
    // the nearest saying what it is.
    let topic: boolean | undefined, blanks = 0;
    for (let j = i, seen = 0; j >= 0 && seen < 8; j--) {
      const l = lines[j];
      if (j < i && hasUrl(l)) break;
      if (!l.trim()) { if (++blanks > 1) break; continue; }
      blanks = 0; seen++;
      const label = j === i ? l.replace(/https?:\/\/\S+/gi, ' ') : l;
      if (about.test(label)) { topic = true; break; }
      if (other.test(label)) { topic = false; break; }
    }
    if (topic) return url;
  }
  return undefined;
}

/** Whether the brief gives the paid posts copy of their own (else Claude writes it: socialCopy.ts). */
export const paidHasOwnCopy = (content: Content) => (content.copy ?? [])
  .some(l => (l.for === 'paid-social' || l.for === 'social') && ['headline', 'subheadline', 'body'].includes(l.role));


/** A CDP email's own picture edits across a change of design (the Design menu), by what each picture is for, never by
 *  where it sat:
 *   - a picture or GIF the designer placed by hand moves to the new design's slot doing the same job in the same kind
 *     of section (a product row's, for the same product): a row's swap follows its product, a header's GIF the header,
 *     a background stays a background; where the new design has no such slot it waits with the old design;
 *   - every edit of the old design's slots (crops, placements, hand pictures) is set aside with that design and comes
 *     back when it's picked again -- a new design's slot never inherits another design's edit by sharing its name;
 *   - anything left over from before (edits of slots in neither design) is dropped. */
export function carryDesignPictures(before: Sheet, after: Sheet, assetId: string): Sheet {
  const oldA = before.assets.find(x => x.id === assetId), newA = after.assets.find(x => x.id === assetId);
  if (!oldA || !newA) return after;
  type Job = { role: string; job: string; product?: string };
  const jobsOf = (a: Sheet['assets'][number]) => {
    const m = new Map<string, Job>();
    for (const p of a.parts ?? cdpOwnParts(a.variant)) {
      if (p.off) continue;
      const id = p.key ? `${a.id}~${p.key}` : a.id, role = describeSection(p).role;
      for (const j of slotJobsOf(p, pictureSlots(p))) m.set(`${id}/${j.slot}`, { role, job: j.job === 'background' || j.job === 'lifestyle' ? 'photo' : j.job, product: p.product });
    }
    return m;
  };
  const was = jobsOf(oldA), now = jobsOf(newA);
  const mine = (k: string) => k.startsWith(`${assetId}/`) || k.startsWith(`${assetId}~`);
  const pic = { ...after.edits.pic }, gif = { ...(after.edits.gif ?? {}) };
  const keep = { pic: {} as typeof pic, gif: {} as typeof gif };
  const hand: { info: Job; pic?: typeof pic[string]; gif?: typeof gif[string] }[] = [];
  for (const k of Object.keys(pic)) if (mine(k) && !k.endsWith('/box') && !k.endsWith('/boxsize')) {
    const info = was.get(k);
    if (info) { keep.pic[k] = pic[k]; if (pic[k].url) hand.push({ info, pic: pic[k] }); }
    delete pic[k];
  }
  for (const k of Object.keys(gif)) if (mine(k)) {
    const info = was.get(k);
    if (info) { keep.gif[k] = gif[k]; hand.push({ info, gif: gif[k] }); }
    delete gif[k];
  }
  const stash = { ...(after.designStash ?? {}), [`${assetId}@${oldA.variant}`]: keep };
  // Picked again: its own edits back.
  const back = stash[`${assetId}@${newA.variant}`];
  const taken = new Set<string>();
  if (back) {
    for (const [k, v] of Object.entries(back.pic)) if (now.has(k)) { pic[k] = v; if (v.url) taken.add(k); }
    for (const [k, v] of Object.entries(back.gif)) if (now.has(k)) { gif[k] = v; taken.add(k); }
  } else for (const h of hand) {
    const to = [...now].find(([k, j]) => !taken.has(k) && j.role === h.info.role && j.job === h.info.job
      && (h.info.role !== 'product-row' || j.product === h.info.product))?.[0];
    if (!to) continue;
    taken.add(to);
    // A hand picture in its new slot: placed afresh there (smart placement), shown whole if it was.
    if (h.pic) pic[to] = { ...h.pic, x: 50, y: 50, scale: 1, auto: true, autoFor: undefined, autoSig: undefined, follow: undefined };
    if (h.gif) gif[to] = h.gif;
  }
  return { ...after, edits: { ...after.edits, pic, gif }, designStash: stash };
}
