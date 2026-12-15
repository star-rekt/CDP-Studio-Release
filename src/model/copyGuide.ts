/** Backcountry's Copy Style Guide (Figma "Copy Style Guide": Intro, BC Site Assets, BC Channel Comms) as rules the app
 *  applies to the copy it writes -- Backcountry's and the brand's alike, brands being part of the Backcountry offering
 *  (the user, 2026-12-15) -- unless the brief makes the words a hard rule (brand-approved, verbatim). Every change is
 *  kept with the words it replaced, so the Copy panel puts the brief's original back in one click. No Claude call.
 *
 *  What each role gets (the guide's rules; "~" counts are its own):
 *  - header (a headline, a section or card title) and button: Title Case -- a lowercase word raised, never a capital
 *    lowered ("Up To" and "Up to" both stand; the guide's own pages write both).
 *  - email-button (an email's call to action): full caps (Channel Comms, Promo Email: "CTA: Full caps").
 *  - subheader (a line under a headline): sentence case, no end punctuation.
 *  - body (a paragraph, a product's line) and subject (an email's subject line and preview): sentence case.
 *  - legal: one sentence takes no full stop ("Exclusions apply"); more than one ends with one ("Prices as marked. Ends 12/1.").
 *  - label (an eyebrow, a callout) and offer: the house rules only, their case as the design sets it.
 *  - name (a product's name) and keep (store chrome): never touched -- a name is as catalogued.
 *  House rules, every role but name and keep: ranges with an en dash (20–30%), dates 10/9, times 8pm, Full-Price,
 *  cash back, one-word gear terms (Midlayers, Baselayers, Daypacks), the Oxford comma (none before "&"), and quotes
 *  attributed “…” —Name.
 *  Sentence case only lowers a line written in Title Case, and never a proper noun: the brand's and its products' words,
 *  a word with a capital inside it (StretchDown) or in capitals (VALLON), and any word the brief itself capitalises
 *  mid-sentence (Mountain Hardwear, Gearhead). */

/** The guide as Claude is told it, wherever Claude writes or fits copy (compose.ts, socialCopy.ts, fitCopy.ts): its voice,
 *  its case and house rules, and its lengths. What Claude writes is held to the rules again in code (styleLine) -- this
 *  is so it's written that way in the first place. */
export const GUIDE_RULES = `Backcountry's copy style guide -- for every line you write, the brand's copy included:
- Voice: humble experts, witty and sharp, approachable and real; relaxed and spirited, like a chairlift conversation with someone stoked to be there. Clever, not corny. Never condescending, cheesy, over-eager, judgmental or overly technical; never assume gender, ability or expertise.
- Case: headlines, titles and buttons in Title Case; subheads in sentence case with no end punctuation; body copy, email subject lines and preview text in sentence case.
- The Oxford comma ("camp, hike, and bike"); with an ampersand, none ("camp, hike & bike"). Ranges with an en dash (20–30% off). Dates as 10/9, times as 8pm. "Full-Price", "cash back", one-word gear terms (Midlayers, Baselayers, Daypacks).
- A product's name exactly as given, never shortened.`;
/** The guide's lengths, in characters (its own "~" counts), by what the line is. */
export const GUIDE_LENGTHS = `Lengths (the guide's, in characters): email subject line ~40 and preview text ~40 (an emoji in one of them, not both); PLP card headline ~30, subhead ~45; homepage card headline ~20, subhead ~30; text banner headline ~30; a page's section header ~25, its subhead ~35.`;

export type GuideRole = 'header' | 'subheader' | 'body' | 'subject' | 'button' | 'email-button' | 'legal' | 'label' | 'offer' | 'name' | 'keep';
export type GuideContext = {
  /** Words never lowered (lowercased, without a possessive). */
  proper: Set<string>;
  /** Names never lowered, found by their span (the brand's, its products', the brief's proper nouns). */
  phrases: RegExp[];
  /** Words the brief makes a hard rule (brand-approved, verbatim): never changed. */
  hard: (text: string) => boolean;
};
export type Styled = { text: string; rules: string[] };

