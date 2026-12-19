/** A CDP brief, read as the Wrike CDP forms write it.
 *
 *  Three forms are in use (CDP Vendor Campaign, General Creative Request, and
 *  the newer one with Channel Deliverables), all labelled fields. What's built
 *  comes from Channel Deliverables and the Contractual Obligations' list, not
 *  from WHERE: WHERE disagrees with them often (Patagonia Down has a CPLP in
 *  its obligations and none in WHERE), so it's only used when neither lists
 *  anything. Quantities are in the words ("Email x2", "3 vertical frames").
 *
 *  Briefs are corrected in place with dated "Update" blocks lower down, and
 *  the November Rossignol rejection came from the earlier fields being built
 *  instead. So a copy line read later in the brief wins over an earlier one,
 *  and a placeholder ("[TO CONFIRM…]", "[NOT SPECIFIED…]") is never copy.
 *
 *  Same rules as brief.ts: keywords, never a required shape; anything missing
 *  is a gap to report, not a stop. */

export type CdpCopy = { subject?: string; preview?: string; cta?: string; cta2?: string; headline?: string; subheadline?: string; body?: string;
  /** The brand page's introduction, and its heading ("Intro copy (ABOUT VALLON): …"). */
  intro?: string; introTitle?: string };

/** A story slide as the brief scripts it: its line, a second line or a list ("1 Base… / 2 Mid… / 3 Shell…"), and
 *  its own button or link sticker ("+ link sticker "Shop PEARL iZUMi""). No line of its own (a list): headline ''. */
export type CdpSlide = { headline: string; body?: string; cta?: string };

export type CdpBrief = {
  brand: string;
  /** BC (Backcountry) or CC (Competitive Cyclist). */
  site: 'BC' | 'CC' | '';
  /** What's asked for, in CDP Studio's formats. */
  deliverables: { format: string; count: number; evidence: string; note?: string }[];
  /** What its WHERE ticks, in formats -- and whether it ticks "Other" (described elsewhere): what an asset found only by
   *  Claude's reading must be among to be made (Studio Create). Undefined when the brief has no WHERE. */
  where?: { formats: string[]; other: boolean };
  copy: CdpCopy;
  /** The story's slides in order, as the brief scripts them. */
  slides: CdpSlide[];
  /** Words the vendor requires verbatim ("About Rossignol"). */
  mandated?: string;
  skus: { sku: string; label?: string }[];
  /** The SKUs its Featured SKUs field lists for the email (not the comments'): the email's product grid. */
  featured: { sku: string; label?: string }[];
  /** The PLP cards' categories and flight dates, as written. */
  plpTargeting?: string;
  /** The brand page's category cards, in order, as the brief names them ("Viz nav categories: Skis / Ski Boots"). */
  nav: string[];
  /** The email's copy blocks, in order (Featured SKUs: "Soul 102" / its line / its paragraph);
   *  a "Shop All …" block is the email's closer. */
  blocks: CdpBlock[];
  /** A theme email's theme, when the brief is one: its intro section (an email template theme). */
  theme?: 'new-arrivals' | 'bestsellers' | 'gearhead' | 'new-gear';
};

export type CdpBlock = { title: string; tagline?: string; body?: string };

/** A line that is only product codes (the SKU list above the copy blocks). */
const CODES = /^(?:[A-Z]{3}[A-Z0-9]{4}(?:-[A-Z0-9]{2,12}){0,2}[\s,;/]*)+$/;

