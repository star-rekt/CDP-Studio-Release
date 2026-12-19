/** The CPLP page, desktop and mobile (the user, 2026-12-10): the brand page's Card Hero -- its image, logo and copy, and
 *  its image right or left, exactly as Cplp.tsx draws it -- inside the LP's template. The LP board's sections above its
 *  own hero (site header, page title) and below it (About, sort bar, listing, the store's blocks, T&C, footer) are drawn
 *  as bands of the LP board (FigmaBand), as an email's sections are; the LP's own hero is the one left out. */
import { ASSET, cdpDesign, cdpSections } from './sections';

const LP: Record<string, string> = { 'cplp-callout': `${ASSET}lp-desktop:design-2`, 'cplp-callout-mobile': `${ASSET}lp-mobile:design-1` };
// The LP boards' sections: 0 site header, 1 page title, 2 their hero (the CPLP's Card Hero takes its place), 3 About,
// 4 sort bar, 5 listing, 6 spacer, 7-8 the store's blocks, 9 T&C, 10 footer.
const HERO = 2;
/** Words the brief replaces wherever they are on the page: another campaign's terms. */
const LEGAL = /\bT&C|\bterms\b|\bexclusions?\b|\boffer valid\b/i;

export type PageBand = { top: number; height: number; section: number };
export type PageText = { field: string; chars: string; kind: string; legal: boolean };

const pages = new Map<string, ReturnType<typeof read>>();
function read(format: string) {
  const key = LP[format], d = key ? cdpDesign(key) : undefined;
  if (!key || !d) return undefined;
  const all = cdpSections(key);
  const band = (i: number): PageBand => ({ top: all[i].top, height: all[i].height, section: i });
  return { width: d.size[0], component: d.component,
    above: all.slice(0, HERO).map((_, i) => band(i)),
    below: all.slice(HERO + 1).map((_, i) => band(i + HERO + 1)),
    texts: all.flatMap((s, i) => i === HERO ? [] : (s.texts ?? []).map((t): PageText => ({ field: t.field, chars: t.chars, kind: s.kind,
      // (The store's own small print in its header and footer -- its SMS sign-up's terms -- is the store's: it stays.)
      legal: s.kind !== 'nav' && s.kind !== 'footer' && LEGAL.test(t.chars) }))) };
}
/** What another campaign's terms on a board become (the user, 2026-12-10): a neutral placeholder, never its words. */
export const TERMS_PLACEHOLDER = '[Terms and conditions]';
/** A board design's lines that are a campaign's terms (not the store's own small print in its header and footer). */
export const boardTerms = (design: string) => cdpSections(design).flatMap(s => s.kind === 'nav' || s.kind === 'footer' ? []
  : (s.texts ?? []).filter(t => LEGAL.test(t.chars)).map(t => t.field));

/** The LP itself (`lp-desktop`, `lp-mobile`): the designer's LP frames (BC26_0516 Mountain Hardwear file
 *  4Tyasu8HxadDIzppldrbnu, Desktop 51:12246, Mobile 51:12129) show a header, the Card Hero, then the sort bar and the
 *  listing -- no page title above the hero and no About strip (the board's "Frame 4273" / "Frame 29", hidden in those
 *  frames). Its bands are the LP board's, less those two. */
export function lpPage(format: 'lp-desktop' | 'lp-mobile') {
  const key = `${ASSET}${format}:${format === 'lp-desktop' ? 'design-2' : 'design-1'}`, d = cdpDesign(key);
  if (!d) return undefined;
  const all = cdpSections(key), band = (i: number): PageBand => ({ top: all[i].top, height: all[i].height, section: i });
  return { width: d.size[0], component: d.component, above: [band(0)], below: all.slice(HERO + 2).map((_, i) => band(i + HERO + 2)) };
}

/** The LP template a CPLP Card Hero sits in: its board, width and bands above and below, and its words. */
export function cplpPage(format: string) {
  if (!pages.has(format)) pages.set(format, read(format));
  return pages.get(format);
}

/** The brand's About for the page's About strip: the brief's About, else the brand page's own intro paragraph, else
 *  the email's intro, else the subheadline -- the strip always says something (the user, 2026-12-17: "typically both
 *  needs copy"). */
export function cplpAbout(c: { about?: string; intro?: string; subheadline?: string;
  copy?: { for: string; part?: string; role: string; text: string }[] }): string {
  const page = c.copy?.find(l => l.for === 'brand-page' && /\b(about|intro)/i.test(l.part ?? '') && l.role === 'body')?.text;
  return c.about || page || c.intro || c.subheadline || '';
}

/** The page's own words round its Card Hero, by field -- the same on desktop and mobile: its page title the brand, its
 *  About the brand's About, another campaign's terms a placeholder. Never the LP board's own (its "Cardiff"). The
 *  store's own words (nav, listing, footer) stay. */
export function cplpPageWords(format: string, brand: string, about: string): { field: string; text: string; board: string }[] {
  return (cplpPage(format)?.texts ?? []).flatMap(t => t.legal ? [{ field: t.field, text: TERMS_PLACEHOLDER, board: t.chars }]
    : t.kind === 'section' ? [{ field: t.field, text: t.chars.trim().length > 60 ? about : brand, board: t.chars }] : []);
}
