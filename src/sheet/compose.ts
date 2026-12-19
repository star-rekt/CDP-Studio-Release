/** The email as a story, not a template: Claude (server/compose.ts) writes it once per campaign as blocks -- a header, the
 *  brand's story, a block per hero product, a grid of the rest, a closing line -- each with its content (its words, in
 *  versions from longest to shortest; its pictures, best first) and the section style it recommends. A section is only a
 *  way of showing a block: an email design is a set of styles, one per kind of block, so changing the design restyles
 *  every block and changing one section restyles that block -- the blocks and their content stay. Code fits a block into
 *  any style by its containers' contracts (contracts.ts): words by role, the longest version that fits the room; pictures
 *  by kind; what a style has no room for is kept in the block for the next style. No Claude call after the first. */
import type { Sheet, EmailPart, HandPic } from './types';
import type { UserMedia } from '../model/userMedia';
import type { Campaign } from '../../server/campaign';
import { DESIGNS } from '../render/templates/cdp-campaigns/designs';
import { cdpDesign, cdpGroupOf, cdpOwnParts, cdpSectionOf, cdpSections, isButtonField } from '../render/templates/cdp-campaigns/sections';
import { describeSection, houseWords, textRolesOf } from '../render/templates/cdp-campaigns/understand';
import { containersOf, designsOf, resolve, type ContainerKind } from './contracts';
import { CODED } from '../render/templates/cdp-campaigns/codedTemplates';
import { HP_SIZES, PAID_SIZES, paidRoot } from '../render/templates/cdp-campaigns/cplpIds';
import { pictureSlots, storyButton, blockButtons, BRANDS, buttonsIn, rowButtonCount, genderWord } from './cdpFill';
import { applyGuide } from './copyGuidePass';
import { keepsNames, nameCore } from '../model/copyGuide';

/** A line of words: a reference to the brief's or a product page's own (c3, p0.name, p0.line, p0.f2, brand,
 *  house:Shop Now), or Claude's version of them (shortened, completed, tightened) with what it came from. */
export type Words = string | { text: string; from: string };
export type BlockKind = 'header' | 'body-copy' | 'product-row' | 'product-spec' | 'product-grid' | 'banner' | 'button';
export type Block = {
  id: string; kind: BlockKind; why?: string;
  /** A product block's product; a grid's products. */
  product?: number; products?: number[];
  /** Each role's words, longest first: the longest that fits a style's room is shown. */
  text: { headline?: Words[]; line?: Words[]; paragraph?: Words[]; eyebrow?: Words[]; offer?: Words[]; legal?: Words[]; button?: Words[];
    /** A spec's callouts, one each (a product's features). */
    callouts?: Words[] };
  /** Its pictures, best first: a background photo, photos, product shots (a grid: one per product), GIF frames. */
  pics: { background?: number[]; photos?: number[]; shots?: number[]; gif?: number[] };
};
/** Every other asset's content (an LP, a PLP card, a social, a story, the homepage card, the brand page's modules):
 *  its words and pictures once, and the design Claude recommends -- fitted by code into whichever design is picked. */
export type AssetContent = { design: string; why?: string; product?: number | null; text: Block['text']; pics: Block['pics'] };
/** One email's story: its blocks and the style each is shown in. */
export type Story = { blocks: Block[]; styles: Record<string, string>; why?: string };
export type Composition = { blocks: Block[]; styles: Record<string, string>; why?: string; notes?: string;
  /** A campaign's other emails (a brief asking for more than one), by asset id: each its own story. */
  emails?: Record<string, Story>;
  /** By asset id (the paid sizes share their 1x1's when they have none of their own). */
  assets?: Record<string, AssetContent> };

const KIND_OF_ROLE: Record<string, BlockKind> = { header: 'header', 'body-copy': 'body-copy', 'product-row': 'product-row', 'product-spec': 'product-spec',
  'product-grid': 'product-grid', banner: 'banner', 'sale-banner': 'banner', 'split-banner': 'banner', button: 'button' };
const partOf = (id: string): EmailPart => { const [, d, n] = (id ?? '').match(/^(.+):(\d+)$/) ?? []; return { design: d, section: Number(n), key: '' }; };

/** Every style a block can take: the email designs' sections (and the intro sources), by the kind of block they show. */
let library_: { id: string; kind: BlockKind; design: string }[] | undefined;
export function styleLibrary(): { id: string; kind: BlockKind; design: string }[] {
  // (Read once: the boards don't change while the app runs.)
  return library_ ??= readStyleLibrary();
}
function readStyleLibrary(): { id: string; kind: BlockKind; design: string }[] {
  const designs = [...DESIGNS.filter(d => d.format === 'email-body').map(d => d.id),
    ...DESIGNS.filter(d => d.format === 'email-section' && d.sections?.[0]?.kind !== 'secondary').map(d => `section:${d.id}`)];
  return designs.flatMap(design => cdpSections(design).map((_, section) => ({ design, section, key: '' }))
    .filter(p => !['notes', 'nav', 'footer'].includes(cdpSectionOf(p)?.kind ?? ''))
    .map(p => ({ p, kind: KIND_OF_ROLE[describeSection(p).role] })).filter(x => x.kind && cdpSectionOf(x.p))
    .map(x => ({ id: `${x.p.design}:${x.p.section}`, kind: x.kind, design: x.p.design })));
}

/** An email design's style for each block: its own section for that kind of block (a design with two product-row
 *  styles alternates them); a kind it has none of -- or none that can show the block's words -- takes the block's
 *  current style if that fits, else any design's style that does. */
export function stylesFor(design: string, blocks: Block[], current: Record<string, string>, c?: Campaign): Record<string, string> {
  const lib = styleLibrary();
  const seen: Record<string, number> = {};
  return Object.fromEntries(blocks.map(b0 => {
    // (Only a style that can show the block's words: one that can't -- a header of pictures only, a sale banner for a block
    // with no offer, boxes a sentence would be cut up in -- is never chosen.)
    // (A product row's only in a style its product's genders want -- where no style has that many buttons, any that can show it.)
    const b = effective(b0, c), any = lib.filter(s => s.kind === b.kind && canHold(s.id, b, c)), right = any.filter(s => rowStyleFits(s.id, b0, c));
    const fits = right.length ? right : any;
    const mine = fits.filter(s => s.design === design), n = seen[b.kind] = (seen[b.kind] ?? -1) + 1;
    const kept = fits.find(s => s.id === current[b.id]);
    return [b.id, mine.length ? mine[n % mine.length].id : kept?.id ?? fits[0]?.id ?? current[b.id]];
  }));
}

/** Pictures done by hand -- a picked file, a crop, a filter, a GIF made -- read off a block's (or asset's) slots, photos
 *  and product pictures each in their order, merged into what it carried before (a style with fewer slots keeps the
 *  rest for the next); and put into another style's slots of the same kind, in the same order. */
type HandList = { life: (HandPic | null)[]; product: (HandPic | null)[] };
const groupOf = (k: ContainerKind): keyof HandList | undefined =>
  k === 'background-photo' || k === 'photo' || k === 'gif-photos' ? 'life' : /product-|gif-family|gif-product/.test(k) ? 'product' : undefined;
function handRead(sheet: Sheet, id: string, containers: ReturnType<typeof containersOf>, before?: HandList): HandList {
  const out: HandList = { life: [...(before?.life ?? [])], product: [...(before?.product ?? [])] }, at = { life: 0, product: 0 };
  for (const x of containers) {
    const g = groupOf(x.kind); if (!g) continue;
    const k = `${id}/${x.slot}`, p = sheet.edits?.pic?.[k], gif = sheet.edits?.gif?.[k];
    const byHand = !!p && !p.hidden && (!!p.url || !!p.zone || !!p.whole || (!p.auto && (p.x !== 50 || p.y !== 50 || p.scale !== 1 || p.brightness !== 1 || p.contrast !== 1 || p.saturate !== 1)));
    out[g][at[g]++] = byHand || gif ? { ...(byHand ? { pic: p } : {}), ...(gif ? { gif } : {}) } : null;
  }
  return out;
}
function handPut(id: string, containers: ReturnType<typeof containersOf>, hand: HandList | undefined) {
  const pic: Record<string, NonNullable<HandPic['pic']>> = {}, gif: Record<string, NonNullable<HandPic['gif']>> = {}, at = { life: 0, product: 0 };
  for (const x of containers) {
    const g = groupOf(x.kind); if (!g) continue;
    const h = hand?.[g][at[g]++]; if (!h) continue;
    if (h.pic) pic[`${id}/${x.slot}`] = h.pic;
    if (h.gif && x.kind.startsWith('gif-')) gif[`${id}/${x.slot}`] = h.gif;
  }
  return { pic, gif };
}

/** How many times each photo is placed, by the plan it's placed in. */
const counts = new WeakMap<Set<number>, Map<number, number>>();
const PICS = new Set<ContainerKind>(['background-photo', 'photo', 'product-shot', 'product-cutout', 'gif-family', 'gif-product', 'gif-photos', 'logo']);
/** (The user, 2026-12-18.) A product row for a product the campaign has no product shot of takes that product's own
 *  lifestyle photos in its picture slots, rather than showing blank (and being turned off). */
export const ROW_TAKES_OWN_LIFESTYLE = true;
const natural = (k: ContainerKind): string => k === 'product-name' ? 'headline' : k === 'product-line' ? 'line' : k;
/** Where a role's words go when a style has no slot for that role: the nearest slot left empty. */
const NEAREST: Record<string, string[]> = { headline: ['line', 'eyebrow', 'paragraph'], line: ['paragraph', 'eyebrow'], paragraph: ['line'], eyebrow: ['line'], button: [] };
/** A block's words by role (a product's name, given as "name", is its headline). */
const textOf = (b: Block): Block['text'] => { const t = (b.text ?? {}) as Block['text'] & { name?: Words[] }; return { ...t, headline: t.headline ?? t.name }; };
/** The words a block can't be shown without: a header's headline, a product's name, the body copy, a banner's line. */
const ESSENTIAL: Record<BlockKind, string[]> = { header: ['headline'], 'product-row': ['headline'], 'product-spec': ['headline'], 'body-copy': ['paragraph', 'line'],
  banner: ['headline', 'line', 'paragraph', 'eyebrow'], 'product-grid': [], button: ['button'] };