/** Copy blocks: a short title (no full stop, no "label:"), then a short line, then a paragraph. */
export function blocksIn(section: string): CdpBlock[] {
  const out: CdpBlock[] = [];
  let cur: CdpBlock | undefined;
  // Where the brief marks the email's copy ("Email copy blocks:", "EMAIL COPY", "Email"), it starts there.
  const lines = section.split('\n').map(l => clean(l).replace(/\*\*/g, ''));
  const mark = lines.map((l, i) => /^(?:e-?mail\s+copy(?:\s+blocks?)?|copy\s+blocks?|e-?mail)\b[^:]{0,40}:?$/i.test(l) && l.length < 50 ? i : -1).filter(i => i >= 0).at(-1);
  for (const line of mark === undefined ? lines : lines.slice(mark + 1)) {
    // Not copy: product lines (a code first), a list's label, the subject and preview.
    if (!line || /^\[/.test(line) || CODES.test(line) || /^[A-Z]{3}[A-Z0-9]{4}\b/.test(line) || /^[A-Z0-9]{5,9}\s+[–-]\s+/.test(line)
      || /:$/.test(line) || /^(?:subject|preview|pre-?header|button|cta|sl|ph)\b[^:]{0,20}:/i.test(line)) continue;
    const titleish = line.length <= 45 && !/[.!?]$/.test(line) && !/:\s/.test(line);
    if (titleish && (!cur || cur.tagline || cur.body)) { cur = { title: line.split(/\s+[–-]\s+/)[0].trim() }; out.push(cur); continue; }
    if (!cur) continue;
    if (!cur.tagline && line.length <= 70) cur.tagline = line;
    else cur.body = cur.body ? `${cur.body} ${line}` : line;
  }
  return out.filter(b => b.tagline || b.body);
}

/** Whether this reads as a CDP brief (any of its forms). */
export const isCdpBrief = (text: string) =>
  /\bCDP\s*Brand\b|\b(CDP|MDF)\s*[-–]\s*Vendor\s*Campaign\b|\bCDP\s*\|\s*\w|\bCDP\s+Contractual\s+Obligations\b|\bChannel\s+Deliverables\b[\s\S]{0,4000}\b(CPLP|PLP\s*Card)\b/i.test(text);

/** The form's labels, so a field's value runs to the next one. */
const LABELS: [string, RegExp][] = [
  ['owner', /^(brief\s+owner|requestor)\b/i],
  ['site', /^what\s+site\b/i],
  ['revenue', /^expected\s+revenue\b/i],
  ['description', /^(brief|request)\s+description\b/i],
  ['figma', /^figma(\s+board)?(\s+link)?\b\s*:?\s*$/i],
  // (An MDF vendor form is the same form, its labels MDF's.)
  ['brand', /^(cdp|mdf)\s+brand\b/i],
  ['where', /^where\s*\?/i],
  ['hp', /^homepage\s+placement\b/i],
  ['plp', /^plp\s+cards\s+targeted\b/i],
  ['hr', /^hr\s+banners\s+targeted\b/i],
  ['rules', /^rules\s+pages?\b/i],
  ['skus', /^featured\s+skus\b/i],
  ['insight', /^campaign\s+insight\b/i],
  ['search', /^targeted\s+search\s+terms\b/i],
  ['obligations', /^(cdp|mdf)\s+contractual\s+obligations\b/i],
  ['site-experience', /^site\s+experience\b/i],
  ['channels', /^channel\s+deliverables\b/i],
  ['where-brand', /^where\s+on\s+brand\s+page\b/i],
  ['gh', /^gh\s+to\s+be\s+featured\b/i],
  ['videos', /^(about|campaign)\s+page\s+video\s+links\b/i],
  ['pitchbacks', /^organic\s+social\s+pitchbacks\b/i],
  ['teams', /^teams\s+inv(ol|lo)ved\b/i],
  ['comments', /^comments\b/i],
  ['attachments', /^attachments\b\s*:?\s*$/i],
];

const clean = (line: string) => line.replace(/ /g, ' ').replace(/^[\s•\-–*·>]+/, '').trim();

function sections(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  let key = 'head';
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw);
    const hit = LABELS.find(([, re]) => re.test(line));
    if (hit) {
      key = hit[0];
      // A value on the label's own line, after its colon or question mark.
      const rest = line.replace(/^[^:?]*[:?]\s*/, '').replace(/^\)?\s*:?\s*/, '');
      out[key] = (out[key] ? out[key] + '\n' : '') + (rest !== line ? rest : '');
      continue;
    }
    out[key] = (out[key] ? out[key] + '\n' : '') + line;
  }
  for (const k of Object.keys(out)) out[k] = out[k].trim();
  return out;
}

