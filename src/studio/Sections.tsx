/** An email's sections: shown or hidden, dragged into order, each in the
 *  style of any of its template's designs' sections of the kind, and any
 *  section added. Sections stay inside their template (render/emailSections.ts).
 *  Only the content sections are offered; the nav, hero, copy and footer stay
 *  as the design has them -- except in CDP, whose emails are built of
 *  sections: every kind but the designer's notes. */
import { useMemo, useState } from 'react';
import { useEdits } from '../edit/store';
import { cdpGroupOf, cdpSectionOf, isButtonField, isProductRow } from '../render/templates/cdp-campaigns/sections';
import { describeSection, houseWords, ROLE_NAMES } from '../render/templates/cdp-campaigns/understand';
import { fit, carryMain, carryPictures, pictureSlots, productFiles, rowProduct, ROW_PAIR, rowButtonCount, productGenders, buttonsIn } from '../sheet/cdpFill';
import type { Content } from '../model/briefContent';
import type { EmailPart, FileRead, SheetAsset } from '../sheet/types';
import type { Section } from '../model/sections';
import { SECTION_NAMES, emailDesigns, hiddenLook, offeredOf, ownParts, sectionName, sectionsOf, type SectionKind } from '../render/emailSections';

const ref = (p: { design: string; section: number }) => `${p.design}:${p.section}`;
const newKey = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** A template's offered sections, each look once (designs drawing the same
 *  section, words and photos aside, share one): the first design's, numbered
 *  as a style of its kind. */
/** What a section is, for choosing and restyling: in CDP a product row, a product grid, or its own kind -- whatever
 *  the lab labelled it (design 2's and design 7's product rows were "sections", the grids "product feeds"). */
const groupOf = (templateId: string, p: { design: string; section: number }, kind: string) =>
  templateId === 'cdp_campaigns' ? cdpGroupOf({ ...p, key: '' }) || kind : kind;
const GROUP_NAMES: Record<string, string> = { row: 'Product row', grid: 'Product grid' };
const groupName = (g: string) => GROUP_NAMES[g] ?? SECTION_NAMES[g as SectionKind] ?? g;

function stylesOf(templateId: string) {
  const library = emailDesigns(templateId)
    .flatMap(design => sectionsOf(templateId, design).map((s, section) => ({ design, section, s, group: groupOf(templateId, { design, section }, s.kind) })));
  return library.filter((x, i) => offeredOf(templateId).includes(x.s.kind) && !hiddenLook(templateId, x.s)
    && library.findIndex(y => y.group === x.group && y.s.look === x.s.look) === i)
    .map((x, _, all) => ({ ...x, style: all.filter(y => y.group === x.group).indexOf(x) + 1,
      // A CDP style with no words of its own (a product grid: pictures, maybe a tiny label) holds no copy.
      pictures: templateId === 'cdp_campaigns' && !(cdpSectionOf({ design: x.design, section: x.section, key: '' })?.texts ?? []).some(t => (t.size ?? 0) >= 40) }));
}

