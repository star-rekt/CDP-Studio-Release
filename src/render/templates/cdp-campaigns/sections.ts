/** CDP Campaigns' email sections: each CDP email as the template lab cut it
 *  (designs.ts `sections`), drawn as its sections with the designer's notes
 *  left out. CDP's own copy of the section helpers, so taking other
 *  templates out of the app can't touch it. Data only (no drawing). */
import type { EmailPart } from '../../../sheet/types';
import { DESIGNS, type DesignSection, type SectionKind } from './designs';

const EMAILS = DESIGNS.filter(d => d.format === 'email-body');
/** The section sources (the intro, the secondaries): designs of format
 *  email-section, each one section, named "section:<id>" in a part (their ids
 *  are numbered apart from the emails'). */
const SOURCES = DESIGNS.filter(d => d.format === 'email-section');
export const SOURCE = 'section:';

/** Every other asset type's designs (LP, PLP card, paid social, story), read the way an email's sections are: named
 *  "asset:<format>:<id>" in a part, each one section -- its whole frame, with all its words. */
export const ASSET = 'asset:';
const FRAME_FILES = import.meta.glob('./frames/*/*.tsx', { eager: true }) as Record<string, Record<string, unknown>>;
const FRAME_LAYOUTS = import.meta.glob('./frames/*/layout.json', { eager: true, import: 'default' }) as Record<string, { layers: Record<string, { x: number; y: number; w: number; h: number; visible?: boolean; parent?: string }> }>;
const assets = new Map<string, (typeof DESIGNS)[number] | undefined>();
type Lyr = { x: number; y: number; w: number; h: number; visible?: boolean; parent?: string; clips?: boolean; fill?: string; opacity?: number; type?: string; text?: unknown;
  paints?: { type: string; opacity?: number }[] };
const visibleBoxes = new Map<string, Map<string, number[] | null>>();
/** Where a slot shows on its board: its box, cut by every frame round it that clips -- null where nothing of it shows: a
 *  photo that hangs out of a clipping frame is seen only inside that frame, and one that the solid layers drawn over it
 *  cover entirely (a frame's background under its own white panels) is seen nowhere. Every reading of a template by
 *  position goes by this, so what a section is read to hold is what it draws. */
/** A layer's box cut by every frame round it that clips; null where nothing of it is left. */
function clipTo(L: Record<string, Lyr>, id: string, box = [L[id].x, L[id].y, L[id].w, L[id].h]): number[] | null {
  let [x, y, w, h] = box;
  for (let up = L[id]?.parent; up && L[up]; up = L[up].parent) {
    const c = L[up];
    if (c.clips) { const x2 = Math.min(x + w, c.x + c.w), y2 = Math.min(y + h, c.y + c.h); x = Math.max(x, c.x); y = Math.max(y, c.y); w = x2 - x; h = y2 - y; }
  }
  return w > 1 && h > 1 ? [x, y, w, h] : null;
}

/** Whether the solid layers drawn over a layer (its own children, and what follows it in the board's stacking order)
 *  cover all of a box: every point of a 12 x 12 grid over it under a visible, opaque, solid-filled layer. */
