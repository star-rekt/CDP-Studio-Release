/** An email's sections: each design's blocks grouped as a reader sees them --
 *  a title bar, its products or tiles, the button closing it; the nav, hero,
 *  copy and footer on their own. Data only (no drawing), so the sheet and the
 *  Sections list can use it. Sections stay inside their template: an email
 *  takes its own template's sections, from any of its designs.
 *
 *  CDP's come from the template lab (cdp-campaigns/sections.ts). */
import type { EmailPart } from '../sheet/types';
import type { Section } from '../model/sections';
import { cdpSections, cdpOwnParts, cdpSectionDesigns, cdpHiddenLook, CDP_OFFERED } from './templates/cdp-campaigns/sections';

export type SectionKind = 'notes' | 'secondary' | 'inbox' | 'banner' | 'nav' | 'strip' | 'hero' | 'copy' | 'products' | 'brands'
  | 'categories' | 'deals' | 'section' | 'cta' | 'buttons' | 'footer';
/** A section: its kind, its title (its title bar's words), its look (what it
 *  draws, words and photos aside: two that look the same are offered once),
 *  and its blocks (their indexes in the design's own). */
export type EmailSection = { kind: SectionKind; label?: string; look: string; height: number; blocks: number[] };

/** What each kind of section is called, in the Sections list and in Figma. */
export const SECTION_NAMES: Record<SectionKind, string> = {
  notes: 'Notes', secondary: 'Secondary', inbox: 'Inbox', banner: 'Banner', nav: 'Nav', strip: 'Strip', hero: 'Hero', copy: 'Body copy', products: 'Product feed',
  brands: 'Brand tiles', categories: 'Category tiles', deals: 'More deals', section: 'Section', cta: 'Button',
  buttons: 'Category buttons', footer: 'Footer',
};
export const sectionName = (s: { kind: SectionKind; label?: string }) => s.label ? `${SECTION_NAMES[s.kind]} · ${s.label}` : SECTION_NAMES[s.kind];

/** The kinds a designer adds, removes and restyles; the rest stay as designed.
 *  CDP's emails are built of sections, so every kind there but the notes. */
export const offeredOf = (templateId: string): readonly SectionKind[] => templateId === 'cdp_campaigns' ? CDP_OFFERED : [];
/** A look a template keeps out of its Sections list (CDP: the navs but its standard one, the intros). */
export const hiddenLook = (templateId: string, s: { kind: string; look: string }) => templateId === 'cdp_campaigns' && cdpHiddenLook(s);

/** Each template's sections, by design (its email designs' ids). */
const SECTIONS: Record<string, (design: string, brief?: Section[]) => EmailSection[]> = {
  cdp_campaigns: design => cdpSections(design)
    .map((s, i) => ({ kind: s.kind, label: s.label, look: s.look, height: s.height, blocks: [i] })),
};

export const hasSections = (templateId: string) => templateId in SECTIONS;
/** A design's sections. */
export const sectionsOf = (templateId: string, design: string, brief?: Section[]) => SECTIONS[templateId]?.(design, brief) ?? [];
/** An email's own sections, as parts: its design's. */
export const ownParts = (templateId: string, design: string, brief?: Section[]): EmailPart[] => {
  if (templateId === 'cdp_campaigns') return cdpOwnParts(design);
  return sectionsOf(templateId, design, brief).map((_, section) => ({ design, section, key: '' }));
};
/** A part's section, if its design still has it. */
export const sectionOf = (templateId: string, p: EmailPart, brief?: Section[]) => sectionsOf(templateId, p.design, brief)[p.section];
/** The designs a template's sections are offered from. */
export const emailDesigns = (templateId: string) =>
  templateId === 'cdp_campaigns' ? cdpSectionDesigns() : [];
