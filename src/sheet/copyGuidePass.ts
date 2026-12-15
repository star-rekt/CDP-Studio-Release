/** The copy style guide (src/model/copyGuide.ts) over a campaign: every line the fill or the composition just wrote,
 *  held to the guide for what its container is (a headline, a line, a button, legal...), the words it replaced kept in
 *  `styled` so the Copy panel puts the brief's original back in a click -- and, once put back, the guide leaves it be.
 *  Only words a fill wrote are styled: never a line typed by hand. */
import type { Sheet } from './types';
import { containersOf, designsOf } from './contracts';
import { CODED } from '../render/templates/cdp-campaigns/codedTemplates';
import { guideContext, guideRole, styleLine, type GuideContext, type GuideRole } from '../model/copyGuide';

/** Every text slot of the campaign by its id: what its container is, and its asset's type. */
export function textKinds(sheet: Sheet): Map<string, { kind: string; format: string }> {
  const out = new Map<string, { kind: string; format: string }>();
  for (const a of sheet.assets) {
    const coded = CODED[a.format];
    const parts = a.parts ?? designsOf(a.format).find(d => d.id === a.variant.replace(/~flip$/, ''))?.parts ?? designsOf(a.format)[0]?.parts ?? [];
    for (const p of parts) {
      const at = coded ? coded.root(a.id, a.format) : p.key ? `${a.id}~${p.key}` : a.id;
      for (const c of containersOf(p)) out.set(`${at}/${c.slot}`, { kind: c.kind, format: a.format });
    }
  }
  return out;
}

const brandOf = (sheet: Sheet) => (sheet.layout?.campaign?.brand?.name as string | undefined) ?? sheet.content?.brand ?? '';
/** The guide's reading of this campaign: its names and its hard rules. */
export function campaignGuide(sheet: Sheet): GuideContext {
  // (Its products' names and their colourways: catalogue names, never lowered.)
  const names = [...(sheet.layout?.campaign?.products ?? []).flatMap(p => [p.name, ...(p.colour ?? '').split('/')]), ...(sheet.content?.products ?? []).map(p => p.name)]
    .filter((n): n is string => !!n?.trim());
  return guideContext(sheet.brief?.text ?? '', names, brandOf(sheet));
}

/** A coded template's copy (the words it draws where no edit is typed) by the slot each shows in. */
const COPY_SLOTS: [keyof Sheet['assets'][number]['copy'], string][] = [['title', 'headline'], ['body', 'line'], ['cta', 'cta'], ['cta2', 'cta-2']];

/** The campaign with its newly written lines held to the guide. `before` is the campaign as it was before the fill ran:
 *  a line it left as it was isn't new (and one carried over from a hand-typed edit is the designer's). Without it --
 *  Create -- every line is the fill's. */
/** What the guide reads a text slot as: its container's role -- but the brief's headline, or a slot its board calls a
 *  header or title, is a header wherever it lands (a PLP card's, read as a line by its type size, is never put in
 *  sentence case); an email's button is an email button (full caps). */
export function guideRoles(sheet: Sheet) {
  const norm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const heads = new Set([sheet.content?.headline, ...(sheet.layout?.campaign?.copy ?? []).filter(x => /headline|title|header/i.test(x.what ?? '')).map(x => x.text)]
    .filter((x): x is string => !!x).map(norm));
  return (k: string, { kind, format }: { kind: string; format: string }, v: string): GuideRole => {
    const r = guideRole(kind);
    if (r === 'button' && /^(email-|secondary-email)/.test(format)) return 'email-button';
    return (r === 'subheader' || r === 'body') && (heads.has(norm(v)) || /\/(header|headline|title)(-\d+)?$/i.test(k)) ? 'header' : r;
  };
}

export function applyGuide(sheet: Sheet, before?: Sheet): Sheet {
  if (sheet.templateId !== 'cdp_campaigns') return sheet;
  const ctx = campaignGuide(sheet), kinds = textKinds(sheet), brand = brandOf(sheet), roleFor = guideRoles(sheet);
  const text = { ...sheet.edits.text }, fillText = { ...(sheet.fillText ?? {}) }, styled = { ...(sheet.styled ?? {}) };
  const typed = new Set(Object.values(sheet.layout?.overrides ?? {}).flatMap(o => Object.values(o)));
  // (Words whose brief's original was put back: left be wherever they go -- a design switch moves them to new slots.)
  const declined = new Set(Object.values(styled).filter(x => x.declined).map(x => x.from));
  /** A line held to the guide, recorded under `key`; undefined where it stays as it is. */
  const style = (key: string, v: string, role: GuideRole) => {
    const s = styled[key];
    if (s && (v === s.text || (s.declined && v === s.from))) return undefined;
    if (typed.has(v) || declined.has(v)) return undefined;
    const r = styleLine(v, role, ctx);
    if (r.text === v) return undefined;
    styled[key] = { from: v, text: r.text, rules: r.rules };
    return r.text;
  };
  for (const [k, v] of Object.entries(text)) {
    const kind = kinds.get(k);
    if (!kind || typeof v !== 'string' || (before && before.edits.text[k] === v)) continue;
    const next = style(k, v, roleFor(k, kind, v));
    if (next === undefined) continue;
    text[k] = next;
    if (fillText[k] === v) fillText[k] = next;
  }
  const assets = sheet.assets.map(a => {
    const was = before?.assets.find(x => x.id === a.id)?.copy;
    let copy = a.copy;
    const set = (field: keyof typeof copy, key: string, role: GuideRole) => {
      const v = copy[field];
      if (typeof v !== 'string' || !v || (was && was[field] === v)) return;
      // (The same words as the slot's edit, just styled: the same again.)
      const s = styled[key];
      const next = s && v === s.from ? s.text : text[key] === undefined ? style(key, v, role) : styleLine(v, role, ctx).text;
      if (next !== undefined && next !== v) copy = { ...copy, [field]: next };
    };
    const coded = CODED[a.format];
    if (coded) {
      const root = coded.root(a.id, a.format);
      for (const [field, slot] of COPY_SLOTS) { const kind = kinds.get(`${root}/${slot}`), v = copy[field]; if (kind && typeof v === 'string') set(field, `${root}/${slot}`, roleFor(`${root}/${slot}`, kind, v)); }
    }
    // An email's subject line and preview: sentence case, the house rules.
    if (a.format === 'email-body') {
      set('subject', `${a.id}#subject`, 'subject'); set('preview', `${a.id}#preview`, 'subject');
      // Its sender name: always "Backcountry | [info]" -- the brand's campaign, by the brand's name.
      if (copy.sender === undefined && brand) copy = { ...copy, sender: `Backcountry | ${brand}` };
    }
    return copy === a.copy ? a : { ...a, copy };
  });
  return { ...sheet, assets, edits: { ...sheet.edits, text }, fillText, styled };
}