/** A banner block that is a brief product's story (its headline names a product, or it carries one) is a product row's
 *  block: only a product row's styles show it (the user, 2026-12-18: a product story never goes in a promo banner). */
export function effective(b: Block, c?: Campaign): Block {
  if (b.kind !== 'banner') return b;
  // (A block's product is null in the file where it has none.)
  const product: number | undefined = b.product ?? (c ? namedProducts(b, c)[0] : undefined);
  return product === undefined ? b : { ...b, kind: 'product-row', product };
}
/** The campaign's products a block's headline names ("Hooded Jacket" is a men's and a women's): the one with pictures
 *  the campaign may use first, then the longest name. */
function namedProducts(b: Block, c: Campaign): number[] {
  const head = textOf(b).headline?.[0], say = head === undefined ? '' : typeof head === 'string' ? resolve(c, head).text ?? '' : head.text;
  const at = ` ${nameCore(say)} `;
  const files = (i: number) => (c.files ?? []).some(f => f.product === i && !f.offCampaign && !barred(f));
  return (c.products ?? []).map((p, i) => ({ i, core: nameCore(p.name ?? '', String(c.brand?.name ?? '')) })).filter(x => x.core && at.includes(` ${x.core} `))
    .sort((x, y) => +files(y.i) - +files(x.i) || y.core.length - x.core.length).map(x => x.i);
}
/** A product row block's style by its product (cdpFill rowButtonCount, the user's 2026-12-19 rule): as many buttons as
 *  its product's genders want -- the genders its SKUs record: the one SKU the plan gave it, else every SKU its headline
 *  names (a men's and a women's of one name are the pair). Any other block: any style. */
export function rowStyleFits(style: string, b0: Block, c?: Campaign): boolean {
  if (!c || effective(b0, c).kind !== 'product-row') return true;
  const skus = b0.product !== undefined && b0.product !== null ? [b0.product] : namedProducts(b0, c);
  const genders = new Set(skus.map(i => genderWord(c.products?.[i]?.gender)).filter(Boolean));
  return buttonsIn(partOf(style)) === rowButtonCount(genders);
}
/** Whether a text container can hold the words: its slot map's characters (a tenth over at most) and its box -- the words
 *  wrapped in the box's width at the smallest size the fit steps down to (80%) must stay in the box's lines, no word wider
 *  than the box, and never a sentence cut up one word to a line. */
export function boxHolds(style: string, x: { slot: string; kind?: string }, words: string, soft = false): boolean {
  const sl = (cdpDesign(partOf(style).design)?.slots ?? []).find(o => o.id === x.slot);
  if (!sl) return true;
  // (A product's name is never shortened: where its box is short of room it steps the type down and wraps -- so it
  // is held to its width, not its characters or lines.)
  const name = x.kind === 'product-name';
  // (`soft`: the characters and lines a box was given -- the fit steps the type down and wraps past them; only what would
  // truly break is held to: a word wider than the box, a sentence in one-word columns.)
  if (!soft && !name && sl.max && words.length > sl.max * 1.1) return false;
  const [, , w, h] = sl.box, size = (sl.size ?? 0) * 0.8;
  if (!size || !w || !h) return true;
  const cw = size * (words === words.toUpperCase() ? 0.62 : 0.52), room = Math.max(1, Math.floor(w / cw));
  const list = words.trim().split(/\s+/);
  if (list.some(x => x.length > room)) return false;
  let lines = 1, at = 0;
  for (const word of list) { if (at && at + 1 + word.length > room) { lines++; at = word.length; } else at += (at ? 1 : 0) + word.length; }
  if (!soft && !name && lines > Math.max(1, Math.floor(h / (size * 1.15) + 0.15))) return false;
  return !(list.length >= 3 && lines >= 3 && list.length / lines <= 1.3);
}
/** Whether a style can show a block: its essential words (in their own slot, or the nearest); an offer box only for a
 *  block that has an offer; every box the block's words go into holds them (boxHolds); one text never in two boxes (but
 *  buttons'). Without the campaign (c) only the first. By default only what would truly break counts against a style
 *  (`exact`: also the characters and lines each box was given, which the fit wraps and steps down past). */
export function canHold(style: string, b: Block, c?: Campaign, exact = false): boolean {
  const t = textOf(b) as Record<string, Words[] | undefined>, need = ESSENTIAL[b.kind].filter(r => t[r]?.length);
  const all = containersOf(partOf(style)), texts = all.filter(x => x.kind !== 'house' && !PICS.has(x.kind) && x.kind !== 'texture');
  const roles = new Set(texts.map(x => natural(x.kind)));
  if (need.length && !need.some(r => roles.has(r) || NEAREST[r]?.some(k => roles.has(k)))) return false;
  if (!c) return true;
  if (texts.some(x => x.kind === 'offer') && !t.offer?.length) return false;
  const f = fitTo(c, b, texts, new Set<number>()), said = new Set<string>();
  for (const x of texts) {
    const words = (f.text[x.slot]?.shown ?? '').replace(/\s+/g, ' ').trim();
    if (!words || /^\[Feature \d+\]$/.test(words)) continue;
    if (x.kind !== 'button') { if (said.has(words.toLowerCase())) return false; said.add(words.toLowerCase()); }
    // (A hero's words are held to its boxes' characters and lines: wrapped past them they run into its logo and pictures.)
    if (!boxHolds(style, x, words, !exact && b.kind !== 'header')) return false;
  }
  return true;
}
/** A block in a style: what each of the style's containers shows. Words by role, the longest version that fits; pictures
 *  by kind, none placed twice in the email (`used`); a container the block has nothing for, empty. */
