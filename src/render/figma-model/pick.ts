/** Which captured design fits a brief: the nearest concept, a design never taking a hit.
 *   1. A hard filter drops every design the brief cannot fill without forcing:
 *        - more product rows than the brief has products (the spare rows would be hidden);
 *        - a photo slot on the hero / a banner and no lifestyle photo; any photo slot and no picture at all;
 *        - a cut-out slot and no product shot; a card slot and no product shot or photo;
 *        - copy that would need cutting beyond whole sentences: the brief's words for a text, cut to its
 *          opening whole sentences (as assemble's say() does), still run past 2x what the box was sized for.
 *   2. The rest are ranked by concept-tag overlap (2 a tag) plus fit: product rows = products (+2; each
 *      product the design has no row for -0.5), photo slots whose shape a lifestyle photo matches (up to +1),
 *      a GIF slot for a brief that asks for motion (+1.5), words cut to whole sentences (-0.5 a text, -1 a
 *      headline); ties go to the board's order.
 *   3. A decided default (the LP's design 2) stays the pick whenever it passes the filter.
 *  If every design fails the filter, the one failing least is returned, flagged `forced`. */
import type { Content } from '../../model/briefContent';
import type { Facts, CopyFact, Shape } from './facts';

export type BriefFacts = {
  content: Content;
  /** The brief's files, as read: lifestyle photos' shapes, and how many product shots. */
  lifestyle: (Shape | undefined)[]; shots: number;
  tags: string[];
};
export type Candidate = { id: string; facts: Facts; tags: string[]; preferred?: boolean;
  /** A placeholder design (the LP's design 1): chosen by hand only, never picked. */
  placeholder?: boolean };
export type Verdict = { id: string; kept: boolean; score: number; reasons: string[] };
export type Pick = { best?: Verdict; runnerUp?: Verdict; verdicts: Verdict[]; forced: boolean };

const WORDS = {
  sale: /\b\d+\s?%|\bsale\b|\boff\b|\bdeals?\b|markdown|clearance/i,
  launch: /\bintroducing\b|\bnew\b|\blaunch|\bdrop\b|\bdebut|\ball-new\b|\bmeet\b/i,
  arrivals: /new arrivals?/i,
  tech: /gore-?tex|insulat|waterproof|\bmm\b|membrane|engineered|technolog|\blens|\bhelmet|\bfabric|\bspec|fit system|breathab|\bpfas/i,
  story: /heritage|since \d{4}|century|\bfounded|our story|\bmission/i,
  season: /\b(fall|autumn|winter|spring|summer|holiday|fw\d\d|ss\d\d)\b/i,
};

/** A brief's concept tags, deterministically from its content and files (the template tags' vocabulary,
 *  server/concepts.ts TAGS). */
export function briefTags(c: Content, lifestyle: number, shots: number): string[] {
  const t = new Set<string>();
  const all = [c.headline, c.subheadline, c.intro, c.cta, c.closer?.title, c.closer?.line, ...c.products.flatMap(p => [p.name, p.line, p.cta])].filter(Boolean).join(' . ');
  const tech = c.products.map(p => `${p.name} ${p.line ?? ''} ${p.body ?? ''}`).join(' ');
  const n = c.products.length;
  if (c.motion) t.add('motion');
  if (n === 1) { t.add('single-product'); t.add('launch'); } else if (n >= 2) t.add('multi-product');
  if (n >= 4) t.add('collection');
  if (WORDS.sale.test(all)) t.add('sale');
  if (WORDS.launch.test(all)) t.add('launch');
  if (WORDS.arrivals.test(all)) t.add('new-arrivals');
  if ((tech.match(new RegExp(WORDS.tech, 'gi')) ?? []).length >= 3) t.add('technical');
  if (lifestyle >= 2 && lifestyle >= shots) t.add('lifestyle-led');
  if (shots > lifestyle) t.add('product-led');
  if (WORDS.story.test(`${c.about ?? ''} ${c.closer?.body ?? ''} ${c.closer?.title ?? ''}`) || (c.about ?? '').length > 400) t.add('brand-story');
  if (WORDS.season.test(all)) t.add('seasonal');
  if ((c.intro ?? '').length > 300 || (c.about ?? '').length > 600) t.add('editorial');
  return [...t];
}

/** What a text's slot is given, from the brief: the words that go in it. */
function wordsFor(c: Content, f: CopyFact): string | undefined {
  const p = f.product != null ? c.products[f.product] : undefined;
  if (f.row === 'product') return f.role === 'headline' ? p?.name : f.role === 'line' ? [p?.line, p?.body].filter(Boolean).join(' ') || undefined : f.role === 'body' ? undefined : undefined;
  if (f.row === 'closer') return f.role === 'headline' ? c.closer?.title : f.role === 'line' ? c.closer?.line ?? c.closer?.body : undefined;
  return f.role === 'headline' ? c.headline : f.role === 'line' ? c.subheadline ?? c.intro : undefined;
}