/** A container's kind (src/sheet/contracts.ts) as the guide's role. */
export function guideRole(kind: string): GuideRole {
  switch (kind) {
    case 'headline': return 'header';
    case 'line': return 'subheader';
    case 'paragraph': case 'product-line': return 'body';
    case 'button': return 'button';
    case 'legal': return 'legal';
    case 'offer': return 'offer';
    case 'eyebrow': case 'callout': return 'label';
    case 'product-name': return 'name';
    default: return 'keep';
  }
}

// ---- The house rules ----
const MONTHS: Record<string, number> = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
const MONTH = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec';
const ORD = '(?:st|nd|rd|th)?';
const DATE = new RegExp(`\\b(${MONTH})\\.?\\s+(\\d{1,2})${ORD}(?:\\s*[-–—]\\s*(?:(${MONTH})\\.?\\s+)?(\\d{1,2})${ORD})?(?:,?\\s+(\\d{4}))?(?![\\d:])`, 'g');
// A number (a price, a percentage, a date, a time) to another: an en dash, no spaces. Never a phone number, a SKU or a
// code (a letter or another hyphen against either end), never "2-Day".
const NUM = '\\$?\\d+(?:[.,]\\d+)?(?:/\\d{1,2}(?:/\\d{2,4})?)?%?(?:am|pm)?';
const RANGE = new RegExp(`(?<![\\w/.$-])(${NUM})\\s*(?:-|—|–|\\s-\\s)\\s*(${NUM})(?![\\w/-])`, 'gi');
const TIME = /\b(\d{1,2})(?::(\d{2}))?\s?(?:([ap])\.\s?m\.|([ap])\s?m)(?![a-z])/gi;