export function fit(c: Campaign, block: Block, style: string, used: Set<number>, override: Record<string, string> = {}) {
  return fitTo(c, block, containersOf(partOf(style)), used, override);
}
/** A block's content in a list of containers (any asset's design). */
export type PhotoOpts = {
  /** What the photos are for (the document's words for what a photo is good for): those first. */
  use?: RegExp;
  /** Never: photos another type of asset shows (the email's never on a story, a story's never in the email). */
  blocked?: Set<number>;
  /** Photos another creative of its own type shows (another story): only when no new photo is left. */
  family?: Set<number>;
  /** Its photos before -- kept through a design switch -- and, for a mobile size, its desktop's. */
  keep?: number[];
  /** How many new photos it may take now (the campaign's first pass gives every creative one before any takes two). */
  newLeft?: { n: number };
  /** The email's GIFs by their frames: never the same twice. */
  gifs?: Set<string>;
  /** A picture slot's width over height, where the template's own reading doesn't give it (coded templates). */
  ratio?: Record<string, number>;
  /** The product a product slot shows where its block names none: the campaign's lead product. */
  hero?: number;
  /** Leave the landscape photos for the wide slots still to come: take another while there is one. */
  spareLandscape?: boolean;
};
export function fitTo(c: Campaign, block: Block, containers: ReturnType<typeof containersOf>, used: Set<number>, override: Record<string, string> = {},
  opts: PhotoOpts = {}) {
  const b = { ...block, pics: block.pics ?? {}, text: textOf(block) };
  const text: Record<string, { shown: string; brief?: string; claude?: string }> = {};
  const pics: Record<string, number> = {}, gif: Record<string, number[]> = {}, empty: string[] = [];
  // (A product's name is the one title the campaign sets all its products' names in -- never a version of it: a version
  // is the same name with a brand, a year or another case in front of one product and not the next.)
  const say = (w: Words) => typeof w === 'string' ? resolve(c, w).text ?? '' : /^p\d+\.name$/.test(w.from) ? resolve(c, w.from).text ?? w.text : w.text;
  const briefOf = (list: Words[]) => list.map(w => typeof w === 'string' ? w : w.from).find(r => r && !r.includes(' '));
  // A product's name is never shortened (the user, 2026-12-11): a shorter version of a line that drops words of a name
  // its source carries ("StretchDown™ Hooded Jacket" as "StretchDown™") is no version -- a style with less room steps
  // the type down or wraps instead.
  const cores = (c.products ?? []).map(p => nameCore(p.name ?? '', String(c.brand?.name ?? ''))).filter(Boolean);
  const whole = (w: Words) => typeof w === 'string' || keepsNames(resolve(c, w.from).text ?? '', w.text, cores);
  const pick = (list: Words[] | undefined, room?: number, role?: string) => {
    // (Words typed by hand are kept -- unless they cut a product's name the line carries: an old restyle left "StretchDown" for
    // "StretchDown™ Light Jacket & Pant" as if typed, and a name is never cut.)
    if (role && override[role] !== undefined && (!list?.length || keepsNames(say(list[0]), override[role], cores))) return { shown: override[role] };
    if (!list?.length) return { shown: '' };
    // (Every version shortened past a name: the line its versions came from.)
    const kept = list.filter(whole), use: Words[] = kept.length ? kept : [...new Set(list.map(w => typeof w === 'string' ? w : w.from))];
    const all = use.map(say).filter(Boolean), fits = all.find(t => !room || t.length <= room * 1.1);
    const shown = fits ?? all[all.length - 1] ?? '', brief = briefOf(list);
    return { shown, brief: brief ? resolve(c, brief).text : undefined, claude: list.some(w => typeof w !== 'string') ? shown : undefined };
  };
  // ---- Pictures, by the rules (scripts/check-pictures.mts holds every one) ----
  const fileOf = (n: number) => (c.files ?? []).find(f => f.n === n);
  const isLife = (n: number) => /lifestyle/i.test(fileOf(n)?.kind ?? ''), isShot = (n: number) => /product/i.test(fileOf(n)?.kind ?? '');
  const here = new Set<number>();
  const count = counts.get(used) ?? new Map<number, number>(); counts.set(used, count);
  const fewest = (l: number[]) => [...l].sort((x, y) => (count.get(x) ?? 0) - (count.get(y) ?? 0));
  // A photo's shape against its slot's: the slot's own shape first; a wide slot (2:1 or wider) or a tall one (1:1.8 or
  // taller) only a photo of its shape, when there is one.
  const byShape = (list: number[], ratio?: number) => {
    if (!ratio) return list;
    const want = ratio >= 1.25 ? 'landscape' : ratio <= 0.8 ? 'portrait' : 'square';
    const score = (n: number) => { const o = fileOf(n)?.orientation; return o === want ? 2 : !o || o === 'square' ? 1 : 0; };
    const sorted = [...list].sort((x, y) => score(y) - score(x));
    return (ratio >= 2 || ratio <= 0.55) && sorted.some(n => score(n) === 2) ? sorted.filter(n => score(n) === 2) : sorted;
  };
  // (Out of the campaign altogether -- "this winter campaign", "winter/ski creative", or not cleared -- nowhere; a header's
  // none kept off a hero or a header; none kept out of this asset's use.)
  const keepOut = new RegExp([opts.use?.source ?? 'email', 'any publication', 'clearance', 'campaign', 'creative', ...(b.kind === 'header' ? ['hero', 'header'] : [])].join('|'), 'i');
  const lifeFiles = (c.files ?? []).filter(f => /lifestyle/i.test(f.kind) && !f.offCampaign && !barred(f, keepOut));
  const allowed = new Set(lifeFiles.map(f => f.n));
  // A product's own section: its product's photos (or none of any product's); the campaign's own blocks and assets -- a
  // header, a banner, a story -- any; those the document says suit this use first, then the full breadth of the rest.
  const brandLevel = !['product-row', 'product-spec', 'product-grid'].includes(b.kind) || (b.product === undefined && !b.products?.length);
  const ownLife = b.product !== undefined ? lifeFiles.filter(f => f.product === b.product).map(f => f.n) : [];
  const use = opts.use ?? /email|header|banner/i;
  const open = lifeFiles.filter(f => brandLevel || f.product === undefined || f.product === null);
  const general = [...open.filter(f => (f.goodFor ?? []).some(g => use.test(g))), ...open.filter(f => !(f.goodFor ?? []).some(g => use.test(g)))].map(f => f.n);
  const photosFor = (first?: number[]) => [...(first ?? []), ...ownLife, ...general];
  /** A lifestyle photo: what it showed before; else a new one (while it may take one); else one placed fewest times in
   *  its own plan (an email's headers may repeat); else another creative's of its own type; never another type's. */
  const takePhoto = (list: number[], ratio?: number) => {
    const cands = [...new Set(list)].filter(n => isLife(n) && allowed.has(n) && !here.has(n) && !opts.blocked?.has(n));
    const fresh = cands.filter(n => !used.has(n) && !opts.family?.has(n));
    // (A wide or a tall slot: a photo of its shape from any of the choices below before one that isn't.)
    const strict = !!ratio && (ratio >= 2 || ratio <= 0.55);
    const mayNew = (opts.newLeft?.n ?? 1) > 0;
    // In order: what it showed before (still its own alone); a new one (while it may take one); one placed fewest times
    // in its own plan; another creative's of its own type; a new one after all.
    const spare = (l: number[]) => opts.spareLandscape && !strict ? [...l].sort((x, y) => +(fileOf(x)?.orientation === 'landscape') - +(fileOf(y)?.orientation === 'landscape')) : l;
    const tiers = [(opts.keep ?? []).filter(k => cands.includes(k) && !opts.family?.has(k)), mayNew ? spare(fresh) : [],
      fewest(cands.filter(x => used.has(x) && !opts.family?.has(x))), fewest(cands.filter(x => opts.family?.has(x))),
      // (A new one after all only outside a round that limits them: a later round fills what's left.)
      opts.newLeft ? [] : fresh];

    const shaped = strict ? tiers.map(t => byShape(t, ratio)).flat().find(n => byShape([n], ratio).length && fileOf(n)?.orientation === (ratio! >= 2 ? 'landscape' : 'portrait')) : undefined;
    // (Sparing the landscapes for the wide slots still to come outranks a mild preference for one here.)
    const order = (t: number[]) => opts.spareLandscape && !strict ? t : byShape(t, ratio);
    let n = shaped ?? tiers.map(t => order(t)[0]).find(x => x !== undefined);
    if (n !== undefined && opts.newLeft && fresh.includes(n) && !(opts.keep ?? []).includes(n)) opts.newLeft.n--;
    // (Nothing else left: the photo it already shows, again -- never an empty slot.)
    n ??= [...here].find(x => isLife(x));
    if (n !== undefined) { used.add(n); here.add(n); count.set(n, (count.get(n) ?? 0) + 1); }
    return n;
  };
  // A product's own shots: its main first, then its whole views, other angles, close-ups last.
  const shotsOf = (i: number | undefined) => i === undefined ? [] : (c.files ?? []).filter(f => /product/i.test(f.kind) && f.product === i
    && !f.offCampaign && !barred(f))
    .sort((x, y) => rank(x) - rank(y)).map(f => f.n);
  const rank = (f: NonNullable<Campaign['files']>[number]) => f.n === c.products?.[f.product ?? -1]?.main ? 0 : /whole/i.test(f.view ?? '') ? 1 : /detail/i.test(f.view ?? '') ? 3 : 2;
  const productOf = b.product ?? opts.hero;
  // A product row or spec for a product: its pictures are that product's own files -- shots, else (or after them) its own lifestyle photos.
  const ownRow = ROW_TAKES_OWN_LIFESTYLE && (b.kind === 'product-row' || b.kind === 'product-spec') && b.product !== undefined;
  const gridQueue = (b.products ?? []).map(i => shotsOf(i)[0]).filter((n): n is number => n !== undefined);
  /** A product slot: a row's or a spec's its product's own shot (one SKU); a grid's the next product's main; any other
   *  the block's product's, else the campaign's lead product's. Never twice in one block while it has another. */
  const takeShot = (list: number[] | undefined) => {
    const pool = b.kind === 'product-grid' && gridQueue.length ? gridQueue : [...(list ?? []), ...shotsOf(productOf)];
    const one = (b.kind === 'product-row' || b.kind === 'product-spec') && b.product !== undefined;
    const cands = [...new Set(pool)].filter(n => isShot(n) && !fileOf(n)?.offCampaign && !barred(fileOf(n))
      && (!one || fileOf(n)?.product === b.product));
    let n = cands.find(x => !here.has(x));
    // (A row for a product with no product shot at all: the product's own lifestyle photos (the user, 2026-12-18). A product
    // that has shots keeps a shot in its product slot, even one its GIF shows too: a product slot is never a lifestyle.)
    if (n === undefined && ownRow && !cands.length) {
      n = ownLife.find(x => isLife(x) && allowed.has(x) && !here.has(x) && !opts.blocked?.has(x));
      if (n !== undefined) { used.add(n); count.set(n, (count.get(n) ?? 0) + 1); }
    }
    n ??= cands[0];
    if (n !== undefined) here.add(n); return n;
  };
  /** A GIF: the header's one family's main shots (each product once), a product's its own shots (its main first), a
   *  photo GIF lifestyle photos -- never the same frames as another GIF of the email. */
  const families = new Map<string, number[]>();
  (c.products ?? []).forEach((p, i) => { if (!shotsOf(i).length) return; const k = String(p.family ?? p.kind ?? i).toLowerCase(); families.set(k, [...(families.get(k) ?? []), i]); });
  const familyFrames = () => {
    const lead = productOf !== undefined ? String(c.products?.[productOf]?.family ?? c.products?.[productOf]?.kind ?? '').toLowerCase() : '';
    const fam = [...families].sort((x, y) => y[1].length - x[1].length || +(y[0] === lead) - +(x[0] === lead))[0]?.[1] ?? [];
    const mains = fam.map(i => shotsOf(i).find(n => !/detail/i.test(fileOf(n)?.view ?? ''))).filter((n): n is number => n !== undefined);
    return mains.length >= 2 ? mains : shotsOf(fam[0]).filter(n => !/detail/i.test(fileOf(n)?.view ?? ''));
  };
  const okFamily = (f: number[]) => f.length >= 2 && f.every(isShot) && new Set(f.map(n => String(c.products?.[fileOf(n)?.product ?? -1]?.family ?? '').toLowerCase())).size === 1
    && new Set(f.map(n => fileOf(n)?.product)).size === f.length && !f.some(n => /detail/i.test(fileOf(n)?.view ?? ''));
  const gifOf = (kind: ContainerKind) => {
    const L = kind === 'gif-family' ? (okFamily(b.pics.gif ?? []) ? b.pics.gif! : familyFrames())
      : kind === 'gif-product' ? (g => g.length >= 2 || !ROW_TAKES_OWN_LIFESTYLE || b.product === undefined ? g : [...g, ...ownLife.filter(n => isLife(n) && allowed.has(n) && !opts.blocked?.has(n))])(
        [...new Set([...(b.pics.gif ?? []).filter(n => isShot(n) && fileOf(n)?.product === productOf), ...shotsOf(productOf)])])
      : [...new Set(photosFor(b.pics.photos))].filter(n => isLife(n) && allowed.has(n) && !opts.blocked?.has(n));
    // (A row's GIF leaves the product's other files to its stills: no picture twice in a row while it has others.)
    const stills = ownRow && kind === 'gif-product' ? containers.filter(x => ['product-shot', 'product-cutout', 'photo'].includes(x.kind)).length : 0;
    const most = Math.min(6, Math.max(2, L.length - stills));
    const mark = (f: number[]) => { if (ownRow) for (const n of f) here.add(n); return f; };
    for (let k = most; k >= 2; k--) for (let i = 0; i + k <= L.length; i++) {
      const f = L.slice(i, i + k), sig = [...f].sort().join('|');
      if (!opts.gifs?.has(sig)) { opts.gifs?.add(sig); return mark(f); }
    }
    return L.length >= 2 ? mark(L.slice(0, most)) : undefined;
  };
  // Each text slot's role -- and where a style has no slot for one of the block's roles, that role takes the nearest
  // slot left empty (a headline a line's or an eyebrow's, a line a paragraph's): a restyle never drops the block's words.
  const all = containers.filter(x => x.kind !== 'house' && x.kind !== 'texture');
  const roleOf = new Map<string, string>(all.filter(x => !PICS.has(x.kind)).map(x => [x.slot, natural(x.kind)] as const));
  const has = (r: string) => !!(b.text as Record<string, Words[] | undefined>)[r]?.length;
  for (const r of ['headline', 'line', 'paragraph', 'eyebrow']) {
    if (!has(r) || [...roleOf.values()].includes(r)) continue;
    const to = NEAREST[r].map(k => [...roleOf].find(([, v]) => v === k && !has(k))).find(Boolean);
    if (to) roleOf.set(to[0], r);
  }
  let callout = 0;
  for (const x of all) {
    if (PICS.has(x.kind)) {
      if (x.kind === 'logo') continue; // (the template draws the brand's logo)
      const ratio = opts.ratio?.[x.slot] ?? x.ratio;
      // (A product row's photos: its product's own when it has any; the block's listed ones are the story's, not the product's.)
      const ownOnly = ownRow && ownLife.length > 0;
      const n = x.kind === 'background-photo' ? takePhoto(ownOnly ? ownLife : photosFor(b.pics.background ?? b.pics.photos), ratio)
        : x.kind === 'photo' ? takePhoto(ownOnly ? ownLife : photosFor(b.pics.photos ?? b.pics.background), ratio)
        : x.kind === 'product-shot' || x.kind === 'product-cutout' ? takeShot(b.pics.shots)
          ?? (ownRow ? takePhoto(ownLife, ratio) : undefined) : undefined;
      if (x.kind.startsWith('gif-')) { const f = gifOf(x.kind); if (f) gif[x.slot] = f; else empty.push(x.slot); }
      else if (n !== undefined) pics[x.slot] = n; else empty.push(x.slot);
      continue;
    }
    const role = roleOf.get(x.slot) ?? natural(x.kind);
    const list = role === 'callout' ? (b.text.callouts?.[callout] ? [b.text.callouts[callout]] : undefined)
      : role === 'paragraph' ? b.text.paragraph ?? b.text.line : role === 'line' ? b.text.line ?? b.text.paragraph : b.text[role as keyof Block['text']] as Words[] | undefined;
    // (A spec's callout the brief gives no feature for: a placeholder, "[Feature 2]".)
    text[x.slot] = role === 'callout' && !list?.length && override[`callout-${callout}`] === undefined ? { shown: `[Feature ${callout + 1}]` }
      : pick(list, x.room, role === 'callout' ? `callout-${callout}` : role);
    if (role === 'callout') callout++;
  }
  return { text, pics, gif, empty };
}

