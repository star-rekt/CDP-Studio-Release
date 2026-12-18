/** Every social says something different (the user, 2026-12-15): which of the campaign's socials -- each story frame,
 *  the paid post (one ad in three sizes) -- would show a headline or line another already shows, and Claude's copy for
 *  them (server/socialCopy.ts) written in. Copy the brief gives a social of its own (a scripted frame, the paid post's
 *  own lines) is never rewritten; the first social to show a line keeps it. */
import type { Sheet } from './types';
import type { Content } from '../model/briefContent';
import { PAID_SIZES, sharedRootOf } from '../render/templates/cdp-campaigns/cplpIds';
import { briefSlides, paidHasOwnCopy } from './cdpFill';
import { campaignGuide } from './copyGuidePass';
import { styleLine } from '../model/copyGuide';

export type SocialAsk = { id: string; kind: 'paid' | 'story'; frame?: number; of?: number };
const norm = (s = '') => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The socials, in the order they keep their lines: the story's frames in order, then the paid post. */
function socials(sheet: Sheet) {
  const stories = sheet.assets.filter(a => a.format === 'paid-social-story');
  const paid = sheet.assets.filter(a => PAID_SIZES.has(a.format));
  const now = (root: string, a: Sheet['assets'][number]) => ({ headline: sheet.edits.text[`${root}/headline`] ?? a.copy.title ?? '', line: sheet.edits.text[`${root}/line`] ?? a.copy.body ?? '' });
  return [
    ...stories.map((a, i) => ({ id: a.id, kind: 'story' as const, frame: i + 1, of: stories.length, ...now(a.id, a) })),
    ...(paid.length ? [{ id: sharedRootOf(paid[0].id) ?? paid[0].id, kind: 'paid' as const, ...now(sharedRootOf(paid[0].id) ?? paid[0].id, paid[0]) }] : []),
  ];
}

/** Which socials need copy of their own, and the lines the others already show. `paidComposed`: the composition gave
 *  the paid post its own content -- else, the brief giving it none, it's written as before (never the email's
 *  headline). */
export function socialNeeds(sheet: Sheet, content: Content, paidComposed: boolean): { want: SocialAsk[]; used: string[] } {
  const slides = briefSlides(sheet.brief.text, content);
  const seen = new Set<string>(), want: SocialAsk[] = [], used: string[] = [];
  for (const s of socials(sheet)) {
    const own = s.kind === 'story' ? !!slides[s.frame - 1]?.headline && norm(slides[s.frame - 1]!.headline) === norm(s.headline) : paidHasOwnCopy(content);
    const repeats = !s.headline.trim() || seen.has(norm(s.headline)) || (!!s.line.trim() && seen.has(norm(s.line)));
    if (own || (!repeats && !(s.kind === 'paid' && !paidComposed))) {
      for (const l of [s.headline, s.line]) if (l.trim()) { seen.add(norm(l)); used.push(l); }
      continue;
    }
    want.push(s.kind === 'story' ? { id: s.id, kind: 'story', frame: s.frame, of: s.of } : { id: s.id, kind: 'paid' });
  }
  return { want, used: [...new Set(used)] };
}

/** Claude's copy written into the socials it was for: held to the copy style guide, marked "Written by Claude" in the
 *  Copy panel, and kept through a change of design (as the asset's own words, layout.overrides). The paid post's into
 *  all three sizes. */
export function writtenSocialCopy(sheet: Sheet, copy: Record<string, { headline: string; line: string }>): Sheet {
  const guide = campaignGuide(sheet);
  const text = { ...sheet.edits.text }, aiFit = { ...(sheet.aiFit ?? {}) };
  const overrides = sheet.layout ? { ...(sheet.layout.overrides ?? {}) } : undefined;
  const assets = sheet.assets.map(a => {
    const root = PAID_SIZES.has(a.format) ? sharedRootOf(a.id) ?? a.id : a.format === 'paid-social-story' ? a.id : undefined;
    const c = root ? copy[root] : undefined;
    if (!root || !c?.headline) return a;
    const headline = styleLine(c.headline, 'header', guide).text, line = c.line ? styleLine(c.line, 'subheader', guide).text : '';
    for (const [field, v] of [['headline', headline], ['line', line]] as const) {
      if (!v) continue;
      text[`${root}/${field}`] = v; aiFit[`${root}/${field}`] = { from: '', text: v, written: true };
    }
    if (overrides) overrides[a.id] = { ...(overrides[a.id] ?? {}), headline, ...(line ? { line } : {}) };
    return { ...a, copy: { ...a.copy, title: headline, ...(line ? { body: line } : {}) } };
  });
  return { ...sheet, assets, edits: { ...sheet.edits, text }, aiFit, ...(sheet.layout && overrides ? { layout: { ...sheet.layout, overrides } } : {}) };
}