function covered(L: Record<string, Lyr>, node: string, box: number[]): boolean {
  const ids = Object.keys(L), at = ids.indexOf(node);
  const ancestors = new Set<string>(); for (let up = L[node]?.parent; up && L[up]; up = L[up].parent) ancestors.add(up);
  const shown = (id: string) => { for (let p: string | undefined = id; p && L[p]; p = L[p].parent) if (L[p].visible === false) return false; return true; };
  // (A filled shape or panel: a text's colour is its glyphs', not a box's.)
  const solid = (l: Lyr) => !l.text && l.type !== 'TEXT' && (l.opacity ?? 1) >= 0.99
    && (!!l.paints?.length ? l.paints.some(p => p.type === 'SOLID' && (p.opacity ?? 1) >= 0.99) : !!l.fill);
  // (Each by where it shows: cut by the frames round it that clip -- a panel clipped away covers nothing.)
  // (Not one in another frame of the same GIF -- frames stacked in one place, each seen in its turn: a frame the size and
  // place of one of the layer's own frames.)
  const near = (a: Lyr, b: Lyr) => Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2 && Math.abs(a.w - b.w) < 2 && Math.abs(a.h - b.h) < 2;
  const own = [...ancestors].map(id => L[id]);
  const parallel = (id: string) => { for (let up: string | undefined = id; up && L[up]; up = L[up].parent) if (!ancestors.has(up) && own.some(o => near(o, L[up!]))) return true; return false; };
  const over = ids.slice(at + 1).filter(id => !ancestors.has(id) && shown(id) && solid(L[id]) && !parallel(id)).map(id => clipTo(L, id)).filter((b): b is number[] => !!b)
    .map(([x, y, w, h]) => ({ x, y, w, h }));
  if (!over.length) return false;
  const [x, y, w, h] = box, N = 12;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const px = x + (i + 0.5) * w / N, py = y + (j + 0.5) * h / N;
    if (!over.some(l => px >= l.x && px <= l.x + l.w && py >= l.y && py <= l.y + l.h)) return false;
  }
  return true;
}

/** Whether a board layer shows at all: something of it left by the frames that clip it, and not covered by the solid
 *  panels drawn over it. */
const layerShows = new Map<string, boolean>();
export function cdpLayerShows(d: (typeof DESIGNS)[number], node: string): boolean {
  // (Kept by board and layer: the boards never change while the app runs, and this is asked for every section read.)
  const k = `${d.component}\u0000${node}`, was = layerShows.get(k);
  if (was !== undefined) return was;
  const v = layerShowsNow(d, node); layerShows.set(k, v); return v;
}
function layerShowsNow(d: (typeof DESIGNS)[number], node: string): boolean {
  const path = Object.keys(FRAME_FILES).find(x => d.component in FRAME_FILES[x]);
  const L = path ? FRAME_LAYOUTS[path.replace(/[^/]+\.tsx$/, 'layout.json')]?.layers as Record<string, Lyr> | undefined : undefined;
  if (!L?.[node]) return false;
  const box = clipTo(L, node);
  return !!box && !covered(L, node, box);
}

/** Text slots taken out of a design (the user, 2026-12-19: design 4's header paragraph, which lands on the photo card): not
 *  drawn, never filled, not in the Copy panel or a section's description or the export -- a slot that shows nowhere. A
 *  session that already has words there simply doesn't show them. */
export const REMOVED_SLOTS: Record<string, string[]> = {
  'design-4': ['react-faster-and-swap-easier-with-sharper-lenses-that-keep-you-in-control'],
};
export function cdpVisibleBox(d: (typeof DESIGNS)[number], slot: string): number[] | null {
  if (REMOVED_SLOTS[d.id]?.includes(slot)) return null;
  let m = visibleBoxes.get(d.component);
  if (!m) {
    m = new Map(); visibleBoxes.set(d.component, m);
    const path = Object.keys(FRAME_FILES).find(x => d.component in FRAME_FILES[x]);
    const L = path ? FRAME_LAYOUTS[path.replace(/[^/]+\.tsx$/, 'layout.json')]?.layers as Record<string, Lyr> | undefined : undefined;
    const figma = path ? Object.entries(FRAME_FILES[path]).find(([k]) => k.endsWith('_FIGMA'))?.[1] as Record<string, string> | undefined : undefined;
    for (const sl of d.slots ?? []) {
      // (A GIF's frame laid out in the strip off the email's edge shows in its GIF's place when the GIF plays: as it is.)
      if (sl.box[0] >= d.size[0] - 1) { m.set(sl.id, sl.box); continue; }
      const node = figma?.[sl.id], box = L && node && L[node] ? clipTo(L, node, sl.box) : sl.box;
      m.set(sl.id, box && !(L && node && covered(L, node, box)) ? box : null);
    }
  }
  return m.has(slot) ? m.get(slot)! : (d.slots ?? []).find(x => x.id === slot)?.box ?? null;
}
/** An asset's sections, cut where its board is cut: its top-level frames, top to bottom (hidden ones left out), each
 *  with the words inside it. What each is comes from where it is and what it holds: the first, at the top, the site's
 *  header (nav); the last, the footer; one listing the store's products (three prices or more), the store's own (strip)
 *  -- kept as they are; the rest the campaign's. A card, a social or a story: one section. */