/** The composition held to the contracts: what's wrong, said so it can go back to Claude. */
export function checkComposition(c0: Composition, doc: Campaign, formats?: Record<string, string>): string[] {
  // Each email's story on its own (the first's every product shown; another's -- a reminder -- may feature fewer), the
  // other assets once.
  return [...checkOne(c0, doc, formats, true),
    ...Object.entries(c0.emails ?? {}).flatMap(([id, e]) => checkOne({ blocks: e.blocks ?? [], styles: e.styles ?? {} }, doc, undefined, false).map(x => `${id}: ${x}`))];
}
function checkOne(c: Composition, doc: Campaign, formats: Record<string, string> | undefined, every: boolean): string[] {
  const out: string[] = [], lib = new Map(styleLibrary().map(s => [s.id, s]));
  const file = (n: number) => doc.files?.find(f => f.n === n);
  const life = (n: number) => /lifestyle/i.test(file(n)?.kind ?? ''), shot = (n: number) => /product/i.test(file(n)?.kind ?? '');
  const familyOf = (n: number) => { const p = file(n)?.product; return p === undefined ? '' : String(doc.products?.[p]?.family ?? doc.products?.[p]?.kind ?? '').toLowerCase(); };
  const rows = new Map<number, string>(), shown = new Set<number>();
  const usableShot = (i: number) => (doc.files ?? []).some(f => /product/i.test(f.kind) && f.product === i && !f.offCampaign && !barred(f));
  for (const b of c.blocks ?? []) {
    const s = c.styles?.[b.id];
    if (!s || !lib.has(s)) out.push(`${b.id}: style "${s}" isn't in the library`);
    else if (lib.get(s)!.kind !== effective(b, doc).kind) out.push(`${b.id}: a ${effective(b, doc).kind} block in a ${lib.get(s)!.kind} style (${s})`);
    else if (!canHold(s, effective(b, doc), doc)) out.push(`${b.id}: style ${s} can't hold its words (a box too small for them, an offer box with no offer, the same words twice)`);
    for (const n of b.pics?.background ?? []) if (!life(n)) out.push(`${b.id}: background #${n} isn't a lifestyle photo`);
    for (const n of b.pics?.photos ?? []) if (!life(n)) out.push(`${b.id}: photo #${n} isn't a lifestyle photo`);
    for (const n of b.pics?.shots ?? []) if (!shot(n)) out.push(`${b.id}: shot #${n} isn't a product shot`);
    if (b.kind === 'product-row' || b.kind === 'product-spec') {
      if (b.product === undefined) out.push(`${b.id}: a ${b.kind} with no product`);
      else if (!usableShot(b.product)) out.push(`${b.id}: product ${b.product} has no product shot the campaign may use (every one is off the campaign or not cleared) -- leave it out`);
      else { if (rows.has(b.product)) out.push(`${b.id}: product ${b.product} already has ${rows.get(b.product)}`); rows.set(b.product, b.id); shown.add(b.product); }
      for (const n of [...(b.pics?.shots ?? []), ...(b.pics?.gif ?? [])]) if (file(n)?.product !== b.product) out.push(`${b.id}: #${n} is product ${file(n)?.product}'s, not ${b.product}'s`);
    }
    if (b.kind === 'product-grid') for (const i of b.products ?? []) shown.add(i);
    if (b.kind === 'header' && b.pics?.gif?.length) {
      const g = b.pics.gif;
      if (g.some(n => !shot(n)) || new Set(g.map(familyOf)).size > 1 || g.some(n => /detail/i.test(file(n)?.view ?? ''))) out.push(`${b.id}: a header GIF is one family's main shots`);
    }
    for (const [role, list] of Object.entries(b.text ?? {})) for (const w of (list as Words[]) ?? []) {
      if (typeof w === 'string') { const r = resolve(doc, w); if (r.bad) out.push(`${b.id} ${role}: ${r.bad}`); }
      else if (!w.from) out.push(`${b.id} ${role}: Claude's version "${w.text.slice(0, 30)}" doesn't say what it's from`);
      else if (/^(offer|legal)/.test(role) || /legal|terms|code/i.test(doc.copy?.[Number(w.from.match(/^c(\d+)/)?.[1] ?? -1)]?.what ?? '')) out.push(`${b.id} ${role}: an offer or legal line is never rewritten`);
    }
  }
  // (Every product the campaign may show -- one with no usable shot isn't owed a place.)
  const missing = (doc.products ?? []).map((_, i) => i).filter(i => !shown.has(i) && usableShot(i));
  if (every && missing.length) out.push(`products ${missing.join(', ')} aren't in any block`);
  // Every other asset: a design of its own type, pictures of the kind each takes (a product's its own), words the
  // brief's or Claude's own versions of them (an offer or a legal line only verbatim).
  for (const [id, a] of Object.entries(c.assets ?? {})) {
    const format = formats?.[id];
    if (!format) { out.push(`asset ${id}: not one of the campaign's assets`); continue; }
    if (!designsOf(format).some(d => d.id === a.design)) out.push(`asset ${id}: "${a.design}" isn't a ${format} design (${designsOf(format).map(d => d.id).join(', ')})`);
    for (const n of [...(a.pics?.background ?? []), ...(a.pics?.photos ?? [])]) if (!life(n)) out.push(`asset ${id}: #${n} isn't a lifestyle photo`);
    for (const n of a.pics?.shots ?? []) { if (!shot(n)) out.push(`asset ${id}: #${n} isn't a product shot`);
      else if (a.product !== undefined && a.product !== null && file(n)?.product !== a.product) out.push(`asset ${id}: #${n} is product ${file(n)?.product}'s, not ${a.product}'s`); }
    for (const [role, list] of Object.entries(a.text ?? {})) for (const w of (list as Words[]) ?? []) {
      if (typeof w === 'string') { const r = resolve(doc, w); if (r.bad) out.push(`asset ${id} ${role}: ${r.bad}`); }
      else if (!w.from) out.push(`asset ${id} ${role}: Claude's version "${w.text.slice(0, 30)}" doesn't say what it's from`);
      else if (/^(offer|legal)/.test(role)) out.push(`asset ${id} ${role}: an offer or legal line is never rewritten`);
    }
  }
  return out;
}

