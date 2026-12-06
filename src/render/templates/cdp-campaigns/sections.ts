/** CDP Campaigns' email sections: each CDP email as the template lab cut it
 *  (designs.ts `sections`), drawn as its sections with the designer's notes
 *  left out. CDP's own copy of the section helpers, so taking other
 *  templates out of the app can't touch it. Data only (no drawing). */
import type { EmailPart } from '../../../sheet/types';
import { DESIGNS } from './designs';

const EMAILS = DESIGNS.filter(d => d.format === 'email-body');
/** The section sources (the intro, the secondaries): designs of format
 *  email-section, each one section, named "section:<id>" in a part (their ids
 *  are numbered apart from the emails'). */
const SOURCES = DESIGNS.filter(d => d.format === 'email-section');
export const SOURCE = 'section:';

/** A design (an email, or a "section:" source) by a part's design. */
export const cdpDesign = (design: string) => design.startsWith(SOURCE)
  ? SOURCES.find(d => d.id === design.slice(SOURCE.length)) : EMAILS.find(d => d.id === design);

/** Every design a section can come from: the emails, then the sources. */
export const cdpSectionDesigns = () => [...EMAILS.map(d => d.id), ...SOURCES.map(d => `${SOURCE}${d.id}`)];

/** A CDP design's sections, as the lab cut them (an email's notes included, so
 *  a part's number is its place in the design's own list). */
export const cdpSections = (design: string) => cdpDesign(design)?.sections ?? [];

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
  (s.kind === 'nav' && s.look !== navDonor()?.look) || ['intro', 'intro-badge'].includes(s.look) || RETIRED_LOOKS.has(s.look);

/** A part's section, if its design still has it. */
export const cdpSectionOf = (p: EmailPart) => cdpSections(p.design)[p.section];

/** The kinds a designer can hide, reorder, restyle and add: everything but the notes. */
export const CDP_OFFERED = ['nav', 'hero', 'copy', 'secondary', 'products', 'section', 'cta', 'footer'] as const;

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
const picturesIn = (p: EmailPart) => {
  const s = cdpSectionOf(p), d = cdpDesign(p.design);
  if (!s) return 0;
  return (d?.slots ?? []).filter(sl => sl.kind === 'picture' && sl.box[1] >= s.top - 1 && sl.box[1] < s.top + s.height
    && sl.box[0] >= -1 && sl.box[0] < (d?.size[0] ?? 1200)).length;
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