function assetSections(d: (typeof DESIGNS)[number], key: string): DesignSection[] {
  const texts = (d.slots ?? []).filter(x => x.kind === 'text');
  const path = Object.keys(FRAME_FILES).find(x => d.component in FRAME_FILES[x]);
  const L = path ? FRAME_LAYOUTS[path.replace(/[^/]+\.tsx$/, 'layout.json')]?.layers : undefined;
  const tops = L ? Object.values(L).filter(l => (!l.parent || !L[l.parent]) && l.visible !== false && l.h > 0).sort((a, b) => a.y - b.y) : [];
  // (Only a page is cut -- twice as tall as it's wide, its frames stacked; a card, a social or a story is one picture.)
  const cut = tops.length > 1 && d.size[1] >= d.size[0] * 2 ? tops.map(l => ({ top: l.y, height: l.h })) : [{ top: 0, height: d.size[1] }];
  const words = cut.map(c => texts.filter(x => { const cy = x.box[1] + x.box[3] / 2; return cy >= c.top && cy < c.top + c.height; }));
  const listing = words.map(w => w.filter(x => /\$\s?\d/.test(x.words ?? '')).length >= 3);
  return cut.map((c, i) => {
    const mine = words[i];
    // The store's listing toolbar beside its product listing (breadcrumbs, "Sort By:", "Featured"): only short labels --
    // the store's own, like the listing.
    const toolbar = !listing[i] && (listing[i - 1] || listing[i + 1]) && mine.length >= 2 && mine.every(x => (x.words ?? '').trim().length <= 24);
    // (And everything after the listing, before the footer: the store's service blocks -- shipping, returns, its club --
    // its own; a campaign's legal line there is read as such, contracts.ts.)
    const after = listing.slice(0, i).some(Boolean);
    const kind: SectionKind = cut.length === 1 ? 'section' : i === 0 && c.top <= 1 ? 'nav' : i === cut.length - 1 ? 'footer' : listing[i] || toolbar || after ? 'strip' : 'section';
    return { kind, look: `${key}:${i}`, top: c.top, height: c.height, blocks: [],
      texts: mine.map(x => ({ field: x.id, role: x.role ?? 'text', size: x.size, chars: x.words ?? '' })) };
  });
}
const assetDesign = (key: string) => {
  if (!assets.has(key)) {
    const [format, id] = key.slice(ASSET.length).split(':'), d = DESIGNS.find(x => x.format === format && x.id === id);
    assets.set(key, d && { ...d, sections: d.sections ?? assetSections(d, key) });
  }
  return assets.get(key);
};

/** A design (an email, a "section:" source, or an "asset:" design) by a part's design. */
export const cdpDesign = (design: string) => design.startsWith(SOURCE)
  ? SOURCES.find(d => d.id === design.slice(SOURCE.length)) : design.startsWith(ASSET) ? assetDesign(design) : EMAILS.find(d => d.id === design);

/** Every design a section can come from: the emails, then the sources. */
export const cdpSectionDesigns = () => [...EMAILS.map(d => d.id), ...SOURCES.map(d => `${SOURCE}${d.id}`)];