/** How assemble's say() would fit those words: the opening whole sentences within the room. */
export function fitOf(v: string, room: number) {
  if (v.length <= room) return { cut: false, over: v.length / room };
  const sentences = v.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [v];
  let fit = '';
  for (const x of sentences) { if ((fit + x).trim().length > room && fit) break; fit += x; }
  return { cut: fit.trim().length < v.length, over: fit.trim().length / room };
}

function judge(c: Candidate, b: BriefFacts, order: number): Verdict {
  const f = c.facts, content = b.content, n = content.products.length;
  const drop: string[] = [], good: string[] = [];
  let score = 0;
  // 1. The hard filter.
  if (f.products > n) drop.push(`has ${f.products} product rows, the brief has ${n} products`);
  const lifestyle = b.lifestyle.length, pics = lifestyle + b.shots;
  const big = f.pictures.filter(p => p.wants === 'photo' && p.row !== 'product' && p.row !== 'grid');
  if (big.length && !lifestyle) drop.push('a hero/banner photo slot and no lifestyle photo in the brief');
  else if (f.photos && !pics) drop.push('photo slots and no pictures in the brief');
  if (f.cutouts && !b.shots) drop.push(`${f.cutouts} cut-out slots and no product shot`);
  if (f.cards && !pics) drop.push(`${f.cards} card slots and no product shot or photo`);
  let cuts = 0, headCut = 0;
  for (const t of f.copy) {
    const v = wordsFor(content, t); if (!v || t.role === 'cta') continue;
    const { cut, over } = fitOf(v, t.room);
    if (over > 2) drop.push(`${t.row}${t.product != null ? ` ${t.product + 1}` : ''} ${t.role}: ${v.length} chars into room for ${t.room}, no whole-sentence cut fits`);
    else if (cut || over > 1) { cuts++; if (t.role === 'headline') headCut++; }
  }
  if (drop.length) return { id: c.id, kept: false, score: 0, reasons: drop };
  // 2. Concept and fit.
  const hit = c.tags.filter(x => b.tags.includes(x));
  score += 2 * hit.length;
  good.push(hit.length ? `concept: ${hit.join(', ')} (of ${c.tags.join(', ') || 'none'})` : `concept: no overlap (${c.tags.join(', ') || 'untagged'})`);
  if (f.products && f.products === n) { score += 2; good.push(`${n} product rows = ${n} products`); }
  else if (!f.products && n >= 2 && f.family === 'email-body') { score -= 1; good.push(`no product rows for ${n} products`); }
  const slots = f.pictures.filter(p => p.wants === 'photo');
  if (slots.length && lifestyle) {
    const left = [...b.lifestyle]; let m = 0;
    for (const s of slots) { const i = left.indexOf(s.shape); if (i >= 0) { left.splice(i, 1); m++; } }
    score += m / slots.length; good.push(`${m}/${slots.length} photo slots match a photo's shape`);
  }
  if (content.motion) { if (f.gifs) { score += 1.5; good.push('has a GIF slot for the brief\'s motion'); } else good.push('brief asks for motion; no GIF slot'); }
  if (cuts) { score -= 0.5 * (cuts - headCut) + headCut; good.push(`${cuts} text${cuts > 1 ? 's' : ''} cut to whole sentences`); }
  return { id: c.id, kept: true, score: +(score - order * 1e-3).toFixed(3), reasons: good };
}

/** The design for a brief among the candidates of one family. */
export function pickDesign(family: string, brief: BriefFacts, candidates: Candidate[]): Pick {
  void family;
  candidates = candidates.filter(c => !c.placeholder);
  const verdicts = candidates.map((c, i) => judge(c, brief, i));
  const kept = verdicts.filter(v => v.kept).sort((a, b) => b.score - a.score);
  const pref = candidates.find(c => c.preferred && kept.some(k => k.id === c.id));
  if (pref) {
    const best = kept.find(k => k.id === pref.id)!;
    best.reasons.unshift('decided default (passes the filter)');
    return { best, runnerUp: kept.find(k => k !== best), verdicts, forced: false };
  }
  if (kept.length) return { best: kept[0], runnerUp: kept[1], verdicts, forced: false };
  // Nothing passes: the design failing least, flagged.
  const least = [...verdicts].sort((a, b) => a.reasons.length - b.reasons.length);
  return { best: least[0], runnerUp: least[1], verdicts, forced: true };
}
