/** Layer 2 -- what is what: every asset type's containers in one fixed vocabulary, what each kind of container may
 *  hold, and what the campaign's document (layer 1, server/campaign.ts) puts in each. The same containers in an email,
 *  an LP, a PLP card, a paid social or a story: a background photo is a background photo wherever it is.
 *  Classification is read off each template's own structure (understand.ts: a slot's job, a text's role by the
 *  template's type scale); the choices are rules over the document -- no Claude call. */
import type { EmailPart } from './types';
import type { Campaign } from '../../server/campaign';
import { DESIGNS } from '../render/templates/cdp-campaigns/designs';
import { ASSET, cdpDesign, cdpOwnParts, cdpSectionOf, cdpSections } from '../render/templates/cdp-campaigns/sections';
import { describeSection, slotJobsOf, textRolesOf } from '../render/templates/cdp-campaigns/understand';
import { pictureSlots } from './cdpFill';
import { CODED } from '../render/templates/cdp-campaigns/codedTemplates';
import { CDP_SECONDARY } from '../render/templates/cdp-campaigns/sections';
/** A coded template's design as a part: coded:<format>:<design> (codedTemplates.ts). */
export const SOCIAL = 'coded:';
/** A part's role: a coded template's is its format; a board section's as understand.ts reads it. */
const roleOf = (p: EmailPart) => p.design.startsWith(SOCIAL) ? p.design.slice(SOCIAL.length).split(':')[0] : describeSection(p).role;

/** The containers, and what each may hold (its contract). */
export const CONTAINERS = {
  'background-photo': 'a lifestyle photo, still, under other containers -- never a product shot, never a GIF; its shape the container\'s',
  photo: 'a lifestyle photo; one of a product only in that product\'s section',
  'product-shot': 'the section\'s product\'s own shot, its main (whole) shot first -- one SKU',
  'product-cutout': 'the section\'s product\'s own shot, its background removed -- one SKU',
  'gif-family': 'the main shots of one family of products (one kind: jackets, not jackets and pants), each product once',
  'gif-product': 'the section\'s product\'s own shots: main first, then its other views -- one SKU',
  'gif-photos': 'lifestyle photos, two or more',
  logo: 'the brand\'s logo',
  texture: 'the template\'s own ground (its paper): kept as it is, never a campaign photo',
  headline: 'the campaign\'s headline (the brief\'s words)',
  'product-name': 'the section\'s product\'s name',
  line: 'a short line: the subheadline, a tagline',
  'product-line': 'the section\'s product\'s one-line description',
  paragraph: 'body copy: a whole sentence or more',
  eyebrow: 'a short label: the brand, a tagline',
  offer: 'the offer, verbatim',
  legal: 'the offer\'s terms or legal line, verbatim (the brief\'s); empty when the brief has none -- never another campaign\'s',
  callout: 'one of the section\'s product\'s features',
  button: 'a call to action',
  house: 'the store\'s own words (nav, footer, store chrome): kept as they are',
} as const;
export type ContainerKind = keyof typeof CONTAINERS;

export type Container = { part: string; section: string; slot: string; kind: ContainerKind; room?: number; shape?: string; board?: string;
  /** A picture slot's width over height. */
  ratio?: number };

const shapeOf = (b: number[]) => b[2] / b[3] > 1.2 ? 'landscape' : b[2] / b[3] < 0.85 ? 'portrait' : 'square';
const partId = (p: EmailPart) => `${p.design}:${p.section}${p.key ? `~${p.key}` : ''}`;

const LEGAL = /\bT&C|\bterms\b|\bexclusions?\b|\boffer valid\b|\bvalid (on|through|until|thru)\b|\bwhile supplies last\b/i;
/** A section's containers, classified. */
export function containersOf(p: EmailPart): Container[] {
  // A coded template: its design's containers, as its component draws them (codedTemplates.ts).
  if (p.design.startsWith(SOCIAL)) {
    const [format, design] = p.design.slice(SOCIAL.length).split(':');
    const size = DESIGNS.find(d => d.format === format)?.size, shape = size ? (size[0] / size[1] > 1.2 ? 'landscape' : size[0] / size[1] < 0.85 ? 'portrait' : 'square') : undefined;
    return (CODED[format]?.designs.find(d => d.id === design)?.containers ?? []).map(x => ({ part: p.design, section: format, slot: x.slot, kind: x.kind as ContainerKind,
      ...(/photo|cutout|texture|logo/.test(x.kind) ? { shape: x.kind === 'logo' ? 'landscape' : shape } : {}) }));
  }
  const s = cdpSectionOf(p), d = cdpDesign(p.design); if (!s || !d) return [];
  const what = describeSection(p), part = partId(p), section = `${what.role}`;
  const keep = ['nav', 'footer', 'notes', 'strip'].includes(s.kind) || what.role === 'nav' || what.role === 'footer';
  // (A PLP card's picture is always a lifestyle photo -- the user's rule -- whatever its board shows.)
  const plp = p.design.startsWith(`${ASSET}plp-card`);
  const pics: Container[] = slotJobsOf(p, pictureSlots(p)).map(j => ({ part, section, slot: j.slot, shape: shapeOf(j.box), ratio: j.box[2] / j.box[3],
    kind: j.job === 'background' ? 'background-photo' : j.job === 'lifestyle' ? 'photo'
      : j.job === 'gif' ? (j.shows === 'family' ? 'gif-family' : j.shows === 'product' ? 'gif-product' : 'gif-photos')
      : plp ? 'photo' : j.cutOut ? 'product-cutout' : 'product-shot' }));
  const logos: Container[] = (d.slots ?? []).filter(x => x.kind === 'logo' && x.box[1] + x.box[3] / 2 >= s.top && x.box[1] + x.box[3] / 2 < s.top + s.height)
    .map(x => ({ part, section, slot: x.id, kind: 'logo' as const, shape: shapeOf(x.box) }));
  const row = what.role === 'product-row' || what.role === 'product-spec';
  const texts: Container[] = textRolesOf(p).map(t => ({ part, section, slot: t.field, board: t.chars.replace(/\s+/g, ' ').slice(0, 40),
    room: (d.slots ?? []).find(x => x.id === t.field)?.max ?? t.chars.length,
    // (A campaign's terms -- T&Cs, "valid", exclusions -- are a legal line wherever they sit, the store's blocks included.)
    kind: LEGAL.test(t.chars) && !['nav', 'footer', 'notes'].includes(s.kind) && what.role !== 'footer' ? 'legal' : keep ? 'house' : row && t.role === 'headline' ? 'product-name' : row && (t.role === 'paragraph' || t.role === 'line') ? 'product-line' : t.role }));
  // (The store's own blocks keep their pictures: a store block's are no container.)
  return [...(s.kind === 'strip' ? [] : pics), ...logos, ...texts];
}

