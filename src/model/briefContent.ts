/** A brief's content by role (roles.ts): what assemble.ts matches to a design's slots. Read once
 *  per brief -- by Claude, verbatim, into this form (server/content.ts), the brief reader's
 *  (cdpBrief.ts) as the fallback -- and checked: words not in the brief are dropped. */
import { readCdpBrief } from './cdpBrief';

export type ContentProduct = { name: string; line?: string; body?: string; cta?: string; variant?: string;
  /** Its Backcountry style code, when the brief gives one: how its catalogue shots are known. */
  sku?: string };
export type Content = {
  brand: string; headline?: string; subheadline?: string; intro?: string; cta?: string;
  /** The brand's About boilerplate (a brand page's, not an email's intro). */
  about?: string;
  /** The products the brief features, in its order (an email's product sections, a story's frames). */
  products: ContentProduct[];
  closer?: { title?: string; line?: string; body?: string; cta?: string };
  /** The brief asks for motion (an animated / GIF hero, a video). */
  motion: boolean;
};

/** The brief reader's reading, as content: what's used when Claude can't be asked. */
export function contentFromReader(text: string, title = ''): Content {
  const b = readCdpBrief(text, title);
  const products = b.blocks.filter(x => !/^shop\s+all\b/i.test(x.title)).map(x => ({ name: x.title, line: x.tagline, body: x.body }));
  const closer = b.blocks.find(x => /^shop\s+all\b/i.test(x.title));
  return { brand: b.brand, headline: b.copy.headline, subheadline: b.copy.subheadline, intro: b.copy.body, about: b.copy.intro,
    cta: b.copy.cta, products, ...(closer ? { closer: { title: closer.tagline ?? closer.title, line: closer.body } } : {}),
    motion: /\b(?:gif|animated|animation|cinemagraph|motion)\b/i.test(text) };
}

/** Words compared as a reader would: entities, quotes, dashes and spacing evened out. */
const plain = (s: string) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/[‘’`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ')
  .toLowerCase().trim().replace(/[.!]+$/, '');

/** Whether words came from the brief, or are the house's stock buttons. */
function fromBrief(words: string, brief: string) {
  const w = plain(words);
  return !w || plain(brief).includes(w) || ['shop now', 'shop all'].includes(w);
}

/** Content checked against the brief: any words not in it are dropped (never invented copy). */
export function checkContent(c: Content, brief: string): { content: Content; dropped: string[] } {
  const dropped: string[] = [];
  const keep = (v?: string) => { if (!v) return undefined; if (fromBrief(v, brief)) return v; dropped.push(v); return undefined; };
  return { dropped, content: { ...c, headline: keep(c.headline), subheadline: keep(c.subheadline), intro: keep(c.intro), about: keep(c.about), cta: keep(c.cta),
    products: c.products.filter(p => keep(p.name)).map(p => ({ ...p, line: keep(p.line), body: keep(p.body), cta: keep(p.cta) })),
    closer: c.closer && { title: keep(c.closer.title), line: keep(c.closer.line), body: keep(c.closer.body), cta: keep(c.closer.cta) } } };
}