/** What a deliverable's name is, in CDP Studio's formats. Custom slugs are
 *  asked-for types with no CDP design yet: the plan lists them to size. */
const KINDS: { re: RegExp; formats: string[]; name: string }[] = [
  { re: /^(?:organic\s+social\b[^:]*|(?:ig|instagram)\s+stor(?:y|ies)|stor(?:y|ies)\b)/i, formats: ['paid-social-story', 'paid-social-1x1', 'paid-social-4x5', 'paid-social-9x16'], name: 'IG Story' },
  { re: /^secondary\s+e-?mails?\b/i, formats: ['secondary-email'], name: 'Secondary email' },
  { re: /^(?:primary\s+|paid\s+dedicated\s+|dedicated\s+)?e-?mails?\b/i, formats: ['email-body'], name: 'Email' },
  { re: /^(?:cplp|brand\s+(?:landing\s+)?page|(?:campaign\s+)?landing\s+page)\b/i, formats: ['lp-desktop', 'lp-mobile'], name: 'CPLP' },
  { re: /^plp\s+cards?\b/i, formats: ['plp-card-desktop', 'plp-card-mobile', 'plp-card-files'], name: 'PLP Card' },
  { re: /^paid\s+social\b/i, formats: ['paid-social-1x1', 'paid-social-4x5', 'paid-social-9x16'], name: 'Paid Social' },
  { re: /^(?:hp|home\s*page)\s+cards?\b/i, formats: ['hp-card', 'hp-card-4x3'], name: 'HP Card' },
  { re: /^brand\s+billboard\b/i, formats: ['brand-billboard'], name: 'Brand Billboard' },
  { re: /^(?:pdp\s+)?a\s*\+(?:\s+content)?/i, formats: ['pdp-a-plus'], name: 'PDP A+ Content' },
  { re: /^gt(?:\s+banners?)?\b/i, formats: ['gt'], name: 'GT Banner' },
  { re: /^(?:text|tex)\s+banners?\b/i, formats: ['text-banner', 'text-banner-mobile'], name: 'Text Banner' },
];

/** Numbers in a deliverable's words that are not counts: aspect ratios and sizes ("9:16", "1080x1920"), prices,
 *  percentages, dates ("3 vertical 9:16 frames" read as 16 stories). */
const NOT_COUNTS = /\b\d+\s*[:x×]\s*\d+\b|\$\s*\d[\d,.]*|\b\d[\d,.]*\s*(?:%|px\b)|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/gi;
/** The most of one deliverable a brief plausibly asks for: a reading above it is a misread, not an ask. */
const MOST = 10;

/** How many a piece asks for: "x2", "2x", "Email: x1", "1 HP card", "1 set, 3 frames". */
function countOf(text: string, story: boolean): number {
  const t = text.replace(NOT_COUNTS, ' ');
  if (story) {
    const frames = /(\d+)\s*(?:vertical\s+)?(?:slides?|frames?)\b/i.exec(t) ?? /\bx\s*(\d+)\s*(?:slides?|frames?)/i.exec(t);
    const sets = /(\d+)\s*sets?\b/i.exec(t);
    return Math.min(20, (frames ? Number(frames[1]) : 3) * (sets ? Number(sets[1]) : 1));
  }
  const n = /^(\d+)\s+\D/.exec(t) ?? /\bx\s*(\d+)\b|\b(\d+)\s*x\b|:\s*x?\s*(\d+)\b/i.exec(t);
  return n ? Math.max(1, Math.min(20, Number(n[1] ?? n[2] ?? n[3]))) : 1;
}