/** Sections that are one style (the user, 2026-12-09: design 7's five product rows -- a centred headline, line, photo
 *  and button each, a few px apart -- were Styles 7 to 11): each still draws its own board in its own design, but is
 *  offered, and shown as chosen, as its first row's style. */
const SAME_LOOK: Record<string, number> = { 'design-7:4': 3, 'design-7:5': 3, 'design-7:6': 3, 'design-7:7': 3 };

/** A CDP design's sections, as the lab cut them (an email's notes included, so
 *  a part's number is its place in the design's own list) -- each with the words drawn in its band (see below). */
const withAllTexts = new Map<string, NonNullable<ReturnType<typeof cdpDesign>>['sections']>();
export const cdpSections = (design: string) => {
  const d = cdpDesign(design);
  if (!d?.sections) return [];
  let out = withAllTexts.get(design);
  if (!out) {
    // Each section's words are the words drawn in its band (their middle in it) -- whichever of the board's frames
    // holds them: the lab's lists follow the frames, and a frame can hang its words over the section above (design 5's
    // banner frame holds the header's "All new from"). Listed entries keep what the lab read of them.
    const listed = new Map(d.sections.flatMap(s => (s.texts ?? []).map(t => [t.field, t] as const)));
    // (By where each shows: a line clipped away by its frame shows nowhere and is no section's.)
    const texts = (d.slots ?? []).filter(sl => sl.kind === 'text').map(sl => ({ ...sl, box: cdpVisibleBox(d, sl.id) }))
      .filter((sl): sl is typeof sl & { box: number[] } => !!sl.box);
    const hidden = new Set((d.slots ?? []).filter(sl => sl.kind === 'text' && !cdpVisibleBox(d, sl.id)).map(sl => sl.id));
    out = d.sections.map(s => {
      const mine = texts.filter(sl => { const cy = sl.box[1] + sl.box[3] / 2; return cy >= s.top && cy < s.top + s.height; })
        .sort((x, y) => x.box[1] - y.box[1] || x.box[0] - y.box[0]);
      // (A word the slot map has no box for stays where the lab put it.)
      const unplaced = (s.texts ?? []).filter(t => !texts.some(sl => sl.id === t.field) && !hidden.has(t.field));
      return { ...s, texts: [...mine.map(sl => listed.get(sl.id) ?? { field: sl.id, role: sl.role ?? 'text', size: sl.size, chars: sl.words ?? '' }), ...unplaced] };
    }).map((s, i, all) => `${design}:${i}` in SAME_LOOK ? { ...s, look: all[SAME_LOOK[`${design}:${i}`]].look } : s);
    withAllTexts.set(design, out);
  }
  return out;
};

/** Every email's nav is Backcountry's standard one, as email 3 (Cardiff) has it -- the dark nav
 *  with the Summit Club strip (the user, 2026-11-11: nav style 2 for all; the MDF navs, styles 1
 *  and 3, set their Shop link badly and are no longer offered). */
const NAV_NODE = '2094:5656';
const navDonor = () => {
  const d = EMAILS.find(x => x.node === NAV_NODE), i = d?.sections?.findIndex(s => s.kind === 'nav') ?? -1;
  return d && i >= 0 ? { design: d.id, section: i, look: d.sections![i].look } : undefined;
};

/** An email's own sections as parts: every one but the notes, its nav the standard one. */
/** Section styles taken out (the user, 2026-11-12: product row style 5, design 4's Tarsal row): not offered, and a
 *  design that has one draws the section before it in its place (design 4's second product as a Ciasma row). */
const RETIRED: Record<string, number> = { 'design-4:4': 3 };
const RETIRED_LOOKS = new Set(Object.keys(RETIRED).map(k => { const [d, n] = k.split(':'); return cdpSections(d)[Number(n)]?.look; }).filter(Boolean));

