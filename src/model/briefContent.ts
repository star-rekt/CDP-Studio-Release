/** A brief's content by role (roles.ts): what assemble.ts matches to a design's slots. Read once
 *  per brief -- by Claude, verbatim, into this form (server/content.ts), the brief reader's
 *  (cdpBrief.ts) as the fallback -- and checked: words not in the brief are dropped. */
import { readCdpBrief } from './cdpBrief';

export type ContentProduct = { name: string; line?: string; body?: string; cta?: string; variant?: string;
  /** Its Backcountry style code, when the brief gives one: how its catalogue shots are known. */
  sku?: string;
  /** Its features, technologies or specs as the brief lists them ("ENDUROedge" / "2.2mm 48-Rockwell steel edges"): a
   *  spec section's callouts (design 3's, design 5's). */
  features?: { name: string; value?: string }[] };
export type Content = {
  brand: string; headline?: string; subheadline?: string; intro?: string; cta?: string;
  /** The campaign's offer, as the brief writes it ("Up to 40% off"): a sale banner's (none, the banner isn't used). */
  offer?: string;
  /** The brand's About boilerplate (a brand page's, not an email's intro). */
  about?: string;
  /** The products the brief features, in its order (an email's product sections, a story's frames). */
  products: ContentProduct[];
  closer?: { title?: string; line?: string; body?: string; cta?: string };
  /** The brief asks for motion (an animated / GIF hero, a video). */
  motion: boolean;
  /** The email's subject and preview, and a tagline the brief says must appear. */
  subject?: string; preview?: string; tagline?: string;
  /** Every piece of copy the brief supplies, each with the asset it's for: what the fill places by asset, and what's
   *  checked afterwards -- a line placed nowhere is listed in the Copy panel, never dropped quietly. */
  copy?: BriefLine[];
  /** Every asset the brief asks to be made, with its words that ask for it. */
  deliverables?: { asset: BriefAsset; count: number; evidence: string }[];
};
export type BriefAsset = 'email' | 'plp-card' | 'hp-card' | 'brand-page' | 'story' | 'paid-social' | 'social' | 'any' | 'other';
export type BriefLine = { for: BriefAsset; part?: string; role: string; text: string };
const ASSETS = new Set<string>(['email', 'plp-card', 'hp-card', 'brand-page', 'story', 'paid-social', 'social', 'any', 'other']);

/** The brief's kind of asset a format is. */
export function briefAssetOf(format: string): BriefAsset {
  return /^email|^secondary-email/.test(format) ? 'email' : /^plp-card/.test(format) ? 'plp-card' : /^hp-card/.test(format) ? 'hp-card'
    : /^(lp-|brand-billboard|cplp)/.test(format) ? 'brand-page' : format === 'paid-social-story' ? 'story' : /^paid-social/.test(format) ? 'paid-social' : 'other';
}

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
    products: c.products.filter(p => keep(p.name)).map(p => ({ ...p, line: keep(p.line), body: keep(p.body), cta: keep(p.cta),
      features: (Array.isArray(p.features) ? p.features : []).filter(f => f && typeof f.name === 'string' && keep(f.name))
        .map(f => ({ name: f.name.trim(), value: typeof f.value === 'string' ? keep(f.value.trim()) : undefined })) })),
    closer: c.closer && { title: keep(c.closer.title), line: keep(c.closer.line), body: keep(c.closer.body), cta: keep(c.closer.cta) },
    subject: keep(c.subject), preview: keep(c.preview), tagline: keep(c.tagline), offer: keep(c.offer),
    copy: (Array.isArray(c.copy) ? c.copy : []).filter(l => l && typeof l.text === 'string' && l.text.trim())
      .map(l => ({ for: (ASSETS.has(l.for) ? l.for : 'any') as BriefAsset, part: typeof l.part === 'string' ? l.part : '', role: String(l.role || 'body'), text: l.text.trim() }))
      .filter(l => !!keep(l.text)),
    // An asset counts as asked for only on the brief's own words.
    deliverables: (Array.isArray(c.deliverables) ? c.deliverables : []).filter(d => d && ASSETS.has(d.asset) && typeof d.evidence === 'string'
      && d.evidence.trim().length > 3 && fromBrief(d.evidence, brief)).map(d => ({ asset: d.asset, count: Math.max(1, Math.min(20, Math.round(Number(d.count) || 1))), evidence: d.evidence })) } };
}

/** The formats the assets Claude read from the brief are made as, with how many: an asset kind the brief asks for
 *  (with its own words as evidence, checkContent) that the brief reader's labels missed is built too. A story brings
 *  the paid set with it, as the brief reader's does (2026-11-11). */
export function deliverableFormats(c: Content): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (f: string, n = 1) => { out[f] = Math.max(out[f] ?? 0, n); };
  const paid = () => ['paid-social-1x1', 'paid-social-4x5', 'paid-social-9x16'].forEach(f => add(f));
  for (const d of c.deliverables ?? []) {
    if (d.asset === 'email') add('email-body', d.count);
    else if (d.asset === 'plp-card') { add('plp-card-desktop', d.count); add('plp-card-mobile', d.count); add('plp-card-files', d.count); }
    else if (d.asset === 'hp-card') { add('hp-card', d.count); add('hp-card-4x3', d.count); }
    else if (d.asset === 'brand-page') { add('lp-desktop'); add('lp-mobile'); }
    else if (d.asset === 'story') { add('paid-social-story', d.count); paid(); }
    else if (d.asset === 'paid-social' || d.asset === 'social') paid();
  }
  return out;
}