/** The count a piece asks for, held to MOST: an extreme reading falls back to the default (a story's 3 frames, else 1)
 *  with a note for the report, so a misread never builds a pile of assets. */
export function askedCount(text: string, story: boolean, nth = 0): { count: number; note?: string } {
  const read = Math.max(countOf(text, story), nth), fallback = story ? 3 : 1;
  return read > MOST ? { count: fallback, note: `read as ${read}, more than ${MOST}: ${fallback} made, check the brief` } : { count: read };
}

/** The deliverables a block names. A line can name several ("CPLP x1, HP Card
 *  x1, Email x1"), and a deliverable's details can run on after commas
 *  ("Organic Social (Instagram Story): 1 set, 3 vertical frames"), so each line
 *  is cut into pieces, a piece naming a deliverable starts one, and the pieces
 *  after it are its details. "No IG Story" names nothing. */
function deliverablesIn(block: string) {
  const found = new Map<string, { format: string; count: number; evidence: string; note?: string }>();
  for (const raw of block.split('\n')) {
    const segments: { kind: (typeof KINDS)[number]; text: string }[] = [];
    // A "no" (or "not", "N/A", "without") covers the rest of its sentence: "No brand page, HP card, PLP card or video"
    // names none of them (it added an HP card and a PLP card to two email-and-story briefs).
    for (const sentence of clean(raw).replace(/^\*+|\*+$/g, '').split(/\.\s+/)) {
      let negated = false;
      for (const bit of sentence.split(/,\s+|;\s*/)) {
        // "CDP Deliverables: 1 CPLP (brand page)": the label off, the count kept.
        const piece = bit.trim().replace(/^[^:]{0,40}\bdeliverables?\b[^:]*:\s*/i, '');
        if (/^(?:no|not|n\/a|without)\b/i.test(piece)) negated = true;
        const named = piece.replace(/^\d+\s+/, '');
        let kind = negated ? undefined : KINDS.find(k => k.re.test(named));
        // "Email: 1 secondary email, …" is the secondary email, not a primary one besides it.
        if (kind?.name === 'Email' && /\bsecondary\s+e-?mails?\b/i.test(piece)) kind = KINDS.find(k => k.name === 'Secondary email');
        if (kind) segments.push({ kind, text: piece });
        else if (segments.length && !negated) segments[segments.length - 1].text += `, ${piece}`;
      }
    }
    for (const { kind, text } of segments) {
      // A numbered send ("Email 3 (Travel) - Jan 26") means at least that many: three listed one per line are three.
      const nth = /^(?:primary\s+)?e-?mail\s+#?(\d{1,2})\b(?!\s*[x×%])/i.exec(text.replace(/^\d+\s+/, ''))?.[1];
      const story = kind.formats[0] === 'paid-social-story', { count, note } = askedCount(text, story, nth ? Number(nth) : 0);
      // A story brings the paid set with it (the user, 2026-11-11): one of each size beside its frames.
      for (const format of kind.formats) {
        const own = !story || format === 'paid-social-story', n = own ? count : 1;
        const had = found.get(format);
        // The same thing named twice (the list, then its details) is one ask.
        found.set(format, { format, count: Math.max(had?.count ?? 0, n), evidence: had?.evidence ?? text.slice(0, 160),
          ...(own && note ? { note } : had?.note ? { note: had.note } : {}) });
      }
    }
  }
  return [...found.values()];
}

/** A copy line's value: unquoted, without the editor's notes, never a placeholder. */
function value(s: string): string | undefined {
  const v = s.replace(/[\u200B-\u200F\u2060\uFEFF]/g, '').replace(/\s*\((?:corrected|added|updated|see|was|this is)[^)]*\)\s*$/i, '')
    .replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').trim();
  return !v || /^\[|^tbd\b|^n\/?a$|^(?:not\s+(?:supplied|specified|provided)|incomplete|to\s+confirm|missing)\b/i.test(v) ? undefined : v;
}