const nz = (x: string) => x.toLowerCase().replace(/[™®©]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Whether words are some email board's own sample copy (any design's), whatever the campaign. */
let boards_: string | undefined;
/** (A board's brand name stands as "*": a board's sentence with the campaign's brand written over its own is still the board's.) */
const starred = (x: string, brand = '') => nz(x.replace(BRANDS, ' * ').replace(brand ? new RegExp(`\\b${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'ig') : /$^/, ' * '));
function isBoardWords(words: string, brand = ''): boolean {
  boards_ ??= ` ${[...new Set(DESIGNS.filter(d => d.format === 'email-body' || d.format === 'email-section')
    .flatMap(d => cdpSections(d.format === 'email-section' ? `section:${d.id}` : d.id).flatMap(s => (s.texts ?? []).map(t => starred(t.chars ?? '')))).filter(k => k.length >= 4))].join(' | ')} `;
  const k = starred(words, brand);
  return k.length >= 4 && boards_.includes(` ${k} `);
}

/** The brief product a hand-made row shows (its SKU, else its name), as an index in the campaign's products: by the SKU or
 *  the whole name, else by the name alone where the row says no gender (the first such). A men's and a women's are two. */
export function rowProductIndex(c: Campaign, product?: string): number {
  if (!product) return -1;
  const ps = c.products ?? [], key = nz(product), brand = String(c.brand?.name ?? '');
  const exact = ps.findIndex(x => (x.sku && x.sku === product) || nz(x.name ?? '') === key);
  if (exact >= 0) return exact;
  const core = nameCore(product, brand), gender = (t: string) => /\bwomen'?s?\b/i.test(t) ? 'w' : /\bmen'?s?\b/i.test(t) ? 'm' : '';
  const same = ps.map((x, i) => ({ i, x })).filter(o => nameCore(o.x.name ?? '', brand) === core);
  return (same.find(o => gender(o.x.name ?? '') === gender(product)) ?? (gender(product) ? undefined : same[0]))?.i ?? -1;
}

/** A section the designer added that carries nothing of this campaign: no words of the brief's (the board's emptied) and no
 *  picture of the campaign's in any of its picture slots -- only another brand's board art ("Shop All POC", the helmet
 *  spec). Its indexes in the parts, to hide; the designer can turn it back on. */
function hollowSections(sheet: Sheet, emailId: string, parts: EmailPart[], words: Record<string, string>, blockIds: Set<string>, assign: Record<string, string>, gifAssign: Record<string, string[]>): Set<number> {
  const out = new Set<number>();
  parts.forEach((p, i) => {
    if (p.off || blockIds.has(p.key) || !p.key || ['nav', 'footer', 'notes', 'strip'].includes(cdpSectionOf(p)?.kind ?? '')) return;
    const slots = pictureSlots(p); if (!slots.length) return;
    const at = p.key ? `${emailId}~${p.key}` : emailId;
    // (A spec's arrows and callouts with no callout of the brief's to point out: nothing to show.)
    if (describeSection(p).role === 'product-spec' && !textRolesOf(p).some(r => r.role === 'callout' && (words[`${at}/${r.field}`] ?? r.chars).trim() && !houseWords((words[`${at}/${r.field}`] ?? r.chars).trim()))) { out.add(i); return; }
    const said = (cdpSectionOf(p)?.texts ?? []).some(t => { const w = (words[`${at}/${t.field}`] ?? t.chars).trim(); return !!w && !houseWords(w); });
    const own = slots.some(sl => assign[`${at}/${sl.id}`] || gifAssign[`${at}/${sl.id}`]?.length);
    // (Its words all emptied -- a bar with no label, a title with none -- is nothing to show, pictures or not.)
    if (!said && (!own || (cdpSectionOf(p)?.texts?.length ?? 0) > 0)) out.add(i);
  });
  return out;
}

/** An email has one closer: a Button section right after a banner or section that already has its button ("Shop All POC" and
 *  then "SHOP ALL") is the second -- its index in the parts, to hide (the designer can turn it back on). Product rows, grids,
 *  copy and the hero have buttons of their own that are not the closer. */
function extraCloser(sheet: Sheet, emailId: string, parts: EmailPart[], words: Record<string, string>): number {
  const tail = parts.map((p, i) => ({ p, i })).filter(x => !x.p.off && !['notes', 'nav', 'footer'].includes(cdpSectionOf(x.p)?.kind ?? ''));
  const last = tail[tail.length - 1], prev = tail[tail.length - 2];
  if (!last || !prev || describeSection(last.p).role !== 'button' || !['banner', 'sale-banner', 'split-banner', 'product-spec', 'button', 'section'].includes(describeSection(prev.p).role)) return -1;
  const at = (p: EmailPart) => p.key ? `${emailId}~${p.key}` : emailId;
  const shows = (p: EmailPart) => textRolesOf(p).some(r => r.role === 'button' && (words[`${at(p)}/${r.field}`] ?? sheet.edits?.text?.[`${at(p)}/${r.field}`] ?? r.chars).trim());
  return shows(prev.p) ? last.i : -1;
}

/** The designer's own sections of an email (not the composition's blocks) with words that are another campaign's: the board's
 *  sample copy nothing of the campaign's was written over ("SHOP THE ARCUS HELMET", a spec's callouts), or words already
 *  written there that are some board's and not the brief's (a restyle once carried them, a brand's name swapped in a
 *  sentence). They are emptied, the house's labels staying -- except a product row's line, which is its product's own line
 *  from the brief. By text key. */
export function foreignEdits(sheet: Sheet, email: Sheet['assets'][number], blockIds: Set<string>, fresh = false, done: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  if (fresh) return out;
  const c = sheet.layout?.campaign, brand = String(c?.brand?.name ?? sheet.content?.brand ?? ''), corpus = ` ${nz(JSON.stringify([sheet.brief?.text, c, sheet.content]))} `;
  for (const p of email.parts ?? []) {
    if (blockIds.has(p.key) || ['nav', 'footer', 'notes', 'strip'].includes(cdpSectionOf(p)?.kind ?? '')) continue;
    const at = p.key ? `${email.id}~${p.key}` : email.id;
    // (A product row named for a product of the brief: that product's own line.)
    const core = c ? nameCore(p.product ?? '', brand) : '', at_ = c && core && cdpGroupOf(p) === 'row'
      ? (c.products ?? []).findIndex(x => { const k = nameCore(x.name ?? '', brand); return !!k && (k.includes(core) || core.includes(k)); }) : -1;
    const own = c && at_ >= 0 ? fitTo(c, { id: 'own', kind: 'product-row', product: at_, text: { headline: [`p${at_}.name`], line: [`p${at_}.line`] }, pics: {} },
      containersOf(p).filter(x => x.kind === 'product-line'), new Set<number>()).text : undefined;
    for (const t of cdpSectionOf(p)?.texts ?? []) { const k = `${at}/${t.field}`, was = sheet.edits?.text?.[k];
      if (done[k] !== undefined) continue;
      const bad = was === undefined ? !!t.chars.trim() && !houseWords(t.chars) : !!was.trim() && !houseWords(was) && isBoardWords(was, brand) && !corpus.includes(` ${nz(was)} `);
      // (A button holding another campaign's words keeps its button, with the house's label.)
      if (bad) out[k] = own?.[t.field]?.shown ?? (t.role === 'cta' || isButtonField(t.field) ? 'Shop Now' : '');
      else if (own?.[t.field] && !was?.trim() && own[t.field].shown) out[k] = own[t.field].shown;
    }
  }
  return out;
}

/** A session as opened: an email with a composed block in a style that can't show it, another campaign's words in the
 *  designer's own sections, or two closers is put right (the same rules as composing it again). */
export async function repairLoaded(sheet: Sheet, library: () => Promise<UserMedia[]>): Promise<Sheet> {
  if (sheet.templateId !== 'cdp_campaigns') return sheet;
  let out = sheet;
  for (const e of sheet.assets.filter(a => a.format === 'email-body')) {
    const story = storyOf(out, e.id);
    if (story && (e.parts ?? []).some(p => p.key && !p.off && !styleFits(out, e.id, p.key, `${p.design}:${p.section}`)))
      // (As the Design picker does: the guide's corrections held again after the rebuild -- words the user put back to the
      // brief's original, or typed, stay as they are.)
      { const before = out; out = applyGuide(applyComposition(out, await library().catch(() => [] as UserMedia[]), { styles: { ...story.styles }, asset: e.id }), before); }
    const email = out.assets.find(a => a.id === e.id)!, fix = foreignEdits(out, email, new Set((story?.blocks ?? []).map(b => b.id)));
    if (Object.keys(fix).length) out = { ...out, edits: { ...out.edits, text: { ...out.edits.text, ...fix } } };
    const list0 = out.assets.find(a => a.id === e.id)?.parts ?? [], hollow = hollowSections(out, e.id, list0, out.edits?.text ?? {}, new Set((story?.blocks ?? []).map(b => b.id)), out.assign ?? {}, out.gifAssign ?? {});
    const parts = list0.map((p, j) => hollow.has(j) ? { ...p, off: true as const } : p), dup = extraCloser(out, e.id, parts, {});
    const next = dup >= 0 ? parts.map((p, j) => j === dup ? { ...p, off: true as const } : p) : parts;
    if (hollow.size || dup >= 0) out = { ...out, assets: out.assets.map(a => a.id === e.id ? { ...a, parts: next } : a) };
  }
  return out;
}

/** The composition in the session's email, in the design picked (each block in that design's style) or in the styles
 *  given (one section restyled). The email's earlier fill is cleared; words typed by hand into a block's role follow it. */
export function applyComposition(sheet: Sheet, library: UserMedia[], opts: { design?: string; styles?: Record<string, string>; fresh?: boolean; asset?: string } = {}): Sheet {
  const layout = sheet.layout, comp0 = layout?.composition, emails = sheet.assets.filter(a => a.format === 'email-body');
  const email = (opts.asset ? emails.find(a => a.id === opts.asset) : undefined) ?? emails[0];
  if (!layout || !comp0 || !email) return sheet;
  // (The campaign's first email's story is the composition's own; another's, under its emails. Its words typed and its
  // pictures done by hand are kept by block -- the first's by the block's id, another's under its email's.)
  const first = email.id === emails[0].id, story: Story | undefined = first ? comp0 : comp0.emails?.[email.id];
  if (!story) return sheet;
  const keyOf = (b: string) => first ? b : `${email.id}#${b}`;
  const design = opts.design ?? email.variant ?? 'design-1';
  const blocks = story.blocks.map(b => effective(b, layout.campaign));
  const given = opts.styles ?? (opts.design ? stylesFor(design, story.blocks, story.styles ?? {}, layout.campaign) : story.styles ?? {});
  // (A block's style must be one that can show its words: a stored or given style that can't -- a promo's boxes for a
  // product's story -- is replaced by one that can: this design's first of its kind, else any design's. A block with no
  // style, or none that fits at all, is left out rather than break the email.)
  // (On the first pass -- the plan's styles -- a product row also in a style its product's genders want; a style given
  // by a restyle, the user's, stays.)
  const lib = styleLibrary(), styles: Record<string, string> = { ...given };
  for (const b of blocks) {
    const now = lib.find(x => x.id === styles[b.id]), b0 = story.blocks.find(x => x.id === b.id) ?? b;
    const right = (id: string) => !opts.fresh || rowStyleFits(id, b0, layout.campaign);
    const any = lib.filter(x => x.kind === b.kind && canHold(x.id, b, layout.campaign)), good = any.filter(x => right(x.id)), fits = good.length ? good : any;
    if (now && now.kind === b.kind && canHold(now.id, b, layout.campaign) && (right(now.id) || !good.length)) continue;
    const s = fits.find(x => x.design === design) ?? fits[0];
    if (s) styles[b.id] = s.id; else delete styles[b.id];
  }
  const comp = { ...comp0, blocks: blocks.filter(b => styles[b.id]), styles };
  const files = docFiles(sheet, library);
  // What it replaces: laid out for the first time (Create: the rules' sections still there), everything of the email's;
  // after that, its story's blocks' own content only -- a section the designer added keeps its words and pictures.
  const blockIds = new Set(story.blocks.map(b => b.id));
  const fresh = !!opts.fresh || !(email.parts ?? []).some(p => blockIds.has(p.key));
  const mine = fresh ? (k: string) => k === email.id || k.startsWith(`${email.id}/`) || k.startsWith(`${email.id}~`)
    : (k: string) => { const m = k.match(/^[^~]+~([^/]+)\//); return !!m && k.startsWith(`${email.id}~`) && blockIds.has(m[1]); };
  const strip = <T,>(o: Record<string, T> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => !mine(k)));
  // Words typed by hand (the shown text differs from what the composition put there): kept with the block, by role.
  const overrides: Record<string, Record<string, string>> = JSON.parse(JSON.stringify(layout.overrides ?? {}));
  for (const b of comp.blocks) {
    const was = (email.parts ?? []).find(p => p.key === b.id); if (!was) continue;
    let callout = 0;
    for (const x of containersOf(was)) {
      if (x.kind === 'house' || PICS.has(x.kind)) continue;
      const key = `${email.id}~${b.id}/${x.slot}`, now = sheet.edits?.text?.[key], put = sheet.fillText?.[key];
      const role = x.kind === 'product-name' ? 'headline' : x.kind === 'product-line' ? 'line' : x.kind === 'callout' ? `callout-${callout++}` : x.kind;
      // (Claude's fit of the line isn't typing: the line goes into the new style from the brief's words, fitted there --
      // a fit kept as "typed" froze a product's name shortened through every later restyle.)
      const fitted = sheet.aiFit?.[key], claude = !!fitted && !fitted.declined && fitted.text === now;
      if (now !== undefined && put !== undefined && now !== put && !claude) (overrides[keyOf(b.id)] ??= {})[role] = now;
    }
  }
  // (And pictures done by hand, by block: they follow it into the style it's given.)
  const hand: NonNullable<NonNullable<Sheet['layout']>['hand']> = { ...(layout.hand ?? {}) };
  for (const b of comp.blocks) { const was = (email.parts ?? []).find(p => p.key === b.id); if (was) hand[keyOf(b.id)] = handRead(sheet, `${email.id}~${b.id}`, containersOf(was), layout.hand?.[keyOf(b.id)]); }
  const own = cdpOwnParts(design), kind = (p: EmailPart) => cdpSectionOf(p)?.kind ?? '';
  // (The photos the campaign's other assets show: the email keeps clear of them while it has others.)
  const numOf = new Map(files.map((m, i) => [m.id, i] as const));
  // (Never a photo another type of asset shows -- none yet on a fresh plan, the whole campaign laid out again: the email
  // first. Its headers may repeat one another across designs.)
  const used = new Set<number>(), gifs = new Set<string>(), hero = leadOf(comp);
  const owners = ownersOf(sheet, library, email.id);
  const blocked = new Set<number>(opts.fresh ? [] : [...owners].filter(([, o]) => o.some(x => x.family !== 'email')).map(([n]) => n));
  // (Another email's photos: only once this one has no new photo left.)
  const family = new Set<number>([...owners].filter(([, o]) => o.some(x => x.family === 'email')).map(([n]) => n));
  // (Each block keeps the photos it showed -- a design switch restyles, it doesn't reshuffle.)
  const before = (id: string) => Object.entries(sheet.assign ?? {}).filter(([k]) => k.startsWith(`${id}/`)).map(([, v]) => numOf.get(v)).filter((n): n is number => n !== undefined);
  const text: Record<string, string> = {}, fillText: Record<string, string> = {}, briefText: Record<string, string> = {};
  // Claude's version shown where it differs from the brief's own words: the Copy panel's two versions, a click apart.
  const aiFit: NonNullable<Sheet['aiFit']> = {};
  const assign: Record<string, string> = {}, gif: Record<string, string[]> = {};
  const pic: NonNullable<Sheet['edits']>['pic'] = {}, handGif: Record<string, NonNullable<HandPic['gif']>> = {};
  // (A product block whose product has no picture the campaign may use is off: never a product row with no product.)
  const usable = (i?: number) => i !== undefined && (layout.campaign.files ?? []).some(f => (/product/i.test(f.kind) || (ROW_TAKES_OWN_LIFESTYLE && /lifestyle/i.test(f.kind))) && f.product === i && !f.offCampaign
    && !barred(f));
  const removed = new Set(layout.removed ?? []);
  // A product has one row in an email: a block for a product the email already shows a row of (one the designer added, or an
  // earlier block's) is kept hidden, not added again -- not merged, which would write over the designer's own row. The same
  // product, by its SKU or its whole name: a men's and a women's, or another colourway, is another product.
  const shownRows = new Set((email.parts ?? []).filter(p => !p.off && p.product && !blockIds.has(p.key)).map(p => rowProductIndex(layout.campaign, p.product)).filter(i => i >= 0));
  const body: EmailPart[] = comp.blocks.filter(b => !removed.has(keyOf(b.id))).map(b => {
    const isRow = b.kind === 'product-row' || b.kind === 'product-spec', dup = isRow && b.product !== undefined && shownRows.has(b.product);
    if (isRow && b.product !== undefined && !dup && usable(b.product)) shownRows.add(b.product);
    const p: EmailPart = { ...partOf(styles[b.id]), key: b.id, ...(isRow && (dup || !usable(b.product)) ? { off: true as const, auto: true as const } : {}) }, id = `${email.id}~${b.id}`;
    const f = fitTo(layout.campaign, b, containersOf(partOf(styles[b.id])), used, overrides[keyOf(b.id)], { blocked, family, gifs, hero, keep: opts.fresh ? [] : before(id), spareLandscape: true });
    // (A header's button the brief's call to action, a product row's two a pair that reads together -- not the plan's "Shop Now".)
    const buttons = containersOf(partOf(styles[b.id])).filter(x => x.kind === 'button').map(x => x.slot), said = blockButtons(sheet, b, buttonsIn(partOf(styles[b.id])));
    if (said) buttons.forEach((slot, i) => { f.text[slot] = { shown: said[i] ?? said[0] }; });
    for (const [slot, t] of Object.entries(f.text)) { const k = `${id}/${slot}`; text[k] = t.shown; fillText[k] = t.shown;
      if (t.brief) briefText[k] = t.brief;
      if (t.claude && t.brief && t.brief !== t.shown) aiFit[k] = { from: t.brief, text: t.shown, design, reworded: true }; }
    for (const [slot, n] of Object.entries(f.pics)) if (files[n]) assign[`${id}/${slot}`] = files[n].id;
    for (const [slot, ns] of Object.entries(f.gif)) gif[`${id}/${slot}`] = ns.map(n => files[n]?.id).filter((x): x is string => !!x);
    for (const slot of f.empty) if (cdpDesign(p.design)?.slots?.some(s => s.id === slot && s.kind === 'picture')) pic[`${id}/${slot}`] = { x: 50, y: 50, scale: 1, brightness: 1, contrast: 1, saturate: 1, hidden: true };
    const h = handPut(id, containersOf(partOf(styles[b.id])), hand[keyOf(b.id)]);
    Object.assign(pic, h.pic); Object.assign(handGif, h.gif);
    return p;
  });
  Object.assign(text, foreignEdits(sheet, email, blockIds, fresh, text));
  const closerOff = (list0: EmailPart[]) => {
    const words = { ...sheet.edits?.text, ...text }, hollow = hollowSections(sheet, email.id, list0, words, blockIds, { ...sheet.assign, ...assign }, { ...sheet.gifAssign, ...gif });
    const list = list0.map((p, j) => hollow.has(j) ? { ...p, off: true as const } : p), i = extraCloser(sheet, email.id, list, words);
    return i < 0 ? list : list.map((p, j) => j === i ? { ...p, off: true as const } : p); };
  return { ...sheet, updatedAt: new Date().toISOString(),
    layout: { ...layout, composition: first ? { ...comp0, styles } : { ...comp0, emails: { ...comp0.emails, [email.id]: { ...story, styles } } },
      overrides, briefText, hand },
    // (Its subject line and preview: the brief's own, verbatim, where it gives them -- else what it had.)
    assets: sheet.assets.map(x => x.id === email.id ? { ...x, variant: design, parts: closerOff(arrange(fresh ? undefined : email.parts, body, own)),
      copy: { ...x.copy, ...(lineOf(layout.campaign, /^subject/i) ? { subject: lineOf(layout.campaign, /^subject/i) } : {}), ...(lineOf(layout.campaign, /^(preview|pre-?header)/i) ? { preview: lineOf(layout.campaign, /^(preview|pre-?header)/i) } : {}) } } : x),
    edits: { ...sheet.edits, text: { ...strip(sheet.edits?.text), ...text }, pic: { ...strip(sheet.edits?.pic), ...pic }, gif: { ...strip(sheet.edits?.gif), ...handGif } },
    assign: { ...strip(sheet.assign), ...assign }, gifAssign: { ...strip(sheet.gifAssign), ...gif },
    fillText: { ...strip(sheet.fillText), ...fillText }, aiFit: { ...strip(sheet.aiFit), ...aiFit } };
}

export { pictureSlots };

/** An asset's content (the composition's) in a design of its own type -- the one picked, else the one Claude recommends:
 *  its words by role into the design's text containers, its pictures by kind, a container it has nothing for left as
 *  the template's own (a logo, a texture) or empty. The paid sizes share one content (their 1x1's when they have none).
 *  No call. */
export function applyAssetContent(sheet: Sheet, library: UserMedia[], assetId: string, design?: string, plan?: Plan, newLeft?: { n: number }, spareLandscape?: boolean): Sheet {
  // (A campaign laid out afresh -- a plan given -- carries none of the asset's earlier photos: only what this plan gave it.)
  const comp = sheet.layout?.composition, a = sheet.assets.find(x => x.id === assetId);
  if (!comp?.assets || !a || !sheet.layout) return sheet;
  const paid = PAID_SIZES.has(a.format), content = comp.assets[assetId]
    ?? (paid ? Object.entries(comp.assets).find(([id]) => PAID_SIZES.has(sheet.assets.find(x => x.id === id)?.format ?? '') && paidRoot(id) === paidRoot(assetId))?.[1] : undefined);
  if (!content) return sheet;
  const designs = designsOf(a.format), pickId = design ?? content.design;
  let d = designs.find(x => x.id === pickId) ?? designs.find(x => x.id === content.design) ?? designs[0];
  if (!d) return sheet;
  const root = CODED[a.format]?.root(a.id, a.format) ?? a.id;
  let containers = d.parts.flatMap(p => containersOf(p));
  // (An asset is the campaign's own -- a banner for the brand or its product -- not an email's header.)
  const block: Block = { id: assetId, kind: 'banner', product: content.product ?? undefined, text: content.text ?? {}, pics: content.pics ?? {} };
  const files = docFiles(sheet, library);
  const mine = (k: string) => k.startsWith(`${root}/`);
  const numOf = new Map(files.map((m, i) => [m.id, i] as const));
  // The photos the campaign shows: another type's never; another creative's of its own type (another story) only once
  // no new one is left; its own -- and a mobile size its desktop's, the same creative -- kept.
  const family = familyOf(a.format), me = creativeOf(a);
  const owners = plan ?? ownersOf(sheet, library, root);
  const others = (o: Owner[]) => o.filter(x => x.creative !== me);
  const blocked = new Set([...owners].filter(([, o]) => others(o).some(x => x.family !== family)).map(([n]) => n));
  // (A photo two creatives of a type show stays with the one that had it first: the later one gives it up.)
  const family_ = new Set([...owners].filter(([, o]) => o[0]?.creative !== me && others(o).some(x => x.family === family)).map(([n]) => n));
  const used = new Set([...owners].filter(([, o]) => others(o).length).map(([n]) => n));
  // (A mobile size takes its desktop's photos; the 4:3 homepage card its 2:1's.)
  const desk = /-mobile$/.test(a.format) ? sheet.assets.find(x => x.format === a.format.replace(/-mobile$/, '-desktop') && creativeOf(x) === me)
    : a.format === 'hp-card-4x3' ? sheet.assets.find(x => x.format === 'hp-card' && creativeOf(x) === me) : undefined;
  const lifeOf = (r: string) => Object.entries(sheet.assign ?? {}).filter(([k]) => k.startsWith(`${r}/`)).map(([, v]) => numOf.get(v)).filter((n): n is number => n !== undefined);
  const keep = [...(desk ? lifeOf(CODED[desk.format]?.root(desk.id, desk.format) ?? desk.id) : []),
    ...(plan ? [...plan].filter(([, o]) => o.some(x => x.creative === me)).map(([n]) => n) : lifeOf(root))];
  const fitIn = (cs: typeof containers) => fitTo(sheet.layout!.campaign, block, cs, new Set(used), sheet.layout!.overrides?.[assetId] ?? {},
    { use: USE[a.format], blocked, family: family_, keep, newLeft: newLeft && { ...newLeft }, ratio: slotRatios(a, cs), hero: content.product ?? leadOf(comp), spareLandscape });
  let f = fitIn(containers);
  // (Laid out afresh, a creative left only a photo another of its type shows -- the brief out of photos -- takes its
  // type's design without one where there is one (a category card on Sandstone) rather than repeat it.)
  const photoLess = designs.find(x => !x.parts.flatMap(p => containersOf(p)).some(c => /photo/.test(c.kind)));
  if (plan && !design && photoLess && photoLess !== d && Object.values(f.pics).some(n => family_.has(n))) {
    d = photoLess; containers = d.parts.flatMap(p => containersOf(p)); f = fitIn(containers);
  }
  if (plan) {
    // (Its photos as it now shows them: one it showed before and dropped is free again; one it keeps keeps its place.)
    const picked = new Set(Object.values(f.pics));
    for (const [n, o] of [...plan]) { const r = o.filter(x => x.asset !== a.id || picked.has(n)); if (r.length) plan.set(n, r); else plan.delete(n); }
    for (const n of picked) if (!(plan.get(n) ?? []).some(x => x.asset === a.id)) plan.set(n, [...(plan.get(n) ?? []), { creative: me, family, asset: a.id }]);
  }
  const strip = <T,>(o: Record<string, T> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => !mine(k)));
  // (Pictures done by hand follow the asset into the design picked; its earlier design's slots are read for them.)
  const was = designsOf(a.format).find(x => x.id === a.variant), hand = { ...(sheet.layout.hand ?? {}) };
  if (was) hand[assetId] = handRead(sheet, root, was.parts.flatMap(p => containersOf(p)), sheet.layout.hand?.[assetId]);
  const h = handPut(root, containers, hand[assetId]);
  const text: Record<string, string> = {}, aiFit: NonNullable<Sheet['aiFit']> = {}, assign: Record<string, string> = {}, gif: Record<string, string[]> = {};
  for (const [slot, t] of Object.entries(f.text)) { text[`${root}/${slot}`] = t.shown; if (t.claude && t.brief && t.brief !== t.shown) aiFit[`${root}/${slot}`] = { from: t.brief, text: t.shown, design: d.id, reworded: true }; }
  for (const [slot, n] of Object.entries(f.pics)) if (files[n]) assign[`${root}/${slot}`] = files[n].id;
  for (const [slot, ns] of Object.entries(f.gif)) gif[`${root}/${slot}`] = ns.map(n => files[n]?.id).filter((x): x is string => !!x);
  // (A story's link sticker: the brief's words for it, else "Shop Now" -- never another part's button: storyButton.)
  const stickerSlot = a.format === 'paid-social-story' && sheet.content ? containers.find(c => c.kind === 'button')?.slot : undefined;
  if (stickerSlot) {
    const words = storyButton(sheet.brief.text, sheet.content!, sheet.assets.filter(x => x.format === 'paid-social-story').findIndex(x => x.id === a.id));
    f.text[stickerSlot] = { shown: words };
    text[`${root}/${stickerSlot}`] = words; delete aiFit[`${root}/${stickerSlot}`];
  }
  // (The coded templates read their words from the asset's copy too: its headline, its line, its button.)
  const said = (kind: string) => { const x = containers.find(c => c.kind === kind); return x ? f.text[x.slot]?.shown : undefined; };
  const copy = { ...a.copy, ...(said('headline') !== undefined ? { title: said('headline') } : {}),
    ...((said('line') ?? said('paragraph')) !== undefined ? { body: said('line') ?? said('paragraph') } : {}), ...(said('button') ? { cta: said('button') } : {}) };
  const same = (x: typeof a) => x.id === a.id || (paid && PAID_SIZES.has(x.format) && paidRoot(x.id) === paidRoot(a.id));
  return { ...sheet, updatedAt: new Date().toISOString(),
    assets: sheet.assets.map(x => same(x) ? { ...x, copy, variant: x.id === a.id ? d.id : x.variant } : x),
    layout: { ...sheet.layout, hand },
    edits: { ...sheet.edits, text: { ...strip(sheet.edits?.text), ...text }, pic: { ...strip(sheet.edits?.pic), ...h.pic }, gif: { ...strip(sheet.edits?.gif), ...h.gif } },
    assign: { ...strip(sheet.assign), ...assign }, gifAssign: { ...strip(sheet.gifAssign), ...gif }, aiFit: { ...strip(sheet.aiFit), ...aiFit } };
}

/** What each asset type's photos are for, in the words the campaign's document uses for what a photo is good for. */
const USE: Record<string, RegExp> = {
  'hp-card': /homepage|hp card|header|banner/i, 'hp-card-4x3': /homepage|hp card|header|banner/i, 'brand-billboard': /billboard|brand page|LP|banner/i,
  'cplp-callout': /brand page|card|LP|banner/i, 'cplp-callout-mobile': /brand page|card|LP|banner/i, 'cplp-card': /brand page|card|category/i,
  'lp-desktop': /LP|landing|brand page|banner/i, 'lp-mobile': /LP|landing|brand page|banner/i,
  'plp-card-desktop': /PLP|card/i, 'plp-card-mobile': /PLP|card/i,
  'paid-social-story': /story|vertical/i, 'paid-social-1x1': /social|square|paid/i, 'paid-social-4x5': /social|portrait|paid/i, 'paid-social-9x16': /social|story|vertical/i,
};

/** Which creative and type each placed photo is on. */
type Owner = { creative: string; family: string; asset?: string };
type Plan = Map<number, Owner[]>;
/** The order the campaign's assets are given photos: the ones seen first and most first. */
const PRIORITY = ['hp-card', 'hp-card-4x3', 'lp-desktop', 'plp-card-desktop', 'brand-billboard', 'paid-social-story', 'paid-social-1x1', 'paid-social-4x5', 'paid-social-9x16',
  'cplp-callout', 'cplp-callout-mobile', 'cplp-card', 'lp-mobile', 'plp-card-mobile'];

/** Every asset's content in its recommended design (the email aside: applyComposition) -- one photo plan for the
 *  campaign: the email's photos first (already placed); then every creative its one photo, a new one each while the
 *  brief has them, before any creative takes a second; then the rest. */
export function applyAllAssets(sheet: Sheet, library: UserMedia[]): Sheet {
  const plan: Plan = new Map([...ownersOf(sheet, library)].map(([n, o]) => [n, o.filter(x => x.family === 'email')] as const).filter(([, o]) => o.length));
  const rest = sheet.assets.filter(a => a.format !== 'email-body')
    .sort((x, y) => (PRIORITY.indexOf(x.format) + 1 || 99) - (PRIORITY.indexOf(y.format) + 1 || 99));
  // (Who gets a photo first goes by the order above; which photo, by shape: while wide slots -- a 3:1 card -- are still
  // to come and the brief's landscape photos are few, the others take theirs from the rest.)
  const doc = sheet.layout?.campaign, wide = (a: Sheet['assets'][number]) => widest(sheet, a) >= 2;
  const landscapes = (doc?.files ?? []).filter(f => /lifestyle/i.test(f.kind) && f.orientation === 'landscape').map(f => f.n);
  // Three rounds: a photo for each type of asset (the one creative of a type -- the paid ad -- can't borrow another
  // type's); then one for each further creative of a type (the second and third story); then what's left -- so a brief
  // short of photos only ever has creatives of one type share, never a slot left empty.
  const firsts = rest.filter((a, i) => rest.findIndex(x => familyOf(x.format) === familyOf(a.format)) === i);
  // (And before them, the wide slots -- widest first -- take the brief's landscape photos: a 3:1 card cropped out of a
  // square is no picture; a creative of the same type shares one before a wide slot gets the wrong shape.)
  const wideFirst = rest.filter(wide).sort((x, y) => widest(sheet, y) - widest(sheet, x))
    .filter((a, i, all) => all.findIndex(x => familyOf(x.format) === familyOf(a.format)) === i);
  // (In the last round, the photos still free go first to creatives with others of their type -- the second story's
  // second slot -- since without one they'd show a sibling's photo; a creative alone of its type -- the LP -- can only
  // show its own again.)
  const siblings = (a: Sheet['assets'][number]) => new Set(rest.filter(x => familyOf(x.format) === familyOf(a.format)).map(creativeOf)).size > 1;
  const last = [...rest.filter(siblings), ...rest.filter(a => !siblings(a))];
  const rounds: [Sheet['assets'], boolean][] = [[wideFirst, true], [firsts, true], [rest.filter(a => !firsts.includes(a)), true], [last, false]];
  let out = sheet;
  for (const [list, limited] of rounds) list.forEach(a => {
    const later = rest.slice(rest.indexOf(a) + 1).filter(wide).length, free = landscapes.filter(n => !plan.has(n)).length;
    // (A limited round gives a new photo only to a creative that has none yet.)
    const served = [...plan.values()].some(o => o.some(x => x.creative === creativeOf(a)));
    out = applyAssetContent(out, library, a.id, undefined, plan, limited ? { n: served ? 0 : 1 } : undefined, !wide(a) && free <= later);
  });
  return out;
}

/** Each photo slot's width over height: the template's reading where it gives it; a coded template's its asset's shape
 *  (a brand-page callout's picture beside or over its panel; a framed photo inside its margins). */
function slotRatios(a: Sheet['assets'][number], containers: ReturnType<typeof containersOf>): Record<string, number> {
  const R = a.size[0] / a.size[1];
  return Object.fromEntries(containers.filter(x => /photo|shot|cutout/.test(x.kind)).map(x => [x.slot, x.ratio ?? (a.format === 'cplp-callout' && x.slot === 'image/photo' ? 12 / 7
    : a.format === 'cplp-callout-mobile' && x.slot === 'image/photo' ? a.size[0] / 270 : x.slot === 'frame/photo' ? R * 0.95 : R)]));
}
/** How wide an asset's widest photo slot is, in its design (the composition's). */
function widest(sheet: Sheet, a: Sheet['assets'][number]): number {
  const content = sheet.layout?.composition?.assets?.[a.id], ds = designsOf(a.format), d = ds.find(x => x.id === (a.variant !== 'base' ? a.variant : content?.design)) ?? ds.find(x => x.id === content?.design) ?? ds[0];
  const cs = (d?.parts ?? []).flatMap(p => containersOf(p)).filter(x => x.kind === 'background-photo' || x.kind === 'photo');
  return Math.max(0, ...Object.values(slotRatios(a, cs)));
}

/** The brief's own line of a kind (its subject, its preview): the first the document lists. */
const lineOf = (c: Campaign, what: RegExp) => (c.copy ?? []).find(x => what.test(x.what.trim()))?.text;

/** The creative an asset is: the paid ad's sizes one, the LP's and the PLP card's desktop and mobile one, else its own. */
function creativeOf(a: Sheet['assets'][number]): string {
  return PAID_SIZES.has(a.format) ? paidRoot(a.id) : HP_SIZES.has(a.format) ? `hp|${a.id.split('/').slice(1).join('/')}` : /-(desktop|mobile)$/.test(a.format) ? `${a.format.replace(/-(desktop|mobile)$/, '')}|${a.id.split('/').slice(1).join('/')}` : a.id;
}
/** The campaign's lead product: its first product block's. */
function leadOf(comp: Composition): number | undefined {
  return comp.blocks.find(b => b.product !== undefined && b.product !== null)?.product ?? undefined;
}

/** Each type of asset keeps its own photos: the email (all its designs), the LP (desktop and mobile), the PLP card, the
 *  paid ad (its three sizes), the stories, the homepage card, the brand page's modules, the banners. */
export function familyOf(format: string): string {
  return format === 'email-body' ? 'email' : /^lp-/.test(format) ? 'lp' : /^plp-card/.test(format) ? 'plp' : PAID_SIZES.has(format) ? 'paid'
    : format === 'paid-social-story' ? 'story' : HP_SIZES.has(format) ? 'hp' : format === 'brand-billboard' || /^cplp-/.test(format) ? 'brand page'
    : /banner|^gt$/.test(format) ? 'banner' : format;
}
/** Which creatives (and types) show each photo now, by the document's file number -- leaving out one asset's own (its
 *  root). */
function ownersOf(sheet: Sheet, library: UserMedia[], except?: string): Plan {
  const files = docFiles(sheet, library), numOf = new Map(files.map((m, i) => [m.id, i] as const));
  const roots = sheet.assets.map(a => ({ root: CODED[a.format]?.root(a.id, a.format) ?? a.id, creative: creativeOf(a), family: familyOf(a.format) }));
  const out: Plan = new Map();
  for (const [k, v] of Object.entries(sheet.assign ?? {})) {
    if (except && (k.startsWith(`${except}/`) || k.startsWith(`${except}~`))) continue;
    const r = roots.find(x => k.startsWith(`${x.root}/`) || k.startsWith(`${x.root}~`)), n = numOf.get(v);
    if (r && n !== undefined && !(out.get(n) ?? []).some(x => x.creative === r.creative)) out.set(n, [...(out.get(n) ?? []), { creative: r.creative, family: r.family }]);
  }
  return out;
}

/** What the composing call is given besides the document (server/compose.ts): every section style by its containers,
 *  and the campaign's other assets with their types' designs (the paid 4x5 and 9x16 share the 1x1's content) -- and
 *  its emails, when it has more than one. */
export function composeRequest(sheet: Sheet): { styles: string; assets: string } {
  const summary = (parts: EmailPart[]) => {
    const counts = new Map<string, number>();
    for (const x of parts.flatMap(p => containersOf(p))) if (x.kind !== 'house') { const k = `${x.kind}${x.room ? `(${x.room})` : x.shape ? `(${x.shape})` : ''}`; counts.set(k, (counts.get(k) ?? 0) + 1); }
    return [...counts].map(([k, v]) => v > 1 ? `${v}x ${k}` : k).join(', ');
  };
  const styles = styleLibrary().map(st => `${st.id} [${st.kind}]: ${summary([partOf(st.id)])}`).join('\n');
  const emails = sheet.assets.filter(a => a.format === 'email-body');
  const others = sheet.assets.filter(a => a.format !== 'email-body' && !['paid-social-4x5', 'paid-social-9x16'].includes(a.format) && designsOf(a.format).length);
  const formats = [...new Set(others.map(a => a.format))];
  const assets = (emails.length > 1 ? `EMAILS (one story each -- the first under "blocks"/"styles", every other under "emails"):\n${emails.map(a => `${a.id} | ${a.label ?? ''}`).join('\n')}\n\n` : '')
    + others.map(a => `${a.id} | ${a.format} | ${a.label ?? ''}`).join('\n') + '\n\nDESIGNS:\n'
    + formats.map(f => designsOf(f).map(d => `${f} ${d.id} (${d.name}): ${summary(d.parts)}`).join('\n')).join('\n');
  return { styles, assets };
}

/** A composed campaign laid out afresh: each of its emails in its recommended styles (the first first), then every other
 *  asset in one photo plan. What Create runs; no call. */
export function applyCampaign(sheet: Sheet, library: UserMedia[]): Sheet {
  const comp = sheet.layout?.composition; if (!comp) return sheet;
  let out = sheet;
  for (const e of sheet.assets.filter(a => a.format === 'email-body')) {
    const story = e.id === sheet.assets.find(a => a.format === 'email-body')?.id ? comp : comp.emails?.[e.id];
    if (story) out = applyComposition(out, library, { asset: e.id, styles: story.styles, fresh: true });
  }
  return applyAllAssets(out, library);
}

/** An email's story in a composed campaign (the first email's is the composition's own), or none. */
/** Whether a style (design:section) can show a composed email's block (the part's key): the Style menu offers only these,
 *  and a section turned back on in one that can't is restyled (Studio setParts). Any part that isn't a block: yes. */
export function styleFits(sheet: Sheet, emailId: string, key: string, style: string): boolean {
  const b = key ? storyOf(sheet, emailId)?.blocks.find(x => x.id === key) : undefined;
  if (!b) return true;
  const c = sheet.layout?.campaign, e = effective(b, c);
  return styleLibrary().some(x => x.id === style && x.kind === e.kind) && canHold(style, e, c);
}
export function storyOf(sheet: Sheet, emailId: string): Story | undefined {
  const comp = sheet.layout?.composition, first = sheet.assets.find(a => a.format === 'email-body');
  return !comp ? undefined : emailId === first?.id ? comp : comp.emails?.[emailId];
}

/** The campaign document's files by number (#n): the ids the campaign was read with, kept at Create -- a file added to or
 *  taken from the campaign later never shifts them -- else, for a campaign read before they were kept, in the
 *  library's order as it was read. */
export function docFiles(sheet: Sheet, library: UserMedia[]): UserMedia[] {
  const ids = sheet.layout?.fileIds;
  if (ids?.length) return ids.map(id => library.find(m => m.id === id) ?? ({ id, file: '', name: '', tags: [] } as unknown as UserMedia));
  return library.filter(m => (sheet.media ?? []).includes(m.id) && !m.tags.includes('preview'));
}

/** An email's sections: the design's nav and footer round its blocks -- in the order the designer left them, with the
 *  sections they hid kept hidden and the ones they added kept; a block not placed yet goes before the footer. */
function arrange(was: EmailPart[] | undefined, body: EmailPart[], own: EmailPart[]): EmailPart[] {
  const kind = (p: EmailPart) => cdpSectionOf(p)?.kind ?? '';
  const head = own.filter(p => ['notes', 'nav'].includes(kind(p))), foot = own.filter(p => kind(p) === 'footer');
  if (!was?.length) return [...head, ...body, ...foot];
  const byKey = new Map(body.map(p => [p.key, p])), placed = new Set<string>();
  const middle = was.flatMap(p => {
    const b = p.key ? byKey.get(p.key) : undefined;
    // (A section the designer hid stays theirs: hidden, and not marked as the composition's, whatever the composition says.)
    if (b) { placed.add(b.key); return [p.off && !p.auto ? { ...b, off: true as const, auto: undefined } : b]; }
    return ['notes', 'nav', 'footer'].includes(kind(p)) || !cdpSectionOf(p) ? [] : [p];
  });
  return [...head, ...middle, ...body.filter(p => !placed.has(p.key)), ...foot];
}

/** Whether the document's notes keep a file out: one saying it isn't cleared or is for another campaign ("ANY publication
 *  until written clearance", "this winter campaign", "Ski Free creative"), or out of this use (`words`). A note with a
 *  condition ("any use if Heron Glacier drops out of the campaign") keeps it out only when that happens -- not now. */
export const BARRED = /any publication|clearance|campaign|creative/i;
export function barred(f: { avoidFor?: string[] } | undefined, words: RegExp = BARRED): boolean {
  return (f?.avoidFor ?? []).some(a => !/\b(if|when)\b/i.test(a) && words.test(a));
}
