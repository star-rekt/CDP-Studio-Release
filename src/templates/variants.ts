import { DESIGNS as CDP } from '../render/templates/cdp-campaigns/designs';
import { SOCIAL_FORMATS, SOCIAL_LAYOUTS, CPLP_MODULE_DESIGNS } from '../render/templates/cdp-campaigns/socialLayouts';
import { cdpOwnParts } from '../render/templates/cdp-campaigns/sections';
import { describeSection, ROLE_NAMES } from '../render/templates/cdp-campaigns/understand';

/** A CDP email's name by its structure: "Design 4 · Header, 2 product rows, banner" (its nav and footer left out). */
function structureName(design: string): string {
  // (By the name shown: a spec, a banner and a sale banner are all a "Section".)
  const roles = cdpOwnParts(design).map(p => describeSection(p).role).filter(r => r !== 'nav' && r !== 'footer').map(r => ROLE_NAMES[r]);
  const runs: { role: string; n: number }[] = [];
  for (const r of roles) { const last = runs[runs.length - 1]; if (last?.role === r) last.n++; else runs.push({ role: r, n: 1 }); }
  const name = (w: string, n: number) => n > 1 ? `${n} ${w.toLowerCase()}s` : w;
  return `Design ${design.replace(/^design-/, '')} · ${runs.map((x, i) => i ? name(x.role, x.n).replace(/^[A-Z]/, c => c.toLowerCase()) : name(x.role, x.n)).join(', ')}`;
}

/** Board-authored alternatives. Counts always come from the brief or manual plan;
 *  these are choices for each instance, never instructions to create instances. */
export type DesignVariant = { id: string; name: string; height: number; node: string;
  /** Where a design's hero is part of its body: the hero's own height. */
  heroHeight?: number };

export const EMAIL_VARIANTS: Record<string, DesignVariant[]> = {
  // CDP's whole emails, from five boards (the template lab compiled them).
  // Each named by what it's made of (its sections, by role), never by its board's own words ("Arcus Helmet").
  cdp_campaigns: CDP.filter(d => d.format === 'email-body')
    .map(d => ({ id: d.id, name: structureName(d.id), height: Math.round(d.size[1]), node: d.node })),
};

/** Small formats drawn by the shared site renderers: a campaign can take
 *  any of their designs, in its own colours with its own copy. */
const SHARED: Record<string, { id: string; name: string }[]> = {
  'cplp-tile': [{ id: 'photo', name: 'Photo tile' }, { id: 'halftone', name: 'Halftone tile' }],
  'text-link': [{ id: 'row', name: 'Link row' }, { id: 'bar', name: 'Banner bar' }],
  'hero-mobile': [{ id: 'dark', name: 'Photo' }, { id: 'cream', name: 'Cream' }],
};
/** A small format's design in this campaign: the one chosen, else its first. */
export const siteDesign = (_templateId: string, format: string, chosen: string) => {
  const list = SHARED[format] ?? [];
  return (list.find(d => d.id === chosen) ?? list[0])?.id;
};

/** Independent board examples inside a non-email asset type, and the small
 *  formats' shared designs. Selecting one changes the design of this
 *  instance, never the number of instances. */
export const SITE_VARIANTS: Record<string, Record<string, { id: string; name: string }[]>> = {
  // Every CDP format with more than one board design.
  cdp_campaigns: { ...SHARED, ...Object.fromEntries([...new Set(CDP.map(d => d.format))]
    .filter(f => f !== 'email-body' && CDP.filter(d => d.format === f).length > 1)
    .map(f => [f, CDP.filter(d => d.format === f).map(d => ({ id: d.id, name: d.name }))])),
    // Socials: the five coded layouts at every size, not the boards' frames.
    ...Object.fromEntries([...SOCIAL_FORMATS].map(f => [f, SOCIAL_LAYOUTS.map(l => ({ id: l.id, name: l.name }))])),
    // The brand page's modules: their designs.
    ...CPLP_MODULE_DESIGNS,
    // A secondary email: the secondary blocks.
    'secondary-email': CDP.filter(d => d.format === 'email-section' && d.sections?.[0]?.kind === 'secondary').map(d => ({ id: d.id, name: d.name })),
    // The LP desktop: design 2 (the default), its header's image right or left; design 1 (a placeholder for now).
    'lp-desktop': [{ id: 'design-2', name: `${CDP.find(d => d.format === 'lp-desktop' && d.id === 'design-2')!.name} · header image right` },
      { id: 'design-2~flip', name: `${CDP.find(d => d.format === 'lp-desktop' && d.id === 'design-2')!.name} · header image left` },
      { id: 'design-1', name: `${CDP.find(d => d.format === 'lp-desktop' && d.id === 'design-1')!.name} (placeholder)` }],
    // The PLP desktop card: each design with its image left (the board's) or right.
    'plp-card-desktop': CDP.filter(d => d.format === 'plp-card-desktop').flatMap(d =>
      [{ id: d.id, name: `${d.name} · image left` }, { id: `${d.id}~flip`, name: `${d.name} · image right` }]) },
};

/** Designs saved under an earlier id, and the board design each now is: Bump
 *  2's four hand-drawn designs, before its five board frames were compiled. */
const RENAMED: Record<string, string> = { 'variant-1': 'design-1', 'variant-2': 'design-2',
  'variant-3': 'design-4', 'variant-4': 'design-5' };

export const emailVariant = (templateId: string, chosen: string, sendIndex: number) => {
  const list = EMAIL_VARIANTS[templateId] ?? [];
  const id = RENAMED[chosen] ?? chosen;
  return list.find(v => v.id === id) ?? list[sendIndex % list.length] ?? undefined;
};