/** Button styles not offered (the user, 2026-12-18: four Button styles, little but the words between them): design 3's
 *  -- flat #121212, 500x114, Flama Condensed 50 -- is the one, as every product row's and header's button is drawn.
 *  Designs 1, 2 and 6's (the same black, a grain on it, a width that follows its words) stay as they are in an email
 *  that has them, drawn in their own designs; they are only left out of Add and Style. */
const DUPLICATE_BUTTON_LOOKS = new Set(['design-1:5', 'design-2:7', 'design-6:7'].map(k => { const [d, n] = k.split(':'); return cdpSections(d)[Number(n)]?.look; }).filter(Boolean));

export const cdpOwnParts = (design: string): EmailPart[] => {
  const nav = navDonor();
  return cdpSections(design).flatMap((s, section) => s.kind === 'notes' ? []
    : s.kind === 'nav' && nav && s.look !== nav.look ? [{ design: nav.design, section: nav.section, key: 'nav' }]
    : `${design}:${section}` in RETIRED ? [{ design, section: RETIRED[`${design}:${section}`], key: `retired-${section}` }]
    : [{ design, section, key: '' }]);
};

/** Looks not offered in the Sections list: the other navs, and the intros (empty options there,
 *  the user, 2026-11-11 -- a theme brief still adds its intro). */
/** What a picture slot takes, where a designer's call overrides the Figma slot map's (designs.ts `wants`): design 3's
 *  header shows a lifestyle photo behind and two product cards over it (the user, 2026-12-06). */
const WANTS: Record<string, Record<string, 'lifestyle' | 'product'>> = {
  'design-3': { 'hero/background/photo': 'lifestyle', 'hero-full-price-1/photo': 'product', 'hero-full-price-1/photo-2': 'product' },
};
export const slotWants = (design: string, slot: { id: string; wants?: string }) => WANTS[design]?.[slot.id] ?? slot.wants;

export const cdpHiddenLook = (s: { kind: string; look: string }) =>
  (s.kind === 'nav' && s.look !== navDonor()?.look) || ['intro', 'intro-badge'].includes(s.look) || RETIRED_LOOKS.has(s.look) || DUPLICATE_BUTTON_LOOKS.has(s.look);

/** A part's section, if its design still has it. */
export const cdpSectionOf = (p: EmailPart) => cdpSections(p.design)[p.section];

/** The kinds a designer can hide, reorder, restyle and add in an email: everything but the notes -- and the secondary
 *  blocks, which are the secondary email's (its own asset type, CDP_SECONDARY), not an email's sections. */
export const CDP_OFFERED = ['nav', 'hero', 'copy', 'products', 'section', 'cta', 'footer'] as const;

/** What the designer wrote over an email (its notes section, as the lab read
 *  it): its subject line and preview. */
export function cdpNotes(design: string): { subject?: string; preview?: string } {
  const notes = cdpSections(design).find(s => s.kind === 'notes');
  return { ...(notes?.subject ? { subject: notes.subject } : {}), ...(notes?.preview ? { preview: notes.preview } : {}) };
}

/** The theme emails' intros (section sources), by the theme a brief names. */
const THEME_INTRO: Record<string, string> = { 'new-arrivals': '1:155', bestsellers: '1:172', gearhead: '1:188', 'new-gear': '1:204' };

type BriefEmail = { blocks: { title: string; tagline?: string; body?: string }[]; theme?: string;
  copy: { headline?: string; subheadline?: string; body?: string } };

/** The email a brief describes, from one design: its own sections, a product
 *  section for each of the brief's copy blocks (the design's own first, then
 *  repeated, or another CDP email's where it has none), the theme's intro
 *  under the hero, and the brief's copy in their text. Text by size: in a
 *  section, the board's distinct lines, largest type first, take the
 *  headline (or a block's title), then its next line, then its paragraph --
 *  every copy of a line (a GIF's frames) the same words. */
/** A text inside a button group (email-buttons/..., cta, cta-up): a button's label. */
export const isButtonField = (field: string) => /(^|\/)(email-)?buttons?(-v\d+)?\/|(^|\/)cta(-[\w]+)?$/i.test(field);