// A label may name its asset first ("Hero CTA:", "Email subject line:"), and a note in brackets before the colon
// ("Subject line (FORM suggested):").
const COPY: [keyof CdpCopy, RegExp][] = [
  ['subject', /^(?:e-?mail\s+)?(?:subject(?:\s+line)?|sl)(?:\s*\([^)]*\))?\s*[:\-–]\s*(.+)$/i],
  ['preview', /^(?:e-?mail\s+)?(?:preview|pre-?header|ph)(?:\s+text)?(?:\s*\([^)]*\))?\s*[:\-–]\s*(.+)$/i],
  ['cta2', /^(?:secondary\s+(?:cta|button)(?:\s+copy)?|(?:button|cta)\s*2(?:\s+copy)?)\s*[:\-–]\s*(.+)$/i],
  ['cta', /^(?:(?:primary|hero|e-?mail)\s+)?(?:button(?:\s+copy)?|cta(?:\s+copy)?)(?:\s*\([^)]*\))?\s*[:\-–]\s*(.+)$/i],
  ['subheadline', /^(?:hero\s+)?sub\s*-?\s*head(?:line|er)?(?:\s+text)?\s*[:\-–]\s*(.+)$/i],
  ['headline', /^(?:hero\s+headline|headline|below\s+hero\s+image)\s*[:\-–]\s*(.+)$/i],
  ['body', /^hero\s+body(?:\s+copy)?\s*[:\-–]\s*(.+)$/i],
];

/** A subject or preview label alone on its line (the CDP form's "SUBJECT LINE", "PREVIEW TEXT"): its words are the
 *  line right under it -- not one further down, which is the next field or heading when it's left empty. */
const ALONE: [keyof CdpCopy, RegExp][] = [
  ['subject', /^(?:e-?mail\s+)?(?:subject(?:\s+line)?|sl)\s*:?$/i],
  ['preview', /^(?:e-?mail\s+)?(?:preview(?:\s+text)?|pre-?header(?:\s+text)?|ph)\s*:?$/i],
];
/** "SL: … Preview: …" on one line: cut before the preview's label. */
const SECOND_LABEL = /\s+(?=(?:preview|pre-?header|ph)(?:\s+text)?\s*:)/i;

/** Backcountry SKUs and style codes, with the words beside them where the
 *  brief gives some ("RAPMR03 – SOUL 102"). Upper case, or after "item #". */