function house(t: string, rules: Set<string>): string {
  const was = t;
  const say = (rule: string, before: string, after: string) => { if (before !== after) rules.add(rule); return after; };
  // Dates: 10/9 (a range 10/9–10/12; a year kept: 10/9/2026).
  t = say('date as 10/9', t, t.replace(DATE, (_m, mon: string, d: string, mon2: string | undefined, d2: string | undefined, y: string | undefined) => {
    const m = MONTHS[mon.toLowerCase()], m2 = mon2 ? MONTHS[mon2.toLowerCase()] : m;
    return `${m}/${+d}${d2 ? `–${m2}/${+d2}` : ''}${y ? `/${y}` : ''}`;
  }));
  // Times: 8pm, 8:30pm.
  // ("8 p.m." ending a sentence keeps its full stop.)
  t = say('time as 8pm', t, t.replace(TIME, (m: string, h: string, mm: string | undefined, dotted: string | undefined, ap: string | undefined, at: number, all: string) =>
    `${+h}${mm ? `:${mm}` : ''}${(dotted ?? ap)!.toLowerCase()}m${dotted && /^\s*(\n|$)/.test(all.slice(at + m.length)) ? '.' : ''}`));
  // Ranges: en dash.
  t = say('en dash', t, t.replace(RANGE, (_m, a: string, b: string) => `${a}–${b}`));
  // Full-Price (not Full Price or Full-Priced); cash back (two words); Midlayers, Baselayers, Daypacks (one word).
  t = say('Full-Price', t, t.replace(/\b(f)ull[ -](p)ric(?:e|ed)\b/gi, (_m, f: string, p: string) => `${f}ull-${p}rice`));
  t = say('cash back', t, t.replace(/\b(c)ash-?(b)ack\b/gi, (_m, c: string, b: string) => `${c}ash ${b === 'B' ? 'B' : 'b'}ack`));
  t = say('one-word gear terms', t, t.replace(/\b(m)id[ -](l)ayer(s?)\b/gi, (_m, m: string, _l: string, s: string) => `${m}idlayer${s}`)
    .replace(/\b(b)ase[ -](l)ayer(s?)\b/gi, (_m, b: string, _l: string, s: string) => `${b}aselayer${s}`)
    .replace(/\b(d)ay[ -](p)ack(s?)\b/gi, (_m, d: string, _p: string, s: string) => `${d}aypack${s}`));
  // The Oxford comma: "camp, hike, and bike" -- a list (it opens the line or follows a word that leads one in), never
  // a clause ("If it's cold, layer up and go"); none before an ampersand ("camp, hike & bike").
  t = say('Oxford comma', t, t.replace(OXFORD, (m, lead: string, x: string, y: string, and: string, z: string) =>
    PRONOUN.test(`${x} ${y}`) ? m : `${lead}${x}, ${y}, ${and} ${z}`));
  t = say('no Oxford comma before &', t, t.replace(/(,[^,&]+),\s+&\s/g, '$1 & '));
  // A quote's attribution: end quote, space, em dash, name.
  t = say('quote attribution', t, t.replace(/([”"])\s*(?:-{1,2}|–|—)\s*(?=\p{Lu})/gu, '$1 —'));
  return t === was ? was : t;
}
const ITEM = `[\\p{L}][\\p{L}'’-]*(?: [\\p{L}][\\p{L}'’-]*)?`;
const OXFORD = new RegExp(`(^|: |\\b(?:on|for|in|of|with|from|shop|including|like|plus|featuring|across|the|your|our|all|every|new) )(${ITEM}), (${ITEM}) (and|or) (\\p{L}[\\p{L}'’-]*)`, 'giu');
const PRONOUN = /\b(i|you|we|they|he|she|it|it's|its|that|this|is|are|was|be)\b/i;

// ---- Case ----
// A word: letters and digits, an apostrophe, a hyphen, a mark; a full stop only inside one (L.L.Bean, backcountry.com).
const WORD = /[\p{L}\p{N}](?:[\p{L}\p{N}\p{M}'’\-™®©#@]|\.(?=\p{L}))*/gu;
const MINOR = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'so', 'yet', 'as', 'at', 'by', 'in', 'of', 'on', 'per', 'to', 'via', 'vs', 'with']);
const bare = (w: string) => w.replace(/['’]s$/i, '').replace(/[™®©]+$/g, '').toLowerCase();
/** A word whose case is its own: a capital inside it, capitals, a number, a mark, a handle, a web address, a word that's
 *  always a name (Backcountry, a month). */
function own(w: string, c: GuideContext): boolean {
  if (/[\d™®©#@]/.test(w) || /\.\p{L}/u.test(w)) return true;
  if (/\p{Lu}/u.test(w.slice(1)) && w !== w.toUpperCase()) return true;
  if ((w.match(/\p{Lu}/gu) ?? []).length >= 2 && w === w.toUpperCase()) return true;
  return c.proper.has(bare(w));
}
const capital = (w: string) => /^\p{Lu}/u.test(w);
const raise = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

function titleCase(t: string, c: GuideContext): string {
  const words = [...t.matchAll(WORD)];
  if (!words.length || words.length > 10) return t;
  let out = '', at = 0;
  words.forEach((m, i) => {
    const w = m[0], start = m.index!;
    // The first and last word, and one after a colon or a dash, are raised whatever they are.
    const lead = i === 0 || i === words.length - 1 || /[:—–!?.]\s*$/.test(t.slice(at, start));
    // Each part of a hyphenated word ("All-New", "Full-Zip"); a minor word stays down ("Ready-to-Wear").
    const next = own(w, c) ? w : w.split('-').map((p, k) => !p || capital(p) || (MINOR.has(p.toLowerCase()) && !(lead && k === 0)) ? p : raise(p)).join('-');
    out += t.slice(at, start) + next; at = start + w.length;
  });
  return out + t.slice(at);
}
/** Sentence case for a sentence written in Title Case: its capitalised words lowered but its first and every name. A
 *  sentence mostly lowercase already is left alone -- its capitals are names. */
function sentenceCase(t: string, c: GuideContext): string {
  // (Names by their span: the brand's, its products', the brief's own proper nouns.)
  const held = new Set<number>();
  for (const re of c.phrases) for (const m of t.matchAll(re)) for (let k = m.index!; k < m.index! + m[0].length; k++) held.add(k);
  return t.split(/(?<=[.!?]["”’]?)(\s+)/).map((s, j) => j % 2 ? s : (() => {
    const base = t.indexOf(s); // (only for the names' spans: the first occurrence is near enough for a repeated sentence)
    const words = [...s.matchAll(WORD)].map((m, i) => ({ w: m[0], i, at: m.index! }));
    // (A colourway -- "Golden Lime/Ultra Yellow" -- is its catalogue name: a word against a slash stays.)
    const slashed = (x: { w: string; at: number }) => s[x.at - 1] === '/' || s[x.at + x.w.length] === '/'
      || words.some(y => (s[y.at - 1] === '/' || s[y.at + y.w.length] === '/') && Math.abs(y.at - x.at) < 24 && /^[\s\p{L}/]*$/u.test(s.slice(Math.min(x.at, y.at), Math.max(x.at, y.at))));
    const open = words.filter(x => x.i > 0 && /^\p{L}/u.test(x.w) && x.w.length > 1 && !own(x.w, c) && !held.has(base + x.at) && !slashed(x));
    const raised = open.filter(x => capital(x.w) && x.w.slice(1) === x.w.slice(1).toLowerCase());
    const major = open.filter(x => !MINOR.has(x.w.toLowerCase())).length;
    // (Title Case: two or more of its words raised, most of them; or, every other word a name, a raised minor word.)
    const title = raised.length >= 2 ? raised.length >= major * 0.6 : raised.length === 1 && major === 0 && MINOR.has(raised[0].w.toLowerCase());
    if (!title) return s;
    let out = '', at = 0;
    for (const x of words) {
      const low = raised.includes(x);
      out += s.slice(at, x.at) + (low ? x.w.charAt(0).toLowerCase() + x.w.slice(1) : x.w); at = x.at + x.w.length;
    }
    return out + s.slice(at);
  })()).join('');
}
const sentences = (t: string) => t.trim().split(/(?<=[.!?])\s+(?=["“]?\p{Lu}|\d)/u).filter(Boolean).length;

/** A line held to the guide for its role: the line as the guide writes it, and which rules changed it. */
export function styleLine(text: string, role: GuideRole, c: GuideContext): Styled {
  if (!text.trim() || role === 'name' || role === 'keep' || c.hard(text) || /^\[.*\]$/.test(text.trim())) return { text, rules: [] };
  const rules = new Set<string>();
  let t = house(text, rules);
  const step = (rule: string, next: string) => { if (next !== t) { rules.add(rule); t = next; } };
  // Each line of a multi-line field on its own (a headline set on two lines).
  const each = (f: (s: string) => string) => t.split('\n').map(f).join('\n');
  if (role === 'header' || role === 'button') step('Title Case', each(s => titleCase(s, c)));
  if (role === 'email-button') step('full caps (email button)', t.toUpperCase());
  if (role === 'subheader' || role === 'body' || role === 'subject') {
    step('sentence case', each(s => sentenceCase(s, c)));
    // (Its first word raised -- never one whose case is its own: "eBay", "iPhone".)
    step('sentence case', each(s => s.replace(/^(\s*["“]?)(\p{Ll}[\p{L}\p{N}\p{M}'’\-™®©]*)/u, (m, lead: string, w: string) => own(w, c) ? m : lead + raise(w))));
  }
  // (A subhead: one short sentence, ~45 characters in the guide. A long sentence in a subhead's place is body copy and
  // keeps its full stop.)
  if (role === 'subheader') step('no end punctuation', each(s => s.trim().length <= 60 && sentences(s) === 1 && /[^.]\.$/.test(s.trim()) ? s.trimEnd().slice(0, -1) : s));
  if (role === 'legal') {
    const one = t.split('\n').filter(s => s.trim()).length === 1 && sentences(t) === 1;
    step('disclaimer punctuation', one ? t.replace(/([^.])\.\s*$/, '$1') : /[.!?)"”]\s*$/.test(t) ? t : `${t.trimEnd()}.`);
  }
  return { text: t, rules: [...rules] };
}

// ---- What the brief says about its own words ----
const norm = (s: string) => s.toLowerCase().replace(/[™®©]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** The brief's hard rules for its words: copy it gives as brand-approved, mandated or verbatim ("Brand-approved copy, use
 *  verbatim:" and the lines under it; "Copy block 1 (supplied by FORM, verbatim):" and its paragraph). A line of those
 *  is never changed. */
export function hardRules(brief: string): (text: string) => boolean {
  const lines = brief.replace(/<br\s*\/?>/gi, '\n').split('\n');
  const scopes: string[] = [];
  const MARK = /\b(verbatim|as written|exactly as (written|supplied|given)|brand[- ]approved|mandated|mandatory|approved copy|do not (edit|alter|change|modify))\b/i;
  lines.forEach((l, i) => {
    if (!MARK.test(l)) return;
    let s = l.replace(/^.*?(verbatim|approved|mandated|mandatory|as written)[^:]*:?/i, ''), j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    for (; j < lines.length && lines[j].trim() && s.length < 3000; j++) s += `\n${lines[j]}`;
    scopes.push(norm(s));
  });
  if (!scopes.length) return () => false;
  return (text: string) => { const n = norm(text); return n.length > 0 && scopes.some(s => ` ${s} `.includes(` ${n} `)); };
}

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const ALWAYS = ['backcountry', 'gearhead', 'gearheads', 'i'];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A name as a pattern that finds it in a line whatever its case and marks ("StretchDown™ Hooded Jacket" finds
 *  "Stretchdown Hooded Jacket"). */
const phrase = (p: string) => { const ws = [...p.replace(/[™®©]/g, '').matchAll(WORD)].map(m => esc(m[0]));
  return ws.length ? new RegExp(`(?<![\\p{L}\\p{N}])${ws.join('[™®©]*\\s+')}(?![\\p{L}\\p{N}])`, 'giu') : undefined; };
/** What the guide reads off the campaign: the names never lowered -- the brand's and its products' (as phrases, so
 *  "Mountain" stays a word anywhere else), every run of capitalised words the brief writes in the middle of a sentence
 *  of ordinary prose (its own proper nouns: Wayne Wong, DoppleWeave), months, days, Backcountry -- and the brief's
 *  hard rules. */
export function guideContext(brief: string, names: string[], brand = ''): GuideContext {
  const proper = new Set<string>([...DAYS, ...ALWAYS, ...Object.keys(MONTHS).filter(m => m !== 'may')]);
  const runs = new Set<string>([brand, ...names.map(n => n.replace(/\s*[-–—|,]\s*(men'?s|women'?s|kids'?|unisex)\s*$/i, ''))].filter(Boolean));
  // (A quoted line is copy, not a name: the brief quoting its headline -- "StretchDown™ For Flexible Warmth" -- doesn't
  // make Flexible Warmth a name.)
  const text = brief.replace(/<[^>]+>/g, ' ').replace(/["“][^"”\n]{0,200}["”]/g, ' ');
  // (A word the brief also writes lowercase is a word, not a name: "Recovery" capitalised once isn't Recovery.)
  const lower = new Set([...text.matchAll(WORD)].map(m => m[0]).filter(w => /^\p{Ll}/u.test(w)).map(w => bare(w)));
  for (const s of text.split(/(?<=[.!?])\s+|\n+/)) {
    const ws = [...s.matchAll(WORD)].map(m => m[0]).filter(w => /^\p{L}/u.test(w));
    if (ws.length < 6) continue;
    const caps = ws.slice(1).filter(w => capital(w) && !MINOR.has(w.toLowerCase()));
    // Prose: most of its words lowercase. Its runs of capitalised words, each a name.
    if (caps.length > (ws.length - 1) * 0.4) continue;
    let run: string[] = [];
    ws.slice(1).forEach((w, k, a) => { if (capital(w) && !MINOR.has(w.toLowerCase())) run.push(w); if ((!capital(w) || MINOR.has(w.toLowerCase()) || k === a.length - 1) && run.length) { if (run.length > 1 || !lower.has(bare(run[0]))) runs.add(run.join(' ')); run = []; } });
  }
  return { proper, phrases: [...runs].map(phrase).filter((r): r is RegExp => !!r), hard: hardRules(brief) };
}

// ---- Product names (never shortened: the user, 2026-12-11) ----
/** A product's name as the words that make it: without its brand in front, its "- Men's", its trademark signs. */
export function nameCore(name: string, brand = ''): string {
  let n = name.replace(/\s*[-–—|,]\s*(men'?s|women'?s|kids'?|unisex|boys'?|girls'?)\s*$/i, '').replace(/^(men'?s|women'?s)\s+/i, '');
  if (brand) n = n.replace(new RegExp(`^${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i'), '');
  return norm(n.replace(/['’]s\b/g, ''));
}
/** Does a version of a line keep every product name its source line carries? (A name dropped to a word or two --
 *  "StretchDown™ Hooded Jacket" to "StretchDown™" -- doesn't.) */
export function keepsNames(source: string, version: string, cores: string[]): boolean {
  const s = ` ${norm(source)} `, v = ` ${norm(version)} `;
  return cores.every(c => !c || !s.includes(` ${c} `) || v.includes(` ${c} `));
}

// ---- Proofing (the Copy panel's flags) ----
/** The guide's character counts ("~"), by asset type and role: Site Assets (PLP card, campaign card -- the homepage
 *  card -- and text banner) and Channel Comms (an email's subject line and preview). */
const LENGTHS: [RegExp, Partial<Record<GuideRole, number>>][] = [
  [/^plp-card/, { header: 30, subheader: 45 }],
  [/^hp-card/, { header: 20, subheader: 30 }],
  [/^text-banner/, { header: 30 }],
];
export const guideLength = (format: string, role: GuideRole) => LENGTHS.find(([re]) => re.test(format))?.[1][role];
/** Over a "~" count: past it by more than a tenth (the guide's own example preview, "Up to 40% off winter gear, apparel
 *  & more", is 41 of ~40). */
export const overCount = (chars: number, n: number) => chars > Math.round(n * 1.1);
const EMOJI = /\p{Extended_Pictographic}/u;
/** An email's subject line and preview against the guide: ~40 characters each, an emoji in one of them (not both),
 *  full caps sparingly. */
export function proofEnvelope(subject: string, preview: string): string[] {
  const out: string[] = [];
  if (overCount(subject.length, 40)) out.push(`Subject line over the guide's ~40 characters (${subject.length})`);
  if (overCount(preview.length, 40)) out.push(`Preview over the guide's ~40 characters (${preview.length})`);
  const a = EMOJI.test(subject), b = EMOJI.test(preview);
  if (a && b) out.push('An emoji in both the subject line and the preview (the guide: one, not both)');
  else if (!a && !b && subject.trim() && !/^\[/.test(subject)) out.push('No emoji in the subject line or preview (the guide: try one)');
  const letters = subject.replace(/[^\p{L}]/gu, '');
  if (letters.length >= 12 && (subject.match(/\p{Lu}/gu) ?? []).length > letters.length * 0.6) out.push('Full caps in the subject line (the guide: sparingly)');
  return out;
}