/** How many pictures a section draws (a GIF's off-frame frames aside). */
/** The pictures a section shows that can hold a product: on the board where it can be seen (not clipped away, not under
 *  solid panels -- cdpVisibleBox), not a photo-only slot. A product row without one is no product row: it can't show
 *  its product. */
const picturesIn = (p: EmailPart) => {
  const s = cdpSectionOf(p), d = cdpDesign(p.design);
  if (!s || !d) return 0;
  return (d.slots ?? []).filter(sl => sl.kind === 'picture' && slotWants(d.id, sl) !== 'lifestyle').map(sl => cdpVisibleBox(d, sl.id))
    .filter((b): b is number[] => !!b && b[1] + b[3] / 2 >= s.top - 1 && b[1] + b[3] / 2 < s.top + s.height && b[0] >= -1 && b[0] < d.size[0]).length;
};

/** A product row, however the lab labelled it: a picture, a product-sized title (60-90), a sentence under it in
 *  smaller type, and a button -- design 4's goggles, design 6's skis, design 2's jackets, design 7's coats. One brief
 *  product goes in it. */
export function isProductRow(p: EmailPart): boolean {
  const s = cdpSectionOf(p); if (!s || !['products', 'section'].includes(s.kind)) return false;
  const all = s.texts ?? [], lines = all.filter(t => t.role === 'text' && !isButtonField(t.field));
  const title = [...lines].sort((x, y) => (y.size ?? 0) - (x.size ?? 0))[0];
  if (!title || (title.size ?? 0) < 60 || (title.size ?? 0) > 90) return false;
  const sentence = lines.some(t => t !== title && t.chars.trim().length >= 25 && (t.size ?? 0) <= (title.size ?? 0) * 0.8);
  const button = all.some(t => t.role === 'cta' || isButtonField(t.field));
  return sentence && button && picturesIn(p) > 0;
}

/** A product grid: three or more pictures that aren't a row (design 1's grid, Arcus's, design 7's "More New
 *  Arrivals"): product shots across its pictures, its header kept. */
export const isProductGrid = (p: EmailPart) => {
  const s = cdpSectionOf(p);
  return !!s && ['products', 'section'].includes(s.kind) && !isProductRow(p) && picturesIn(p) >= 3;
};

/** What a CDP section is, for choosing and restyling: a product row, a product grid, or its own kind. */
export const cdpGroupOf = (p: EmailPart): string => isProductRow(p) ? 'row' : isProductGrid(p) ? 'grid' : cdpSectionOf(p)?.kind ?? '';