export function skusIn(text: string): { sku: string; label?: string }[] {
  const out = new Map<string, string | undefined>();
  const re = /(?:\b(?:item|sku|style)\s*#?\s*:?\s*([a-z]{3}[a-z0-9]{4}(?:-[a-z0-9]{1,10}){0,2})\b)|\b([A-Z]{3}[A-Z0-9]{4}(?:-[A-Z0-9]{1,10}){0,2})\b/gi;
  for (const line of text.split('\n')) {
    for (const m of line.matchAll(re)) {
      const raw = m[1] ?? m[2];
      // Upper-case codes only, unless it was introduced as an item or a SKU.
      if (!m[1] && raw !== raw.toUpperCase()) continue;
      // A style code has a digit (RAPMR03) -- or is all letters with its colour and size after it (Columbia's
      // COLZDPT-BLA-M): either way not a capitalised word.
      if (!/\d/.test(raw.slice(3, 7)) && (raw.match(/-/g) ?? []).length < 2) continue;
      const sku = raw.toUpperCase();
      const label = line.replace(m[0], '').replace(/^[\s\-–:|•*]+|[\s\-–:|•*]+$/g, '').slice(0, 80) || undefined;
      if (!out.has(sku) || (!out.get(sku) && label)) out.set(sku, label);
    }
  }
  return [...out].map(([sku, label]) => ({ sku, ...(label ? { label } : {}) }));
}

/** The template theme a brief names, if it's a theme email. */
const themeOf = (words: string): CdpBrief['theme'] =>
  /\bnew\s+arrivals?\b/i.test(words) ? 'new-arrivals' : /\bbest\s*-?sellers?\b/i.test(words) ? 'bestsellers'
    : /\bgear\s*head\s+picks?\b|\bgh\s+picks?\b/i.test(words) ? 'gearhead'
    : /\bnew\s+gear\b|\bfresh\s+markdowns?\b/i.test(words) ? 'new-gear' : undefined;

/** A brief, with its campaign's title (Wrike's project name): a theme email is named for its theme. */
export function readCdpBrief(text: string, title = ''): CdpBrief {
  const s = sections(text);
  const brand = (s.brand ?? '').split('\n')[0].trim();
  const site = /\bCC\b|competitive\s*cyclist/i.test(s.site ?? '') ? 'CC' : /\bBC\b|backcountry/i.test(s.site ?? '') ? 'BC' : '';

  const stated = deliverablesIn([s.channels, s.obligations, s['site-experience']].filter(Boolean).join('\n'));
  // What WHERE ticks is asked for too, where the lists below it leave it out (a PLP card, PDP A+ content) -- an email
  // there met by the secondary email the lists name.
  const where = deliverablesIn(s.where ?? '');
  const whereOf = s.where?.trim() ? { formats: where.map(w => w.format), other: /\bother\b/i.test(s.where) } : undefined;
  const missing = where.filter(w => !stated.some(d => d.format === w.format) && !(w.format === 'email-body' && stated.some(d => d.format === 'secondary-email')));
  const listed = stated.length ? [...stated, ...missing.map(w => ({ ...w, evidence: `WHERE: ${w.evidence}` }))] : where;
  // A General Creative Request lists its pieces in its description.
  const deliverables = listed.length ? listed : deliverablesIn(s.description ?? '');
  // A CPLP is its modules, each an asset (Cplp.tsx), the page their preview: the billboard always;
  // a callout for each side the brief names ("Callout 1 Full-width Left / Right"); a category card per
  // viz nav category ("Skis / Women's Skis / Ski Boots / Shop All", else three) when it asks for a
  // collection or cards. (The brand's logo PNGs are the brand's own files, not a design.)
  if (deliverables.some(d => d.format === 'lp-desktop')) {
    const add = (format: string, count: number, evidence: string) => {
      if (count > 0 && !deliverables.some(d => d.format === format)) deliverables.push({ format, count, evidence });
    };
    const sides = ['left', 'right'].filter(side => new RegExp(`callout[^,\\n]*\\b${side}\\b`, 'i').test(text)).length;
    const nav = /viz(?:ual)?\s+nav[^:\n]*:\s*([^\n]+)/i.exec(text)?.[1].split(/\s*[\/,|]\s*/).filter(Boolean) ?? [];
    add('brand-billboard', 1, 'CPLP: the brand billboard (hero)');
    if (/callout/i.test(text)) { add('cplp-callout', Math.max(1, sides), 'CPLP: callouts'); add('cplp-callout-mobile', Math.max(1, sides), 'CPLP: callouts, mobile'); }
    // "No tiles" is none (Columbia's "custom rules page with just amazepuff styles, no tiles").
    const noCards = /\bno\s+(?:category\s+)?(?:tiles|cards)\b/i.test(text);
    // (Read without web addresses -- a link's "categoryPathId" asks for nothing -- or the form's own field label, "PLP Cards
    // Targeted to these categories".)
    const asked = text.replace(/https?:\/\/\S+/g, '').replace(/PLP\s+Cards?\s+Targeted\s+to\s+these\s+categor\w*/gi, '');
    if (!noCards && /collection|categor|viz(?:ual)?\s+nav|cplp\s+cards?|tiles?/i.test(asked)) add('cplp-card', Math.min(8, nav.length || 3), 'CPLP: tiles');
  }

  // Later lines win: the dated updates sit below the fields they correct.
  const copy: CdpCopy = {};
  const slides: CdpSlide[] = [];
  let alone: keyof CdpCopy | undefined;
  for (const raw of text.split('\n')) {
    const line = clean(raw).replace(/\*\*/g, '');
    // The line under a label alone: its words, unless it's another label, a numbered heading or a label of its own.
    if (alone) {
      const v = !ALONE.some(([, re]) => re.test(line)) && !/^\d+[.)]\s/.test(line) && !/:$/.test(line) ? value(line) : undefined;
      if (v) copy[alone] = v;
    }
    alone = ALONE.find(([, re]) => re.test(line))?.[0];
    for (const piece of line.split(SECOND_LABEL)) for (const [key, re] of COPY) {
      const m = re.exec(piece);
      const v = m && value(m[1]);
      if (v) copy[key] = v;
    }
    // "Intro copy (ABOUT VALLON): Original eyewear…": the brand page's introduction and its heading.
    const intro = /^(?:brand\s+)?intro(?:duction)?(?:\s+copy)?\s*(?:\(([^)]*)\))?\s*[:\-–]\s*(.{40,})$/i.exec(line);
    if (intro && value(intro[2]) && !copy.intro) { copy.intro = value(intro[2]); if (intro[1]) copy.introTitle = value(intro[1]); }
    // "Slide 1: "For Every Turn." / The all-new…", or several "Frame n:" on one line.
    for (const m of line.matchAll(/\b(?:slide|frame)\s*(\d+)\s*:\s*(.+?)(?=\b(?:slide|frame)\s*\d+\s*:|$)/gi)) {
      const at = Number(m[1]) - 1;
      if (at < 0 || at > 19) continue;
      const said = m[2].trim().replace(/[.;,]\s*$/, '');
      const cta = /\b(?:sticker|cta|button)\s*:?\s*["“]([^"”]+)["”]/i.exec(said)?.[1].trim();
      let slide: CdpSlide;
      const q = /^["“]([^"”]+)["”]\s*(.*)$/.exec(said);
      if (q) {
        // Quoted from the start: the quote is the slide's words. Three or more " / " parts in it are a list (its body,
        // a line each); two are its line and second line; " / " after the quote is a second line too.
        const items = q[1].split(/\s+\/\s+/).map(x => x.trim()).filter(Boolean);
        const after = /^\/\s*(.+)$/.exec(q[2])?.[1]?.trim();
        slide = items.length > 2 ? { headline: '', body: items.join('\n') }
          : { headline: items[0] ?? '', ...(items[1] ?? after ? { body: items[1] ?? after } : {}) };
      } else {
        const [head, ...rest] = said.split(/\s+\/\s+/);
        // The quoted words are the slide's line; what follows " / " is its second line.
        const quoted = /["“]([^"”]+)["”]/.exec(head)?.[1];
        slide = { headline: (quoted ?? head).trim(), ...(rest.length ? { body: rest.join(' / ').trim() } : {}) };
      }
      slides[at] = { ...slide, ...(cta ? { cta } : {}) };
    }
  }

  const mandated = /mandated\s+brand\s+copy[^\n]*\n?\s*["“]?([^\n]{40,})/i.exec(text)?.[1]?.replace(/["”]\s*$/, '').trim();
  return {
    where: whereOf,
    brand, site, deliverables, copy, slides: slides.filter(Boolean), mandated,
    // Updates in the comments list products too (Rossignol's Oct 26 list).
    skus: skusIn([s.skus, s.comments].filter(Boolean).join('\n')),
    featured: skusIn(s.skus ?? ''),
    plpTargeting: s.plp || undefined,
    nav: /viz(?:ual)?\s+nav[^:\n]*:\s*([^\n]+)/i.exec(text)?.[1].split(/\s*[\/,|]\s*/).map(x => x.trim()).filter(Boolean) ?? [],
    blocks: blocksIn(s.skus ?? ''),
    theme: themeOf(title),
  };
}