export function Sections({ templateId, asset, design, brief, content, setParts, setSubjectOff, show, media, reads, assign, fits, skus, guideButton }: { templateId: string; asset: SheetAsset; design: string;
  /** The brief's copy as read at Create: a restyled product row's line when the old row had none of the brief's. */
  content?: Content;
  /** The send's sections in the brief (a Flash email's own). */
  brief?: Section[];
  setParts: (parts: EmailPart[] | undefined, assign?: Record<string, string>) => void;
  /** A CDP email's subject band on or off (asset.subjectOff); unset, the email has no band to offer. */
  setSubjectOff?: (off: boolean) => void;
  /** The campaign's files, what each was read as, and the brief's picture for each slot: a restyled product row's
   *  pictures follow it. */
  media?: string[]; reads?: Record<string, FileRead>; assign?: Record<string, string>;
  /** Whether a style (design:section) can show a composed block's words (compose.ts `styleFits`): the Style menu offers only those. */
  fits?: (key: string, style: string) => boolean;
  /** The campaign's SKU records (their genders): an added product row's product is one its style is for. */
  skus?: { sku?: string; gender?: string }[];
  /** A button's words the app writes, in the copy guide's case for this asset's buttons (an email's: full caps). */
  guideButton?: (v: string) => string;
  /** Bring the email's section into view: its marker on the page, else this height. */
  show: (part: number, top: number) => void }) {
  const STYLES = useMemo(() => stylesOf(templateId), [templateId]);
  const OFFERED = offeredOf(templateId);
  const sectionOf = (p: { design: string; section: number }) => sectionsOf(templateId, p.design, brief)[p.section];
  const partGroup = (p: { design: string; section: number }) => groupOf(templateId, p, sectionOf(p)?.kind ?? '');
  const styleOf = (p: { design: string; section: number }) => STYLES.find(x => x.group === partGroup(p) && x.s.look === sectionOf(p)?.look);
  // The groups to add from: product rows and grids first, then the other kinds in their order.
  const GROUPS = [...new Set(STYLES.map(x => x.group))].sort((a, b) =>
    ((['row', 'grid'].indexOf(a) + 1 || 9) - (['row', 'grid'].indexOf(b) + 1 || 9)) || OFFERED.indexOf(a as SectionKind) - OFFERED.indexOf(b as SectionKind));
  const parts = asset.parts ?? ownParts(templateId, design, brief);
  const [open, setOpen] = useState<number | null>(null);
  // A section named for its title (a product row's product): named for what the title says now -- the brief's product
  // once filled, not the board's.
  const api = useEdits();
  const nameOf = (p: EmailPart, s: NonNullable<ReturnType<typeof sectionOf>>) => {
    // Its title's field is named for its words ("durable-down-hoodie"; a long label is cut short, so by its start).
    const slug = (s.label ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const at = `${p.key ? `${asset.id}~${p.key}` : asset.id}/${slug}`;
    const key = slug ? Object.keys(api.edits.text).filter(k => k.startsWith(at)).sort((x, y) => x.length - y.length)[0] : undefined;
    const now = key && api.edits.text[key];
    // In CDP, by its largest line's words as they read now (a row with no label of its own too).
    const cdp = templateId === 'cdp_campaigns' ? cdpSectionOf(p) : undefined;
    const big = cdp?.texts?.filter(t => t.role !== 'cta' && !isButtonField(t.field) && (t.size ?? 0) >= 40).sort((x, y) => (y.size ?? 0) - (x.size ?? 0))[0];
    const title = big && (api.edits.text[`${p.key ? `${asset.id}~${p.key}` : asset.id}/${big.field}`] ?? big.chars);
    const label = title?.trim() ? title.trim().replace(/\s+/g, ' ') : now?.trim() ? now.trim().replace(/\s+/g, ' ') : s.label;
    if (templateId !== 'cdp_campaigns') return sectionName({ ...s, label });
    // CDP: what the section is (understand.ts, read off its structure), then the headline the brief gave it -- never the
    // board's own words ("Tapered Directional Twin" was a callout of another campaign's snowboard); no headline of the
    // brief's yet, what it holds.
    const what = describeSection(p);
    const own = big && what.holds.includes('headline') && api.edits.text[`${p.key ? `${asset.id}~${p.key}` : asset.id}/${big.field}`]?.trim();
    return own ? `${ROLE_NAMES[what.role]} · ${own.replace(/\s+/g, ' ')}` : what.name;
  };
  // A style, by what it holds (the Style and Add lists).
  const styleName = (x: { design: string; section: number }) => templateId === 'cdp_campaigns' ? describeSection({ ...x, key: '' }).name : '';
  const [dragged, setDragged] = useState<number | null>(null);
  // The email's own design's section keeps the email's edits; any other, or a
  // second copy of one, gets a key of its own.
  const keyFor = (p: { design: string; section: number }, list: EmailPart[]) =>
    p.design === design && !list.some(x => x.key === '' && ref(x) === ref(p)) ? '' : newKey();
  const set = (next: EmailPart[]) => setParts(next);
  // A style the email's own design draws too is taken from its own design.
  const own = (p: { design: string; section: number }) => {
    const x = sectionOf(p);
    const i = sectionsOf(templateId, design).findIndex(y => x && y.kind === x.kind && y.look === x.look);
    return i >= 0 ? { design, section: i } : p;
  };
  const move = (from: number, to: number) => {
    const next = [...parts], [p] = next.splice(from, 1); next.splice(to, 0, p); set(next);
  };
  // A CDP section restyled keeps its copy: each style names its words for its own layers, so what was written into the
  // old one (the brief's, or typed) goes to the new one by what it is -- its lines largest first, title to title, line
  // to line, button to button. The old style's own template words never travel.
  // A section's board words that nothing of the campaign's was written over -- another campaign's "SHOP THE ARCUS HELMET",
  // its callouts -- are emptied (the house's own labels, "Shop Now", stay; so does anything the designer typed).
  const written = new Set<string>();
  const setW = (key: string, v: string) => { written.add(key); api.setText(key, v); };
  const clearBoard = (p: EmailPart) => {
    if (templateId !== 'cdp_campaigns' || ['nav', 'footer', 'notes', 'strip'].includes(cdpSectionOf(p)?.kind ?? '')) return;
    const at = p.key ? `${asset.id}~${p.key}` : asset.id;
    for (const t of cdpSectionOf(p)?.texts ?? []) { const k = `${at}/${t.field}`;
      if (!written.has(k) && api.edits.text[k] === undefined && t.chars.trim() && !houseWords(t.chars)) api.setText(k, ''); }
  };
  const carry = (from: EmailPart, to: EmailPart, prod: NonNullable<typeof content>['products'][number] | undefined) => {
    written.clear(); carry0(from, to, prod); clearBoard(to);
  };
  const carry0 = (from: EmailPart, to: EmailPart, prod: NonNullable<typeof content>['products'][number] | undefined) => {
    if (templateId !== 'cdp_campaigns') return;
    const a = cdpSectionOf(from)?.texts, b = cdpSectionOf(to)?.texts;
    if (!a?.length || !b?.length) return;
    const at = (p: EmailPart) => p.key ? `${asset.id}~${p.key}` : asset.id;
    const button = (t: { role: string; field: string }) => t.role === 'cta' || isButtonField(t.field);
    // A section's words in order: one per distinct line (a line set twice is one), largest first.
    const groups = (list: typeof a, buttons: boolean) => [...new Map(list.filter(t => button(t) === buttons).map(t => [t.chars, t])).values()]
      .sort((x, y) => (y.size ?? 0) - (x.size ?? 0));
    const wrote = new Set<string>();
    const put = (target: { chars: string }, buttons: boolean, v: string) => {
      wrote.add(target.chars);
      for (const t of b) if (t.chars === target.chars && button(t) === buttons) setW(`${at(to)}/${t.field}`, v);
    };
    for (const buttons of [false, true]) {
      const olds = groups(a, buttons), news = groups(b, buttons);
      olds.forEach((g, n) => {
        const v = a.filter(t => t.chars === g.chars).map(t => api.edits.text[`${at(from)}/${t.field}`]).find(x => x !== undefined);
        if (v !== undefined && news[n]) put(news[n], buttons, v);
      });
    }
    // A product row whose product the brief describes: its lines still the new style's own take the brief's line, then
    // its body (cut to a sentence that fits, as the fill does).
    if (!prod || !isProductRow(to)) return;
    // Its buttons as one pair (ROW_PAIR): a style with two buttons that the old one didn't fill both of -- never the
    // board's "Shop Women's" beside a carried "Shop Now"; a style with one, from one with two, the product's own. (The
    // app's words in the guide's case at once: "SHOP MEN'S", not only once reopened.)
    const btn = [...new Set(b.filter(button).map(t => t.chars))], g = guideButton ?? ((v: string) => v);
    if (btn.length > 1 && btn.some(c => !wrote.has(c))) btn.forEach((c, n) => put({ chars: c }, true, g(ROW_PAIR[n] ?? ROW_PAIR[1])));
    else if (btn.length === 1 && groups(a, true).length > 1) put({ chars: btn[0] }, true, g(prod.cta ?? 'Shop Now'));
    const lines = [prod.line, prod.body].filter((x): x is string => !!x);
    groups(b, false).slice(1).filter(g => !wrote.has(g.chars)).forEach((g, n) => { if (lines[n]) put(g, false, fit(lines[n], g.chars, [])); });
  };
  const restyle = (i: number, value: string) => {
    const [d, n] = value.split(':'), rest = parts.filter((_, j) => j !== i);
    const p = own({ design: d, section: Number(n) });
    const files = api.library.filter(m => media?.includes(m.id));
    const rows = templateId === 'cdp_campaigns' && isProductRow(parts[i]) && isProductRow({ ...p, key: '' });
    const taken = rest.map(x => x.product).filter((x): x is string => !!x);
    // A row that can't be told (its title isn't a product's: "HERO PRODUCT 1", when the brief was read by its labels)
    // takes the next product no other row shows -- one product's pictures, never slots dealt from all of them.
    const prod = rows ? rowProduct(asset.id, parts[i], content?.products ?? [], assign ?? {}, api.edits.pic, api.edits.text, files, reads, taken)
      ?? (content?.products ?? []).find(x => !taken.includes(x.sku || x.name)) : undefined;
    const next: EmailPart = { ...p, key: keyFor(p, rest), ...(prod ? { product: prod.sku || prod.name } : {}) };
    carry(parts[i], next, prod);
    // A product row keeps its product's pictures; anything else (a header) keeps its main picture, never a product shot.
    const pics = rows ? carryPictures(asset.id, parts[i], next, assign ?? {}, api.edits.pic, files, reads, prod)
      : templateId === 'cdp_campaigns' && !isProductRow(parts[i]) ? carryMain(asset.id, parts[i], next, assign ?? {}, api.edits.pic, files, reads) : undefined;
    setParts(parts.map((x, j) => j === i ? next : x), pics);
  };
  const add = (value: string) => {
    const [d, n] = value.split(':'), p = own({ design: d, section: Number(n) });
    // In above the category buttons and footer at the bottom (category buttons above the footer).
    const below = sectionOf(p)?.kind === 'buttons' ? ['footer'] : ['buttons', 'footer'];
    let at = parts.length;
    while (at > 0 && below.includes(sectionOf(parts[at - 1])?.kind ?? '')) at--;
    // A CDP intro or secondary goes just below the hero.
    const hero = parts.findIndex(x => sectionOf(x)?.kind === 'hero');
    if (templateId === 'cdp_campaigns' && ['copy', 'secondary'].includes(sectionOf(p)?.kind ?? '') && hero >= 0) at = hero + 1;
    const part: EmailPart = { ...p, key: keyFor(p, parts) };
    written.clear();
    // A product row added: the next brief product no row shows yet -- its pictures, its name, line and button -- not
    // the board's words and pictures dealt from every product. The style is the user's pick: of those products, the
    // first its style is for (rowButtonCount: two buttons only for a product measured as sold to both, else one), else the next.
    let pics: Record<string, string> | undefined;
    const files = api.library.filter(m => media?.includes(m.id));
    const free = templateId === 'cdp_campaigns' && isProductRow({ ...p, key: '' })
      ? (content?.products ?? []).filter(x => !parts.some(y => y.product === (x.sku || x.name))) : [];
    const prod = free.find(x => rowButtonCount(productGenders(x, files, reads ?? {}, skus)) === buttonsIn({ ...p, key: '' })) ?? free[0];
    if (prod) {
      part.product = prod.sku || prod.name;
      const own = productFiles(prod, files, reads ?? {});
      const at = part.key ? `${asset.id}~${part.key}` : asset.id;
      if (own.length) pics = Object.fromEntries(pictureSlots(part).map((sl, n) => [`${at}/${sl.id}`, own[n % own.length].id]));
      const texts = cdpSectionOf(part)?.texts ?? [];
      const button = (t: { role: string; field: string }) => t.role === 'cta' || isButtonField(t.field);
      const lines = [...new Map(texts.filter(t => !button(t)).map(t => [t.chars, t])).values()].sort((x, y) => (y.size ?? 0) - (x.size ?? 0));
      const words = [prod.name, prod.line, prod.body];
      lines.forEach((g, n) => { const v = words[n]; if (v) for (const t of texts) if (t.chars === g.chars && !button(t)) setW(`${at}/${t.field}`, fit(v, g.chars, [])); });
      // (Two buttons: ROW_PAIR, so a row's buttons read together; one: the product's own -- in the guide's case at once.)
      const labels = [...new Set(texts.filter(button).map(t => t.chars))], g = guideButton ?? ((v: string) => v);
      for (const t of texts) if (button(t)) setW(`${at}/${t.field}`, g(labels.length > 1 ? ROW_PAIR[labels.indexOf(t.chars)] ?? ROW_PAIR[1] : prod.cta ?? 'Shop Now'));
    }
    clearBoard(part);
    const next = [...parts]; next.splice(at, 0, part); setParts(next, pics); setOpen(at);
    setTimeout(() => show(at, topOf(next, at)), 300);
  };
  // Where a section starts in the email: the shown sections above it, stacked.
  const topOf = (list: EmailPart[], i: number) =>
    list.slice(0, i).reduce((y, x) => y + (x.off ? 0 : sectionOf(x)?.height ?? 0), 0);

  return <>
    <ol className="st-sections">
      {/* The subject band: always first, never moved, restyled or removed -- only shown or hidden. */}
      {setSubjectOff && <li className={asset.subjectOff ? 'is-off' : ''}>
        <div className="st-sec-row">
          <span className="st-grip" aria-hidden style={{ visibility: 'hidden' }}>⋮⋮</span>
          <input type="checkbox" checked={!asset.subjectOff} title={asset.subjectOff ? 'Show' : 'Hide'} onChange={() => setSubjectOff(!asset.subjectOff)} />
          <span className="st-sec-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={asset.copy.subject}>Subject line · {asset.copy.subject || 'none in the brief'}</span>
        </div>
      </li>}
      {parts.map((p, i) => {
        const s = sectionOf(p);
        if (!s || !OFFERED.includes(s.kind)) return null;
        return <li key={p.key || ref(p)} draggable className={`${p.off ? 'is-off' : ''}${dragged === i ? ' is-dragged' : ''}`}
          onDragStart={e => { setDragged(i); e.dataTransfer.effectAllowed = 'move'; }}
          onDragEnd={() => setDragged(null)}
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); if (dragged !== null && dragged !== i) move(dragged, i); setDragged(null); }}>
          <div className="st-sec-row">
            <span className="st-grip" aria-hidden>⋮⋮</span>
            <input type="checkbox" checked={!p.off} title={p.off ? 'Show' : 'Hide'}
              onChange={() => set(parts.map((x, j) => j === i ? { ...x, off: x.off ? undefined : true, auto: undefined } : x))} />
            <button className="st-sec-name" onClick={() => { setOpen(open === i ? null : i); if (!p.off) show(i, topOf(parts, i)); }}
              title={templateId === 'cdp_campaigns' ? describeSection(p).name : nameOf(p, s)}>
              {nameOf(p, s)}
            </button>
          </div>
          {open === i && <div className="st-sec-more">
            {STYLES.filter(x => x.group === partGroup(p)).length > 1 || (!styleOf(p) && STYLES.some(x => x.group === partGroup(p)))
              ? <select value={ref(styleOf(p) ?? p)} onChange={e => restyle(i, e.target.value)} aria-label="Style">
                {!styleOf(p) && <option value={ref(p)} disabled>Current style</option>}
                {STYLES.filter(x => x.group === partGroup(p) && (!fits || !p.key || ref(x) === ref(styleOf(p) ?? p) || fits(p.key, ref(x)))).map(x =>
                  <option key={ref(x)} value={ref(x)}>Style {x.style}{templateId === 'cdp_campaigns' ? ` · ${describeSection({ ...x, key: '' }).holds.join(', ')}` : x.pictures ? ' · pictures only' : ''}</option>)}
              </select> : <span />}
            <button className="st-link" onClick={() => { set(parts.filter((_, j) => j !== i)); setOpen(null); }}>Remove</button>
          </div>}
        </li>;
      })}
    </ol>
    <div className="st-sec-foot">
      <select value="" onChange={e => e.target.value && add(e.target.value)} aria-label="Add section">
        <option value="">+ Add section</option>
        {GROUPS.map(g =>
          <optgroup key={g} label={groupName(g)}>
            {STYLES.filter(x => x.group === g).map(x =>
              <option key={ref(x)} value={ref(x)}>{templateId === 'cdp_campaigns' ? styleName(x) : STYLES.filter(y => y.group === g).length > 1 ? `${groupName(g)} · Style ${x.style}` : groupName(g)}</option>)}
          </optgroup>)}
      </select>
      {asset.parts && <button className="st-link" onClick={() => { setParts(undefined); setOpen(null); }}>Reset to design</button>}
    </div>
  </>;
}