/** An asset type's designs, by part: an email's sections; any other asset, its frame as one section. */
export function designsOf(format: string): { id: string; name: string; parts: EmailPart[] }[] {
  // A coded template: its designs (codedTemplates.ts). The secondary email: its blocks, each drawn whole.
  if (CODED[format]) return CODED[format].designs.map(l => ({ id: l.id, name: l.name, parts: [{ design: `${SOCIAL}${format}:${l.id}`, section: 0, key: '' }] }));
  if (format === 'secondary-email') return CDP_SECONDARY.map(d => ({ id: d.id, name: d.name ?? d.id, parts: [{ design: `section:${d.id}`, section: 0, key: '' }] }));
  return DESIGNS.filter(d => d.format === format).map(d => format === 'email-body'
    ? { id: d.id, name: d.name ?? d.id, parts: cdpOwnParts(d.id) }
    : { id: d.id, name: d.name ?? d.id, parts: cdpSections(`${ASSET}${format}:${d.id}`).map((_, section) => ({ design: `${ASSET}${format}:${d.id}`, section, key: '' })) });
}

// ---- What Claude's composition is held to (compose.ts) ----
/** A line or a picture by reference: a file (#n), GIF frames, a line of the brief's (c3), a product's fact (p0.name,
 *  p0.line, p0.f2), the brand's name, a house label -- or nothing. */
export type Fill = string | string[] | null;


/** The rules every layout keeps (the user's, as given): checked in code by `checkDecision` where they can be. */
export const RULES = [
  'A background photo is a still lifestyle photo -- never a product shot, never a GIF. A photo the document says to avoid for this campaign or this use never goes in.',
  'A header GIF (gif-family) is the main (whole) shots of ONE family of products (one kind: jackets, not jackets and pants), each product once -- the products that make the best GIF together, never a random mix, never a close-up.',
  'A product row shows ONE SKU: its pictures are that product\'s own shots only (main first, then its other views); several SKUs together only in a grid or a header GIF.',
  'A product row\'s or spec\'s GIF is that product\'s own shots.',
  'No GIF repeats another\'s frames; no picture is placed twice in a design while unused ones remain.',
  'Every product the campaign features is shown in an email: a row each for as many as read well (three or four), the rest in a grid -- never a product in two rows.',
  'A paragraph is body copy -- never a button\'s words. A button is a call to action.',
  'A product section\'s name and line are its own product\'s; its callouts its own features (null where it has none).',
  'Text fits its room (a tenth over at most); where the brief\'s line for a role won\'t fit, its shorter line for that role, else null.',
  'The board\'s own words (another campaign\'s) never stay: every text container gets the campaign\'s words or null, except the house\'s own labels on buttons.',
  'Follow the brief\'s requests: copy it assigns to an asset goes on that asset; its offer terms go where an offer or legal line can hold them.',
];

/** A fill's words or files, resolved against the document. */
export function resolve(c: Campaign, v: Fill): { text?: string; files?: number[]; bad?: string } {
  if (v === null || v === undefined) return { text: '' };
  if (Array.isArray(v)) { const n = v.map(x => Number(String(x).replace('#', ''))); return n.some(isNaN) ? { bad: `not files: ${v.join(' ')}` } : { files: n }; }
  if (/^#\d+$/.test(v)) return { files: [Number(v.slice(1))] };
  let m: RegExpMatchArray | null;
  if ((m = v.match(/^c(\d+)$/))) { const t = c.copy?.[+m[1]]?.text; return t !== undefined ? { text: t } : { bad: `no copy ${v}` }; }
  if ((m = v.match(/^p(\d+)\.(name|line|f(\d+))$/))) { const p = c.products?.[+m[1]]; if (!p) return { bad: `no product ${v}` };
    const t = m[2] === 'name' ? p.name : m[2] === 'line' ? p.line : p.features?.[+m[3]]; return t !== undefined ? { text: t } : { bad: `no ${v}` }; }
  if (v === 'brand') return { text: String(c.brand?.name ?? '') };
  if (v.startsWith('house:')) return { text: v.slice(6) };
  return { bad: `"${v}" is not a reference to the brief's words` };
}