export function cdpBriefEmail(design: string, assetId: string, b: BriefEmail): { parts?: EmailPart[]; texts: Record<string, string> } {
  const own = cdpOwnParts(design), kindOf = (p: EmailPart) => cdpSectionOf(p)?.kind;
  const texts: Record<string, string> = {};
  const write = (p: EmailPart | undefined, values: (string | undefined)[]) => {
    const s = p && cdpSectionOf(p);
    if (!p || !s?.texts) return;
    // A button's label is a button's, whatever its role says ("email-buttons/cta-up" is listed as text): never a product's copy.
    const lines = s.texts.filter(t => t.role === 'text' && !isButtonField(t.field));
    const groups = [...new Map(lines.map(t => [t.chars, t])).values()].sort((x, y) => (y.size ?? 0) - (x.size ?? 0));
    const id = p.key ? `${assetId}~${p.key}` : assetId;
    groups.forEach((g, i) => { const v = values[i]; if (v) for (const t of lines) if (t.chars === g.chars) texts[`${id}/${t.field}`] = v; });
  };
  const closer = b.blocks.find(x => /^shop\s+all\b/i.test(x.title));
  const blocks = b.blocks.filter(x => x !== closer).slice(0, 8);
  let parts = own, changed = false;
  if (blocks.length) {
    const mine = own.filter(isProductRow);
    const donor = mine.length ? mine : EMAILS.flatMap(d => cdpOwnParts(d.id)).filter(isProductRow).slice(0, 1);
    const products = blocks.map((_, i) => mine[i] ?? (donor.length ? { ...donor[i % donor.length], key: `brief-${i}` } : undefined))
      .filter((p): p is EmailPart => !!p);
    const first = own.findIndex(isProductRow);
    const last = own.length - 1 - [...own].reverse().findIndex(isProductRow);
    const end = own.findIndex(p => ['cta', 'footer'].includes(kindOf(p) ?? ''));
    parts = first >= 0 ? [...own.slice(0, first), ...products, ...own.slice(last + 1)]
      : [...own.slice(0, end < 0 ? own.length : end), ...products, ...own.slice(end < 0 ? own.length : end)];
    changed = true;
    // A product with no tagline: its body is its line (never the board's line left under the brief's product).
    products.forEach((p, i) => write(p, [blocks[i].title, blocks[i].tagline, blocks[i].body].filter(Boolean)));
  }
  const intro = b.theme && SOURCES.find(d => d.node === THEME_INTRO[b.theme!]);
  if (intro) {
    const hero = parts.findIndex(p => kindOf(p) === 'hero');
    parts = [...parts.slice(0, hero + 1), { design: `${SOURCE}${intro.id}`, section: 0, key: 'brief-intro' }, ...parts.slice(hero + 1)];
    changed = true;
  }
  write(parts.find(p => kindOf(p) === 'hero'), [b.copy.headline, b.copy.subheadline ?? b.copy.body, b.copy.subheadline ? b.copy.body : undefined]);
  if (closer) write(parts.find(p => kindOf(p) === 'cta'), [closer.title, closer.tagline]);
  return { ...(changed ? { parts } : {}), texts };
}

/** The design a brief's email is best built from: the one with the fewest product sections
 *  that still holds all its blocks (so nothing of its own is dropped), else the one with most. */
export function cdpEmailFor(blocks: number): string | undefined {
  if (!blocks) return undefined;
  const count = (d: (typeof EMAILS)[number]) => (d.sections ?? []).filter((_, section) => isProductRow({ design: d.id, section, key: '' })).length;
  const fits = EMAILS.filter(d => count(d) >= blocks).sort((x, y) => count(x) - count(y));
  return (fits[0] ?? [...EMAILS].sort((x, y) => count(y) - count(x))[0])?.id;
}

/** The secondary blocks (a brand's block in Backcountry's own sends, Gearhead Picks and the like):
 *  the lab's secondary sections, each drawn whole as a "secondary-email" asset. */
export const CDP_SECONDARY = DESIGNS.filter(d => d.format === 'email-section' && d.sections?.[0]?.kind === 'secondary');

/** A secondary block's text slots given the brief's copy: the largest line its headline, the next
 *  its line, its button the CTA. */
export function cdpSecondaryTexts(design: string | undefined, assetId: string, copy: { title?: string; body?: string; cta?: string }) {
  const d = CDP_SECONDARY.find(x => x.id === design) ?? CDP_SECONDARY[0];
  const texts: Record<string, string> = {};
  const all = d?.sections?.[0]?.texts ?? [];
  // The program's own label ("GEARHEAD TOP PICKS") stays as it is.
  const lines = all.filter(t => t.role === 'text' && !/gearhead|top\s*picks/i.test(t.chars)).sort((x, y) => (y.size ?? 0) - (x.size ?? 0));
  [copy.title, copy.body].forEach((v, i) => { if (v && lines[i]) texts[`${assetId}/${lines[i].field}`] = v; });
  const cta = all.find(t => t.role === 'cta');
  if (cta && copy.cta) texts[`${assetId}/${cta.field}`] = copy.cta;
  return texts;
}
