/** SAC Studio: start or open a campaign, then
 *  1. Plan -- what the brief asks for, by type, with counts;
 *  2. Build -- each type in its own window: its copy on the left, the asset,
 *     its customisation on the right; each asset confirmed (a change since
 *     asks for it again);
 *  3. Export -- once everything is confirmed, to Figma or as PNGs. */
import { Guard } from './Guard';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FigmaTokenDialog, TOKEN_SKIPPED } from '../session/Dialogs';
import { fontCheck, type FontReport } from '../fonts';
import TYPE from '../data/typography.json';
import './studio.css';
import { compose } from '../model/compose';
import { buildSheet, resolveBrief, sendsOf } from '../sheet/build';
import { useUndo } from './undo';
import { AssetVariants, BriefFiles } from '../edit/feed';
import { plpDesktopOf } from '../render/templates/cdp-campaigns/PlpFiles';
import { templateById } from '../templates/registry';
import { specById } from '../templates/spec';
import { One } from '../render/One';
import { Ctx, EMPTY, FRESH_PIC, useEdits, sizeOf as scaleOf, type Edits } from '../edit/store';
import { SOCIAL_FORMATS } from '../render/templates/cdp-campaigns/socialLayouts';
import { PicturePanel } from '../edit/Picture';
import { Swatches, SizeRow, PositionRow, GroupRow } from '../edit/Controls';
import { Marquee } from '../edit/Marquee';
import { MediaControls, LibraryPanel } from '../edit/Media';
import { isMediaSlot } from '../model/media';
import { measureField } from '../edit/fieldFit';
import type { FieldFit } from '../model/copyFit';
import { listSessions, loadSession, saveSession, useAutosave, downloadFigmaFile, downloadPngs, type Card } from '../session/store';
import { useContrastPass } from './contrastPass';
import { AiCheck } from './AiCheck';
import { AddPanel, FrameSize } from './AddPanel';
import { useEditApi } from '../edit/useEditApi';
import { readBrief } from '../model/brief';
import { readBriefWithAi, readContent, understandFiles } from '../ai/client';
import { briefAssetOf, checkContent, contentFromReader, deliverableFormats, type Content } from '../model/briefContent';
import { applyComposition, applyAssetContent, applyCampaign, checkComposition, composeRequest, storyOf, styleFits } from '../sheet/compose';
import { guideLength, nameCore, overCount, proofEnvelope, styleLine, type GuideRole } from '../model/copyGuide';
import { applyGuide, campaignGuide, guideRoles, textKinds } from '../sheet/copyGuidePass';
import { RULES } from '../sheet/contracts';
import type { Composition } from '../sheet/compose';
import type { Campaign } from '../../server/campaign';
import { cdpFill, carryDesignPictures, cdpTwins, unplacedLines, storyButton } from '../sheet/cdpFill';
/** A story's link sticker words past this many characters, when the brief gives them, are shortened by Claude. */
const STICKER_CHARS = 20;
/** A PLP card's header and subhead, at most (Blake Hedges's PLP card spec: ~20 and ~41 a line, two lines). */
const PLP_HEADER = 40, PLP_SUBHEAD = 82;
import { socialNeeds, writtenSocialCopy } from '../sheet/socialCopy';
import { logosForBrand, wordmarkLogos } from '../model/brandLogos';
import { isCdpBrief, readCdpBrief, skusIn } from '../model/cdpBrief';
import { cdpBriefEmail, cdpOwnParts, cdpSecondaryTexts, isButtonField } from '../render/templates/cdp-campaigns/sections';
import { textRolesOf } from '../render/templates/cdp-campaigns/understand';
import { HP_SIZES, PAID_SIZES, paidRoot } from '../render/templates/cdp-campaigns/cplpIds';
import { cdpHas } from '../render/templates/cdp-campaigns/Cdp';
import { PlaceLens, lens } from '../edit/placeLens';
import type { GifRecipe } from '../gif/recipe';
import { fetchWrikeBrief, takeWrikeFile, takeLocalFile, fetchCatalogue, briefMarkup, megabytes, type WrikeBrief } from '../model/intake';
import type { AiParse } from '../ai/types';
import { SPECS } from '../templates/spec';
import { templateLabel } from '../templates/labels';
import { migrateSheet } from '../sheet/build';
import { listUserMedia, retagUserMedia, type UserMedia } from '../model/userMedia';
import { EMAIL_VARIANTS, SITE_VARIANTS, emailVariant } from '../templates/variants';
import type { EmailPart, FileRead, Sheet, SheetAsset } from '../sheet/types';
import { Sections } from './Sections';
import { hasSections } from '../render/emailSections';
import { ORDER, nameOf, statusOf, confirming, editIds } from './assets';


/** A copy field's label, from its id: what it is, not where it sits. */
const FIELDS: Record<string, string> = {
  title: 'Sale name', offer: 'Offer', lead: 'Offer lead', amount: 'Offer number', urgency: 'Urgency', cta: 'Button',
  code: 'Code', eyebrow: 'Eyebrow', qualifier: 'Terms', body: 'Body copy', subject: 'Subject line', preview: 'Preview text',
};
/** The brief's own lines (what the brief fills), shown first; the rest of a
 *  board's words (nav links, product placeholders) folded away. */
const MAIN = new Set(['title', 'offer', 'lead', 'amount', 'urgency', 'cta', 'code', 'eyebrow', 'qualifier', 'subject', 'preview']);
// A compiled board says what each line is (data-role, FigmaText); else read it off the id.
// A field's id after its asset's (and a section's own key: "email-body/e1~s1/…").
const after = (assetId: string, id: string) => id.slice(assetId.length).replace(/^~[^/]+/, '').slice(1);
const isMain = (assetId: string, f: { id: string; role?: string }) => f.role ? MAIN.has(f.role)
  : after(assetId, f.id).split('/').some(p => MAIN.has(p) || MAIN.has(p.replace(/-\d+$/, '')));
const fieldName = (assetId: string, id: string) => {
  const parts = after(assetId, id).split('/').filter(p => !/^\d+$/.test(p) && p !== 'label' && p !== 'value');
  const last = parts.at(-1) ?? id;
  return FIELDS[last] ?? last.replace(/-\d+$/, '').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
};


const noop = () => {};

/** An email and its header: a send's header is the top of its email. */
const EMAIL = ['email-body', 'email-hero'];
const TYPE_WEIGHTS = (TYPE as { styles: { family: string; style: string }[] }).styles
  .map(st => ({ family: st.family, weight: /ExtraBold|Black/.test(st.style) ? 800 : /Bold|SemiBold/.test(st.style) ? 700 : 400 }));

/** Adding an asset type: one the template has, or a custom one by name. */
function AddType({ have, offered, onAdd }: { have: string[]; offered: string[]; onAdd: (format: string) => void }) {
  const [custom, setCustom] = useState<string | null>(null);
  const add = () => {
    const f = (custom ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (/^[a-z][a-z0-9-]*$/.test(f)) { onAdd(f); setCustom(null); }
  };
  const groups: [string, string[]][] = [['Main', ORDER.filter(f => offered.includes(f))],
    ['Site and text', offered.filter(f => !ORDER.includes(f))]];
  return custom === null
    ? <select className="st-addtype" value="" onChange={e => e.target.value === '\u0000' ? setCustom('') : e.target.value && onAdd(e.target.value)} aria-label="Add an asset type">
        <option value="">+ Add an asset type</option>
        {/* Every type the template has, the main ones first; those in the plan
            show as such (more of one is its + on the plan). */}
        {groups.map(([group, list]) => <optgroup key={group} label={group}>
            {list.map(f => <option key={f} value={f} disabled={have.includes(f)}>
              {nameOf(f)}{have.includes(f) ? ' · in the plan' : ''}</option>)}
          </optgroup>)}
        <option value={'\u0000'}>Custom…</option>
      </select>
    : <div className="st-row st-addtype">
        <input autoFocus value={custom} placeholder="Name, e.g. Homepage card" onChange={e => setCustom(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') add(); if (e.key === 'Escape') setCustom(null); }} />
        <button className="st-go" onClick={add}>Add</button>
        <button className="st-link" onClick={() => setCustom(null)}>Cancel</button>
      </div>;
}

/** The Figma token: asked for once at start when none is saved and it wasn't
 *  skipped; a gallery's "Add Figma token" asks again. */
function TokenPrompt() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let skipped = false;
    try { skipped = localStorage.getItem(TOKEN_SKIPPED) === '1'; } catch { /* private window */ }
    if (!skipped) void fetch('/api/figma-token').then(r => r.ok ? r.json() : null)
      .then(s => { if (s && !s.saved) setOpen(true); }, () => {});
    const ask = () => setOpen(true);
    window.addEventListener('sac:figma-token', ask);
    return () => window.removeEventListener('sac:figma-token', ask);
  }, []);
  return open ? <FigmaTokenDialog onClose={() => setOpen(false)} /> : null;
}

export function Studio() {
  return <><Campaigns /><TokenPrompt /></>;
}

function Campaigns() {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [library, setLibrary] = useState<UserMedia[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [fine, setFine] = useState(false);

  // A campaign named in the link opens straight away; otherwise, the start.
  const [starting, setStarting] = useState(!new URLSearchParams(location.search).get('s'));
  const [exporting, setExporting] = useState<'figma' | 'png' | null>(null);
  const [fonts, setFonts] = useState<FontReport | null>(null);
  useEffect(() => { const ask = () => setFonts(fontCheck(TYPE_WEIGHTS)); document.fonts?.ready.then(ask) ?? ask(); }, []);
  const [exportSaid, setExportSaid] = useState('');
  useEffect(() => {
    const want = new URLSearchParams(location.search).get('s');
    if (want) loadSession(want).then(setSheet, () => setStarting(true));
  }, []);
  // Read again whenever a campaign opens: a brief's files are added to it just before.
  useEffect(() => { listUserMedia().then(setLibrary, noop); }, [sheet?.id]);
  // The base file is never saved over (the server refuses it too): changes to it make a new campaign (below).
  const save = useAutosave(sheet as Sheet, !!sheet && !sheet.base);
  // The colour check, in the background: after Create, and whenever an asset's look changes (contrastPass.ts).
  useContrastPass(sheet, setSheet, open);
  // A desktop and its mobile (LP, PLP card) say and show the same: a change to one's headline, subhead, paragraph,
  // button or hero picture (typed, Claude's fit, a swap) goes to the other -- its words, its picture, not its crop.
  const twins = useMemo(() => sheet?.templateId === 'cdp_campaigns' ? cdpTwins(sheet) : {},
    [sheet?.id, sheet?.assets.map(a => `${a.id}:${a.variant}`).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastEdits = useRef<{ id: string; edits: Edits } | null>(null);
  // What the last pass wrote to twins: not passed on again (a desktop's second picture goes to mobile's hero, and that
  // must not come back to the desktop's hero).
  const echoed = useRef(new Set<string>());
  useEffect(() => {
    if (!sheet) return;
    const prev = lastEdits.current?.id === sheet.id ? lastEdits.current.edits : null;
    lastEdits.current = { id: sheet.id, edits: sheet.edits };
    if (!Object.keys(twins).length) return;
    const skip = echoed.current; echoed.current = new Set();
    const text: Record<string, string> = {}, pic: Edits['pic'] = {}, aiFit: NonNullable<Sheet['aiFit']> = {};
    for (const [k, t] of Object.entries(twins)) {
      if (skip.has(k)) continue;
      const now = sheet.edits.text[k], fit = sheet.aiFit?.[k];
      // Opened: a line Claude fitted whose twin still says the words before -- or was fitted on its own to other words:
      // both take the shorter, which fits both boxes.
      const other = sheet.aiFit?.[t], twin = sheet.edits.text[t];
      const opened = !prev && fit && !fit.declined && now === fit.text && (twin === fit.from
        || (!!other && !other.declined && twin === other.text && twin !== now && now.length < twin.length));
      if (opened || (prev && now !== prev.text[k] && now !== undefined && sheet.edits.text[t] !== now)) {
        text[t] = now!;
        if (fit?.text === now) aiFit[t] = { ...fit, from: sheet.aiFit?.[t]?.from ?? fit.from };
      }
      const a = sheet.edits.pic[k], b = prev?.pic[k];
      if (prev && a && (a.url !== b?.url || a.zone !== b?.zone || a.hidden !== b?.hidden)) {
        const was = sheet.edits.pic[t] ?? FRESH_PIC;
        if (was.url !== a.url || was.zone !== a.zone || was.hidden !== a.hidden)
          pic[t] = { ...was, url: a.url, zone: a.zone, hidden: a.hidden, whole: a.whole, auto: true, autoFor: undefined };
      }
    }
    if (!Object.keys(text).length && !Object.keys(pic).length) return;
    for (const t of [...Object.keys(text), ...Object.keys(pic)]) echoed.current.add(t);
    setSheet(s => s && s.id === sheet.id ? { ...s, updatedAt: new Date().toISOString(),
      edits: { ...s.edits, text: { ...s.edits.text, ...text }, pic: { ...s.edits.pic, ...pic } }, aiFit: { ...s.aiFit, ...aiFit } } : s);
  }, [sheet?.edits]); // eslint-disable-line react-hooks/exhaustive-deps
  // Cmd+Z / Cmd+Shift+Z: the campaign a step back or forward.
  useUndo(sheet, setSheet);
  // The campaign's own media: its brief's files and what's added in it -- not every campaign's (the org's graphics stay
  // and saved vendor logos stay everywhere). A campaign saved before it kept a list sees the whole library.
  const own = sheet?.media ? new Set(sheet.media) : undefined;
  const scoped = useMemo(() => own ? library.filter(m => m.kind === 'mark' || m.kind === 'brand' || own.has(m.id)) : library,
    [library, sheet?.media]); // eslint-disable-line react-hooks/exhaustive-deps
  // Something added in the campaign (an upload, a cut-out, a logo) joins its media.
  const addToCampaign: typeof setLibrary = f => setLibrary(all => {
    const next = typeof f === 'function' ? f(all) : f;
    const fresh = next.filter(m => !all.some(a => a.id === m.id)).map(m => m.id);
    if (fresh.length) setSheet(s => s && s.media ? { ...s, media: [...new Set([...s.media, ...fresh])] } : s);
    return next;
  });
  const api = useEditApi({ edits: sheet?.edits ?? EMPTY, library: scoped, setLibrary: addToCampaign,
    setEdits: f => setSheet(s => s && ({ ...s, edits: f(s.edits), updatedAt: new Date().toISOString() })) });
  const { selected, select } = api;
  const openSheet = (s: Sheet) => { history.replaceState(null, '', `?s=${encodeURIComponent(s.id)}`); setSheet(s); setStarting(false); };
  // The base file (every CDP design) is read-only: the first change made by hand -- a click or a key just before it,
  // never smart placement settling on its own -- makes a new campaign from it, with that change, and opens it.
  const gesture = useRef(0);
  useEffect(() => {
    const mark = () => { gesture.current = Date.now(); }, kinds = ['pointerdown', 'keydown', 'input', 'change'] as const;
    for (const t of kinds) window.addEventListener(t, mark, true);
    return () => { for (const t of kinds) window.removeEventListener(t, mark, true); };
  }, []);
  const loadedBase = useRef<Sheet | null>(null);
  // One fork per change: a scroll-zoom is many events, and each made its own campaign while the first was opening.
  const forking = useRef(false);
  useEffect(() => {
    if (!sheet?.base) { loadedBase.current = null; forking.current = false; return; }
    if (forking.current) return;
    if (loadedBase.current?.id !== sheet.id) { loadedBase.current = sheet; return; }
    if (sheet === loadedBase.current || Date.now() - gesture.current > 2500) return;
    const now = new Date(), id = `${sheet.id}-${now.getTime().toString(36)}`;
    const copy: Sheet = { ...sheet, id, base: undefined, forkOf: sheet.id, createdAt: now.toISOString(), updatedAt: now.toISOString(),
      name: `${sheet.name.replace(/ · every design$/, '')} · ${now.toLocaleDateString()} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` };
    loadedBase.current = null; forking.current = true;
    void saveSession(copy).then(() => openSheet(copy), () => { forking.current = false; });
  }, [sheet]); // eslint-disable-line react-hooks/exhaustive-deps
  const toStart = () => { history.replaceState(null, '', location.pathname); setSheet(null); setOpen(null); setStarting(true); };

  if (starting) return <Start onOpen={openSheet} />;
  if (!sheet) return <main className="st"><p className="st-quiet">Opening…</p></main>;

  const template = templateById(sheet.templateId), outlook = specById(sheet.templateId);
  const formats = [...new Set(sheet.assets.map(a => a.format))]
    .sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  const all = sheet.assets.every(a => statusOf(sheet, a) === 'done');
  // Everything confirmed: straight out, to Figma or as PNGs.
  const out = async (how: 'figma' | 'png') => {
    setExporting(how); setExportSaid('');
    try {
      if (!sheet.base) await saveSession({ ...sheet, updatedAt: new Date().toISOString() });
      await (how === 'figma' ? downloadFigmaFile : downloadPngs)(sheet.id, sheet.name);
      setExportSaid(how === 'figma' ? 'Downloaded the Figma zip. In Figma: Plugins → CDP Studio Importer, then choose the zip.'
        : `Downloaded ${sheet.assets.length} PNGs in one zip.`);
    } catch (e) { setExportSaid(e instanceof Error ? e.message : String(e)); }
    setExporting(null);
  };
  // More or fewer of a type: built again from the brief, keeping what's been done.
  // Built again from the brief with a changed plan (or template), keeping
  // what's been done: edits, confirmations, and each asset's design and
  // sections where the template is the same.
  const replan = (patch: (s: Sheet) => Partial<NonNullable<Sheet['plan']>>, templateId?: string) => setSheet(s => {
    if (!s) return s;
    const plan = { ...s.plan, formats: [...new Set(s.assets.map(a => a.format))], ...patch(s) };
    const t = templateId ?? s.templateId;
    const next = buildSheet(s.brief.text, t, s.name, s.brief.html, s.brief.ai, plan);
    const old = new Map(s.assets.map(a => [a.id, a]));
    const same = t === s.templateId;
    const rebuilt: Sheet = { ...next, assets: next.assets.map(a => same && old.has(a.id)
        // (Its copy too: the fill wrote the brief's into it.)
        ? { ...a, variant: old.get(a.id)!.variant, parts: old.get(a.id)!.parts, copy: old.get(a.id)!.copy } : a), edits: s.edits,
      confirmed: s.confirmed, id: s.id, createdAt: s.createdAt, ...(s.media ? { media: s.media } : {}),
      // What the fill read and placed stays: the brief's copy, its files, each slot's picture, the photo order.
      ...(same ? { content: s.content, reads: s.reads, assign: s.assign, photoOrder: s.photoOrder, aiFit: s.aiFit, aiPlan: s.aiPlan } : {}) };
    // An asset added to a CDP campaign is filled from the brief as Create filled the rest (the others as they are).
    const added = rebuilt.assets.filter(a => !old.has(a.id));
    if (!same || !s.content || !added.length || rebuilt.templateId !== 'cdp_campaigns') return rebuilt;
    const filled = cdpFill({ ...rebuilt, assets: added }, s.content, s.reads ?? {}, library).sheet;
    // (A homepage card added in its other size says what its twin already says: one creative, HP_SIZES.)
    const twinOf = (a: SheetAsset) => HP_SIZES.has(a.format) ? rebuilt.assets.find(x => x !== a && HP_SIZES.has(x.format) && old.has(x.id)
      && x.id.split('/').slice(1).join('/') === a.id.split('/').slice(1).join('/')) : undefined;
    filled.assets = filled.assets.map(a => { const t = twinOf(a); return t ? { ...a, copy: t.copy } : a; });
    const fresh = new Map(filled.assets.map(a => [a.id, a]));
    // (The added assets' lines held to the copy style guide.)
    return applyGuide({ ...rebuilt, assets: rebuilt.assets.map(a => fresh.get(a.id) ?? a), edits: { ...rebuilt.edits, text: filled.edits.text },
      assign: filled.assign, photoOrder: s.photoOrder }, rebuilt);
  });
  // Fewer than one removes the type. An email and its header are one: a
  // send's header is its email's top, so their counts go together.
  const paired = (format: string) => EMAIL.includes(format) ? EMAIL : [format];
  const setCount = (format: string, n: number) => replan(s => n < 1
    ? { formats: [...new Set(s.assets.map(a => a.format))].filter(f => !paired(format).includes(f)) }
    : { quantities: { ...s.plan?.quantities, ...Object.fromEntries(paired(format).map(f => [f, Math.min(12, n)])) } });
  const addType = (format: string) => replan(s => ({ formats: [...new Set([...s.assets.map(a => a.format), ...paired(format)])] }));

  return <Ctx.Provider value={api}>
    <main className="st">
      <button className="st-link" onClick={toStart}>‹ All campaigns</button>
      <header className="st-top">
        <div>
          <input className="st-name" value={sheet.name} aria-label="Campaign name"
            onChange={e => setSheet(s => s && ({ ...s, name: e.target.value, updatedAt: new Date().toISOString() }))} />
          <p className="st-quiet">{templateLabel(sheet.templateId, outlook?.name)}</p>
          {sheet.base && <p className="st-quiet"><b>Base file, read-only.</b> Any change you make opens a new campaign from it.</p>}
          {fonts && !fonts.ok && <p className="st-quiet st-fonts" title={fonts.missing.map(m => `${m.family} ${m.weight}`).join(', ')}>
            {fonts.kitLoaded ? `${fonts.missing.length} font weight${fonts.missing.length === 1 ? '' : 's'} missing` : 'Brand fonts did not load'}</p>}
        </div>
        <ol className="st-steps" aria-label="Steps">
          <li className={all ? 'is-done' : 'is-on'}>Plan</li><li className={all ? 'is-done' : ''}>Build</li><li className={all ? 'is-on' : ''}>Export</li>
        </ol>
        <span className="st-quiet">{save.state === 'saving' ? 'Saving…' : save.state === 'failed' ? 'Not saved' : 'Saved'}</span>
      </header>
      {!sheet.brief.ai && sheet.templateId !== 'cdp_campaigns' && <p className="st-note">The brief was read without AI. Check each asset's copy as you build it.</p>}
      <ul className="st-plan">
        {formats.map(f => {
          const list = sheet.assets.filter(a => a.format === f), done = list.filter(a => statusOf(sheet, a) === 'done').length;
          return <li key={f} className={done === list.length ? 'is-done' : ''}>
            <div className="st-type"><b>{nameOf(f)}</b>
              <span className="st-quiet">{done === list.length ? 'All confirmed' : `${done} of ${list.length} confirmed`}</span></div>
            <div className="st-count">
              <button aria-label={list.length <= 1 ? 'Remove' : 'Fewer'} title={list.length <= 1 ? `Remove ${nameOf(f)}` : undefined}
                onClick={() => setCount(f, list.length - 1)}>−</button>
              <span>{list.length}</span>
              <button aria-label="More" onClick={() => setCount(f, list.length + 1)}>+</button>
            </div>
            <button className="st-go" onClick={() => { select(null); setOpen(f); }}>{done === list.length ? 'View' : 'Build'}</button>
          </li>;
        })}
      </ul>
      <div className="st-under">
        <AddType have={formats} onAdd={addType} offered={(template?.formats.map(f => f.format) ?? [])
          // A CDP campaign offers CDP's own assets, not the sale templates' types.
          .filter(f => sheet.templateId !== 'cdp_campaigns' || cdpHas(f) || f === 'email-hero')} />
        <button className="st-ghost st-fine-go" title="Every asset by type, side by side, with precise moves, alignment and backgrounds"
          onClick={() => { select(null); setFine(true);
            setOpen(formats.find(f => sheet.assets.some(a => a.format === f && statusOf(sheet, a) !== 'done')) ?? formats[0]); }}>Fine-tune</button>
      </div>
      {all && <section className="st-export">
        <div><b>Everything is confirmed</b>
          <span className="st-quiet">{exporting ? `Rendering ${sheet.assets.length} assets… long emails take a few minutes.` : exportSaid || 'Take it to Figma, or download it.'}</span></div>
        <button className="st-primary" disabled={!!exporting} onClick={() => out('figma')}>{exporting === 'figma' ? 'Exporting…' : 'Export to Figma'}</button>
        <button className="st-go" disabled={!!exporting} onClick={() => out('png')}>{exporting === 'png' ? 'Rendering…' : 'Download PNGs'}</button>
      </section>}
       {open && template && outlook && <Guard where={fine ? 'fine-tune' : `build ${open}`}><Build key={fine ? 'fine' : open} format={open} formats={formats} fine={fine} sheet={sheet} setSheet={setSheet}
        template={template} outlook={outlook} selected={selected} onClose={() => { setOpen(null); setFine(false); select(null); }} /></Guard>}
    </main>
  </Ctx.Provider>;
}

/** Build, and Fine-tune (`fine`): the same editor. Build is the quick pass
 *  through one type, an asset at a time. Fine-tune is every type in tabs, a
 *  type's assets side by side, and the precise tools besides: X/Y position,
 *  backgrounds, select several (shift-click or Select) and align, Reset an
 *  asset. Either confirms, so a campaign can go straight to Fine-tune. */
function Build({ format: start, formats, fine, sheet, setSheet, template, outlook, selected, onClose }: {
  format: string; formats: string[]; fine: boolean; sheet: Sheet; setSheet: (f: (s: Sheet | null) => Sheet | null) => void;
  template: NonNullable<ReturnType<typeof templateById>>; outlook: NonNullable<ReturnType<typeof specById>>;
  selected: string | null; onClose: () => void;
}) {
  const api = useEdits();
  const [format, setFormat] = useState(start);
  const list = sheet.assets.filter(a => a.format === format);
  const firstOpen = (f: string) => Math.max(0, sheet.assets.filter(a => a.format === f).findIndex(a => statusOf(sheet, a) !== 'done'));
  const [i, setI] = useState(() => firstOpen(start));
  const a = list[Math.min(i, list.length - 1)];
  const toTab = (f: string) => { setFormat(f); setI(firstOpen(f)); api.select(null); api.clearGroup(); };
  // The brief's own files, fed into the slots (edit/feed.ts).
  const briefFiles = useMemo(() => sheet.media?.length ? { files: sheet.media, order: sheet.assets.map(x => x.id), reads: sheet.reads, assign: sheet.assign, gifAssign: sheet.gifAssign, photoOrder: sheet.photoOrder } : null,
    [sheet.media, sheet.assets, sheet.gifAssign]);
  const variants = useMemo(() => Object.fromEntries(sheet.assets.map(x => [x.id, x.variant])), [sheet.assets]);
  const doc = useMemo(() => compose(sheet.brief.text, sendsOf(sheet), resolveBrief(sheet.brief.text, sheet.brief.html, sheet.brief.ai)),
    [sheet]);
  const sendIndex = a.scope.send ? doc.sends.findIndex(s => s.id === a.scope.send) : -1;

  // The asset fitted to its pane: whole for a banner or a hero, by width for an email.
  const pane = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<[number, number]>([800, 600]);
  useLayoutEffect(() => {
    const el = pane.current; if (!el) return;
    const fit = () => setRoom([el.clientWidth - 48, el.clientHeight - 48]);
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, []);
  // Its height as drawn: an email of sections is as tall as they are.
  const [drawn, setDrawn] = useState(a.size[1]);
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return;
    const at = () => (el.firstElementChild as HTMLElement | null)?.offsetHeight || a.size[1];
    const ro = new ResizeObserver(() => setDrawn(at())); ro.observe(el); return () => ro.disconnect();
  }, [a.id, a.size]);
  const tall = drawn > a.size[0] * 2;
  const fit = Math.min(1, room[0] / a.size[0], tall ? Infinity : room[1] / drawn);
  const whole = Math.min(1, room[0] / a.size[0], room[1] / drawn);
  // Zoom: 'fit' (by width for an email, whole otherwise), 'whole', or a scale.
  const [zoom, setZoom] = useState<'fit' | 'whole' | number>('fit');
  useEffect(() => setZoom('fit'), [a.id]);
  const k = zoom === 'fit' ? fit : zoom === 'whole' ? whole : zoom;
  const step = (by: number) => setZoom(Math.max(0.05, Math.min(3, Math.round(k * by * 100) / 100)));
  // A grid over the asset, cells across.
  const [grid, setGrid] = useState(0);
  const cell = grid ? a.size[0] / grid * k : 0;
  // Fine-tune: the type's assets side by side, emails three across, the rest
  // two, each at that width (and the zoom on top); Select, and Reset an asset.
  const [scale, setScale] = useState(1);
  const across = Math.min(list.length, drawn > a.size[0] * 2 ? 3 : 2);
  const kOf = (x: SheetAsset) => Math.min(1, (room[0] - 24 * (across - 1)) / (x.size[0] * across)) * scale;
  const [boxSelect, setBoxSelect] = useState(false);
  const [resetting, setResetting] = useState<string | null>(null);
  const resetAsset = (x: SheetAsset) => setSheet(s => s && ({ ...s, updatedAt: new Date().toISOString(),
    edits: Object.fromEntries(Object.entries(s.edits).map(([key, m]) => [key,
      m && typeof m === 'object' && !Array.isArray(m)
        // An email and its header are one set of edits: resetting either resets both.
        ? Object.fromEntries(Object.entries(m).filter(([id]) => !editIds(x).some(own => id === own || id.startsWith(`${own}/`) || id.startsWith(`${own}~`))))
        : m])) as Sheet['edits'] }));

  // Its copy: every editable run on it, as it reads now.
  // The list is the asset's own lines, read once per asset and design from
  // what the template draws (not what's typed): emptying a line keeps its field.
  const [fields, setFields] = useState<Fld[]>([]);
  useLayoutEffect(() => {
    const t = setTimeout(() => {
      const seen = new Set<string>();
      const els = [...stage.current?.querySelectorAll<HTMLElement>('.ed[data-id]') ?? []];
      // Each section's largest line is its title (by type size, in its band or its sheet).
      // Its designed size (its fit contract's), not the size copy-fit shrank it to.
      const sizeOf = (e: HTMLElement) => { const c = e.closest<HTMLElement>('[data-fit]')?.dataset.fit;
        try { const d = c ? (JSON.parse(c) as { designSize?: number }).designSize : undefined; if (d) return d; } catch { /* drawn size */ }
        return parseFloat(getComputedStyle(e).fontSize) || 0; };
      const biggest = new Map<Element | null, number>();
      for (const e of els) { const b = e.closest('.band, .sheet'); biggest.set(b, Math.max(biggest.get(b) ?? 0, sizeOf(e))); }
      setFields(els
        .map(e => ({ id: e.dataset.id!, text: e.dataset.default ?? e.innerText, role: e.closest<HTMLElement>('[data-role]')?.dataset.role,
          size: sizeOf(e), title: sizeOf(e) >= (biggest.get(e.closest('.band, .sheet')) ?? 0) - 0.5,
          band: [...biggest.keys()].indexOf(e.closest('.band, .sheet')) }))
        .filter(f => !seen.has(f.id) && seen.add(f.id) && !/^\W*(%|off)?\W*$/i.test(f.text.trim())));
    }, 50);
    return () => clearTimeout(t);
  }, [a.id, a.variant, JSON.stringify(a.parts), fine]);
  // The copy that matters: in a CDP campaign, what the brief put in or was typed -- where it now says other than the
  // template (every product button's "Shop Now" isn't news), and what the fill emptied (it wants copy). The template's
  // own words, the store's chrome among them, wait under More copy. Other templates go by their lines' roles.
  const mainLine = (f: Fld) => {
    if (sheet.templateId !== 'cdp_campaigns') return isMain(a.id, f);
    const typed = sheet.edits.text[f.id];
    return typed !== undefined && typed.trim().toLowerCase() !== f.text.trim().toLowerCase();
  };
  // Listed in the panel and fitted by Claude when too long: those, every body copy paragraph (a brand's own board keeps
  // its own -- still the campaign's copy), and any line that doesn't fit -- the board's own words untouched always fit
  // (the measure below), so a line that doesn't is the brief's (a button's copy set from the brief, not typed) or typed.
  // A problem is never left under More copy.
  const cdp = sheet.templateId === 'cdp_campaigns';
  const listed = (f: Fld) => mainLine(f) || (cdp && f.role === 'body') || (cdp && !!fits[f.id] && fits[f.id].status !== 'ok' && !!f.text.trim())
    // (A line the copy style guide changed: listed, its original a click away.)
    || (cdp && !!styledFor(sheet, a.id, f));
  const fittable = listed;
  // A line's name: in CDP, what it is by its size (a board's layer names are its own campaign's words -- "Ciasma
  // goggles"); elsewhere its role, else its id.
  // A CDP email's lines, named by what each is (understand.ts, as the fill reads them): one reading, never a second guess.
  const ROLE_FIELD: Record<string, string> = { headline: 'Title', eyebrow: 'Eyebrow', line: 'Line', paragraph: 'Body copy', button: 'Button', callout: 'Callout', offer: 'Offer' };
  const emailRoles = useMemo(() => sheet.templateId !== 'cdp_campaigns' || a.format !== 'email-body' ? new Map<string, string>()
    : new Map((a.parts ?? cdpOwnParts(a.variant)).flatMap(p => textRolesOf(p).map(r => [`${p.key ? `${a.id}~${p.key}` : a.id}/${r.field}`, ROLE_FIELD[r.role]] as const))),
  [sheet.templateId, a.id, a.format, a.variant, a.parts]); // eslint-disable-line react-hooks/exhaustive-deps
  // A PLP card's two lines, as Blake Hedges's spec names them and bounds them (40 and 82 characters): the card's own, on
  // its desktop and mobile mocks and on its files (which hold the desktop card's words, under the desktop card's ids).
  const plpOwner = a.format === 'plp-card-files' ? plpDesktopOf(a.id) : /^plp-card-(desktop|mobile)$/.test(a.format) ? a.id : undefined;
  const plpMax = (f: Fld) => !plpOwner ? undefined : f.id === `${plpOwner}/header` ? PLP_HEADER : f.id === `${plpOwner}/subhead` ? PLP_SUBHEAD : undefined;
  const nameFor = (f: Fld) => {
    if (plpMax(f)) return f.id.endsWith('/header') ? 'Header' : 'Subhead';
    const said = emailRoles.get(f.id);
    if (said) return said;
    if (f.role && FIELDS[f.role]) return FIELDS[f.role];
    if (sheet.templateId !== 'cdp_campaigns') return fieldName(a.id, f.id);
    if (/\/(subject|preview)$/.test(f.id)) return fieldName(a.id, f.id);
    if (isButtonField(f.id.split('/').slice(-2).join('/')) || /\b(cta|button)/i.test(f.id.split('/').pop() ?? '')) return 'Button';
    // Its section's title: the largest of the section's copy that matters (a store page's own big lines aside).
    const peers = fields.filter(x => x.band === f.band && mainLine(x) && !/\b(cta|button)/i.test(x.id.split('/').pop() ?? ''));
    const top = Math.max(0, ...peers.map(x => x.size ?? 0));
    return mainLine(f) ? ((f.size ?? 0) >= top - 0.5 ? 'Title' : 'Line') : f.title ? 'Title' : 'Line';
  };
  // The line selected on the asset, if it's one of these.
  const pickedLine = fields.find(f => f.id === api.selected);
  // Proofing against Backcountry's copy style guide (copyGuide.ts): what a line still breaks -- typed by hand, or the
  // brief's original kept (not flagged: the designer's call) -- with the guide's version a click away; over the guide's
  // character count for its asset; an email's subject line and preview (~40 each, an emoji in one of them).
  const guideCtx = useMemo(() => cdp ? campaignGuide(sheet) : undefined, [cdp, sheet.brief?.text, sheet.content, sheet.layout?.campaign]); // eslint-disable-line react-hooks/exhaustive-deps
  const slotKinds = useMemo(() => cdp ? textKinds(sheet) : undefined, [cdp, sheet.assets]); // eslint-disable-line react-hooks/exhaustive-deps
  const roleOfSlot = useMemo(() => guideRoles(sheet), [sheet.content, sheet.layout?.campaign]); // eslint-disable-line react-hooks/exhaustive-deps
  const proofFor = (f: Fld): Proof | undefined => {
    if (!guideCtx || !slotKinds) return undefined;
    const value = sheet.edits.text[f.id] ?? f.text, st = sheet.styled?.[f.id];
    const ai = sheet.aiFit?.[f.id];
    if (!value.trim() || (st?.declined && value === st.from) || (ai?.declined && value === ai.from)) return undefined;
    const env = /^(?:Sender Name: [^\n]*\n)?SL: ([^\n]*)\nP(?:review|H): ([\s\S]*)$/.exec(value);
    if (env) {
      const [, subject, preview] = env, notes = proofEnvelope(subject, preview.trim());
      const kept = [`${a.id}#subject`, `${a.id}#preview`].some(k => sheet.styled?.[k]?.declined);
      const s1 = styleLine(subject, 'subject', guideCtx), s2 = styleLine(preview, 'subject', guideCtx);
      const fix = !kept && (s1.text !== subject || s2.text !== preview) ? value.replace(`SL: ${subject}`, `SL: ${s1.text}`).replace(`: ${preview}`, `: ${s2.text}`) : undefined;
      const rules = [...new Set([...s1.rules, ...s2.rules])];
      if (fix) notes.unshift(`Not to the copy guide: ${rules.join(', ')}`);
      return notes.length ? { notes, fix, rules } : undefined;
    }
    const k = slotKinds.get(f.id); if (!k) return undefined;
    const role = roleOfSlot(f.id, k, value), s = styleLine(value, role, guideCtx), notes: string[] = [];
    const fix = s.text !== value ? s.text : undefined;
    if (fix) notes.push(`Not to the copy guide: ${s.rules.join(', ')}`);
    const n = guideLength(k.format, role);
    if (n && overCount(value.length, n)) notes.push(`Over the guide's ~${n} characters (${value.length})`);
    return notes.length ? { notes, fix, rules: s.rules } : undefined;
  };
  // The campaign's product names, as the words that make each (copyGuide.ts nameCore): a line that is one is never cut.
  const nameCores = useMemo(() => new Set([...(sheet.layout?.campaign?.products ?? []).map(p => p.name), ...(sheet.content?.products ?? []).map(p => p.name)]
    .filter((n): n is string => !!n).map(n => nameCore(n, sheet.content?.brand))), [sheet.layout?.campaign?.products, sheet.content]);
  // How each line fits now, measured as the studio's copy check measures it.
  const [fits, setFits] = useState<Record<string, FieldFit>>({});
  // (Measured again as the drawing settles -- a design's fonts and pictures arriving after its first frame, the
  // first pass landing a moment after a design change -- so a line that only runs over once it's all in is seen.)
  const [settled, setSettled] = useState(0);
  useEffect(() => {
    const el = stage.current; if (!el) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const again = () => { clearTimeout(t); t = setTimeout(() => setSettled(n => n + 1), 400); };
    const ro = new ResizeObserver(again); ro.observe(el);
    const mo = new MutationObserver(again); mo.observe(el, { subtree: true, childList: true, characterData: true });
    void document.fonts.ready.then(again);
    return () => { clearTimeout(t); ro.disconnect(); mo.disconnect(); };
  }, [a.id, a.variant]);
  // The PLP card's logo files with no logo (their placeholders are never exported), read off the drawing as it settles.
  const [missingLogos, setMissingLogos] = useState<string[]>([]);
  useEffect(() => {
    const t = setTimeout(() => { const now = a.format === 'plp-card-files' ? [...(stage.current?.querySelectorAll<HTMLElement>('[data-logo-missing]') ?? [])].map(e => e.dataset.logoMissing ?? '') : [];
      setMissingLogos(m => m.join() === now.join() ? m : now); }, 200);
    return () => clearTimeout(t);
  }, [a.id, a.format, settled]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const t = setTimeout(() => {
      const out: Record<string, FieldFit> = {};
      for (const f of fields) {
        const el = stage.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(f.id)}"]`);
        // A CDP line saying the board's own words (untouched, or written back as they were) is drawn as the design draws
        // it: it fits (the panel's character estimate read the footer's own address as "Too long").
        // (Its text as written, not innerText: a capitalised line reads "UP" there, the board's "Up".)
        if (el) out[f.id] = sheet.templateId === 'cdp_campaigns' && (el.textContent ?? '').trim() === f.text.trim()
          ? { status: 'ok', chars: f.text.length, ideal: 0, max: f.text.length, note: '' } : measureField(el, el.innerText);
        // A product's name is never cut (the user, 2026-12-15): one too long for its box is fitted to it -- the type
        // steps down -- and said so, never "Cut 10 characters" in red.
        const m = out[f.id];
        if (el && m && m.status !== 'ok' && sheet.templateId === 'cdp_campaigns' && nameCores.has(nameCore(el.innerText, sheet.content?.brand))) {
          let design = 0; try { design = (JSON.parse(el.closest<HTMLElement>('[data-fit]')?.dataset.fit ?? '{}') as { designSize?: number }).designSize ?? 0; } catch { /* none */ }
          const pct = design ? Math.round(parseFloat(getComputedStyle(el).fontSize) / design * 100) : 0;
          out[f.id] = { ...m, status: 'contract', ideal: 0, note: `Product name kept whole${pct ? ` · type at ${pct}%` : ''}` };
        }
      }
      // A PLP card's header and subhead are held to the spec's count (40, 82), not to what the box would hold.
      for (const f of fields) { const m = plpMax(f), v = out[f.id];
        if (m && v) out[f.id] = { ...v, ideal: m, max: m, ...(v.chars > m ? { status: 'wrap' as const, note: `Cut ${v.chars - m} character${v.chars - m === 1 ? '' : 's'}` } : {}) }; }
      setFits(f => JSON.stringify(f) === JSON.stringify(out) ? f : out);
    }, 120);
    return () => clearTimeout(t);
  }, [fields, sheet.edits.text, a.variant, settled]);
  // Lines over their contract, fitted by Claude: once measured, every line that matters and runs past what its box
  // holds (not an offer, price, code, date or legal line) goes to Claude in one call, its budget the contract's; what
  // comes back goes in, marked, with the brief's original a click away. A line put back is never fitted again.
  const asking = useRef(new Set<string>());
  useEffect(() => {
    if (sheet.templateId !== 'cdp_campaigns' || sheet.base) return;
    // A line Claude fitted that still runs over as drawn (a character count is only an estimate of width): once more,
    // to a tighter count. Never a third time, never one the brief's original was put back on.
    // A fit is its design's: a slot of the same name in another design is another box, fitted afresh.
    const fitOf = (f: Fld) => { const x = sheet.aiFit?.[f.id]; return x && (!x.design || x.design === a.variant) ? x : undefined; };
    const again = (f: Fld) => { const x = fitOf(f); return !!x && !x.declined && (x.tries ?? 1) < 2 && (sheet.edits.text[f.id] ?? f.text) === x.text; };
    // A line Claude fitted that the fill has since written back as the brief's: fitted again.
    const back = (f: Fld) => { const x = fitOf(f); return !!x && !x.declined && !x.written && (sheet.edits.text[f.id] ?? f.text) === x.from && x.from !== x.text; };
    const key = (f: Fld) => `${f.id}@${a.variant}#${fitOf(f)?.tries ?? 0}#${sheet.edits.text[f.id] ?? f.text}`;
    // A story's link sticker (the user, 2026-12-18): words the brief gives it past 20 characters (what "Shop All
    // StretchDown" holds at full size) go to Claude for 20 or fewer, once; "Shop Now" and words typed by hand stand.
    const sticker = a.format === 'paid-social-story' && sheet.content
      ? storyButton(sheet.brief.text, sheet.content, sheet.assets.filter(x => x.format === 'paid-social-story').findIndex(x => x.id === a.id)) : undefined;
    // A PLP card's header and subhead past Blake Hedges's spec (40 and 82 characters, two lines each; the user,
    // 2026-12-18): the brief's words -- as the fill wrote them, untouched -- go to Claude for that many, once.
    const longPlp = (f: Fld) => { const m = plpMax(f), v = sheet.edits.text[f.id] ?? f.text, typed = sheet.edits.text[f.id];
      return !!m && v.length > m && !fitOf(f) && (typed === undefined || typed === sheet.fillText?.[f.id]); };
    const longSticker = (f: Fld) => (!!sticker && f.id === `${a.id}/cta` && sticker.length > STICKER_CHARS && !fitOf(f)
      && (sheet.edits.text[f.id] ?? f.text) === sticker) || longPlp(f);
    const want = fields.filter(f => ((fittable(f) && fits[f.id]?.status === 'wrap' && (!fitOf(f) || again(f) || back(f))) || longSticker(f)) && !asking.current.has(key(f)))
      .map(f => ({ f, v: sheet.edits.text[f.id] ?? f.text, second: again(f), max: longPlp(f) ? plpMax(f) : longSticker(f) ? STICKER_CHARS : undefined }))
      .filter(({ v }) => v.trim() && !/[%$€£]|\b\d{1,2}\/\d{1,2}\b|\bcode\b|T&C|\bvalid\b|\boffer\b|\bterms\b/i.test(v))
      // (A line that is a product's name alone: never sent -- the name stays whole, the type steps down or wraps.)
      .filter(({ v }) => !nameCores.has(nameCore(v, sheet.content?.brand)));
    if (!want.length) return;
    for (const { f } of want) asking.current.add(key(f));
    const role = (f: Fld) => { const n = nameFor(f); return n === 'Button' ? 'button' : n === 'Title' || n === 'Header' ? 'title' : 'line'; };
    void fetch('/ai/fit', { method: 'POST', headers: { 'content-type': 'application/json' },
      // (The campaign's product names go with them: a fit never shortens one.)
      body: JSON.stringify({ lines: want.map(({ f, v, second, max }) => ({ id: f.id, role: role(f), text: v, max: max ?? (second ? Math.floor(fits[f.id].max * 0.85) : fits[f.id].max), brand: sheet.content?.brand,
        names: [...new Set([...(sheet.layout?.campaign?.products ?? []).map(p => p.name), ...(sheet.content?.products ?? []).map(p => p.name)].filter((n): n is string => !!n))] })) }) })
      .then(r => r.json()).then((j: { lines?: { id: string; text: string; reworded: boolean }[] }) => setSheet(s => {
        if (!s || !j.lines?.length) return s;
        const text = { ...s.edits.text }, aiFit = { ...(s.aiFit ?? {}) }, guide = campaignGuide(s);
        for (const l0 of j.lines) {
          const asked = want.find(w => w.f.id === l0.id);
          // Claude's fit held to the copy style guide, as the first pass's lines are.
          const l = asked ? { ...l0, text: styleLine(l0.text, ({ title: 'header', line: 'subheader', button: /^(email-|secondary-email)/.test(a.format) ? 'email-button' : 'button' } as Record<string, GuideRole>)[role(asked.f)], guide).text } : l0;
          // Typed over while Claude was at it: the typing stands.
          if (!asked || (s.edits.text[l.id] ?? asked.f.text) !== asked.v) continue;
          const prior = s.aiFit?.[l.id], was = prior && (!prior.design || prior.design === a.variant) ? prior : undefined;
          // Fitted again from the brief's own words (written back by the fill): a first fit, its tries anew.
          const anew = !!was && asked.v === was.from;
          text[l.id] = l.text; aiFit[l.id] = { from: asked.second && was ? was.from : asked.v, text: l.text, reworded: l.reworded || (!anew && !!was?.reworded),
            tries: (anew ? 0 : was?.tries ?? 0) + 1, design: a.variant };
        }
        return { ...s, edits: { ...s.edits, text }, aiFit, updatedAt: new Date().toISOString() };
      })).catch(() => { for (const { f } of want) asking.current.delete(key(f)); });
  }, [fits]); // eslint-disable-line react-hooks/exhaustive-deps

  // The side panels' widths, dragged by the bars between them, kept per browser.
  const [cols, setCols] = useState<[number, number]>(() => {
    try { const v = JSON.parse(localStorage.getItem('st-cols') ?? ''); if (Array.isArray(v) && v.length === 2) return v as [number, number]; }
    catch { /* none yet, or no storage */ }
    return [300, 380];
  });
  const drag = (side: 0 | 1) => (e: React.MouseEvent) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = cols[side];
    const move = (m: MouseEvent) => setCols(c => {
      const w = Math.max(220, Math.min(720, w0 + (side ? x0 - m.clientX : m.clientX - x0)));
      const next: [number, number] = side ? [c[0], w] : [w, c[1]];
      try { localStorage.setItem('st-cols', JSON.stringify(next)); } catch { /* fine */ }
      return next;
    });
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); document.body.style.cursor = ''; };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up); document.body.style.cursor = 'col-resize';
  };

  const status = statusOf(sheet, a);
  const confirm = () => {
    setSheet(s => s && confirming(s, [a]));
    const next = list.findIndex((x, j) => j > i && statusOf(sheet, x) !== 'done');
    if (next >= 0) setI(next);
  };
  // A CDP email changing design (the user, 2026-11-11, 2026-12-07): refilled by the brief's own fill, as Create filled
  // it; the pictures placed by hand follow what they were for (cdpFill.ts `carryDesignPictures`).
  const setDesign = (variant: string) => {
    const cdpEmail = sheet.templateId === 'cdp_campaigns' && a.format === 'email-body';
    // A CDP email: refilled into the new design by the brief's own fill (cdpFill) -- its brand, its products' names and
    // lines by role, the closer's button, another brand's words replaced -- as Create filled the first one.
    if (cdpEmail) {
      const designId = emailVariant(sheet.templateId, variant, sendIndex)?.id ?? variant;
      // A composed email (compose.ts): every block of its story restyled in the design's styles, its content kept -- no call.
      if (storyOf(sheet, a.id)) {
        // (The email's other assets of the same send -- its header -- take the design too, as the rules' path has them.)
        void listUserMedia().catch(() => [] as UserMedia[]).then(library => setSheet(s => { if (!s) return s;
          const next = applyGuide(applyComposition(s, library, { design: designId, asset: a.id }), s);
          return { ...next, assets: next.assets.map(x => x.id !== a.id && /^email-/.test(x.format) && x.scope.send === a.scope.send ? { ...x, variant, parts: undefined } : x) }; }));
        return;
      }
      void (async () => {
        let content = sheet.content;
        if (!content) try {
          const raw = (await readContent(sheet.brief.text)).content;
          content = checkContent({ ...raw, products: (raw.products ?? []).filter(p => p?.name), motion: !!raw.motion }, sheet.brief.text).content;
        } catch { content = undefined; }
        const library = await listUserMedia().catch(() => [] as UserMedia[]);
        // Files read before the reader said each one's product type and view (what the pictures are decided by): read
        // again, once (cached by the server from then on).
        let fresh: Record<string, FileRead> | undefined;
        const mine = library.filter(m => (sheet.media ?? []).includes(m.id));
        if (content && mine.some(m => ['product', 'lifestyle'].includes(sheet.reads?.[m.id]?.kind ?? '') && sheet.reads?.[m.id]?.view === undefined))
          try { fresh = Object.fromEntries((await understandFiles(mine.map(m => ({ id: m.id, file: m.file, name: m.name })), content.products.map(p => p.name))).reads.map(r => [r.id, r])); }
          catch { /* the readings it has */ }
        setSheet(s => {
          if (!s) return s;
          if (!content) return legacy(s, variant);
          const reads = { ...(s.reads ?? {}), ...(fresh ?? {}) };
          const filled = cdpFill({ ...s, content, reads }, content, reads, library, { asset: a.id, design: designId }).sheet;
          const moved = carryDesignPictures(s, { ...filled, assets: filled.assets.map(x => /^email-/.test(x.format) && x.scope.send === a.scope.send
            ? { ...x, variant, ...(x.id === a.id ? {} : { parts: undefined }) } : x) }, a.id);
          return applyGuide({ ...moved, updatedAt: new Date().toISOString() }, s);
        });
      })();
      return;
    }
    // Any other asset of a composed campaign (compose.ts): its content fitted into the design picked -- no call.
    if (sheet.layout?.composition?.assets) {
      void listUserMedia().catch(() => [] as UserMedia[]).then(library => setSheet(s => s && applyGuide(applyAssetContent(s, library, a.id, variant), s)));
      return;
    }
    setSheet(s => s && legacy(s, variant));
  };
  // Every other design change (and a CDP email whose brief couldn't be read): the brief's labels, as before.
  const legacy = (s: Sheet, variant: string): Sheet => {
      const cdpEmail = s.templateId === 'cdp_campaigns' && a.format === 'email-body';
      const facts = cdpEmail ? readCdpBrief(s.brief.text, s.name) : undefined;
      const designId = emailVariant(s.templateId, variant, sendIndex)?.id ?? variant;
      const built = facts?.deliverables.length ? cdpBriefEmail(designId, a.id, { blocks: facts.blocks, theme: facts.theme, copy: facts.copy })
        : s.templateId === 'cdp_campaigns' && a.format === 'secondary-email' ? { parts: undefined, texts: cdpSecondaryTexts(variant, a.id, a.copy) } : undefined;
      return applyGuide({ ...s, updatedAt: new Date().toISOString(),
        ...(built ? { edits: { ...s.edits, text: { ...s.edits.text, ...built.texts } } } : {}),
        assets: s.assets.map(x => (/^email-/.test(a.format) ? x.scope.send === a.scope.send && /^email-/.test(x.format)
            // Paid social is one ad in three sizes: one design.
            : PAID_SIZES.has(a.format) ? PAID_SIZES.has(x.format) && paidRoot(x.id) === paidRoot(a.id) : x.id === a.id)
          ? { ...x, variant, parts: x.id === a.id ? built?.parts : undefined } : x) }, s);
  };
  const setParts = (parts: EmailPart[] | undefined, assign?: Record<string, string>) => {
    // A composed email (compose.ts): a section replaced in place by another style -- a new section where a block's was --
    // is that block restyled: its content goes into the new style. Anything else (a section moved, hidden, added or
    // removed) is kept as the designer left it; a block removed stays out of later restyles.
    const comp = storyOf(sheet, a.id), cur = a.parts ?? [];
    if (comp && parts) {
      const blocks = new Set(comp.blocks.map(b => b.id)), had = new Set(cur.map(p => p.key)), has = new Set(parts.map(p => p.key));
      const styles = { ...comp.styles }; let restyled = false;
      // (A restyle keeps the count and puts a section with a new key -- or the design's own, keyless -- where a block was.)
      if (parts.length === cur.length) parts.forEach((p, i) => { const was = cur[i];
        if (was?.key && blocks.has(was.key) && !has.has(was.key) && !(p.key && had.has(p.key))) { styles[was.key] = `${p.design}:${p.section}`; restyled = true; } });
      if (restyled) {
        void listUserMedia().catch(() => [] as UserMedia[]).then(library => setSheet(s => s && applyGuide(applyComposition(s, library, { styles, asset: a.id }), s)));
        return;
      }
      // (A block's section turned back on -- or any other change -- while its style can't show the block's words, as an
      // old composition left it: the block takes a style that can, its content kept.)
      // (A section shown or hidden is the only one looked at: a toggle never restyles the others.)
      const toggle = parts.length === cur.length && parts.every((p, i) => p.key === cur[i].key && p.design === cur[i].design && p.section === cur[i].section);
      if (!assign && parts.some((p, i) => p.key && blocks.has(p.key) && !p.off && (!toggle || cur[i].off) && !styleFits(sheet, a.id, p.key, `${p.design}:${p.section}`))) {
        void listUserMedia().catch(() => [] as UserMedia[]).then(library => setSheet(s => s && applyGuide(applyComposition(
          { ...s, assets: s.assets.map(x => x.id === a.id ? { ...x, parts } : x) }, library, { styles: { ...comp.styles }, asset: a.id }), s)));
        return;
      }
      const first = sheet.assets.find(x => x.format === 'email-body')?.id === a.id, keyOf = (b: string) => first ? b : `${a.id}#${b}`;
      const gone = [...blocks].filter(b => had.has(b) && !has.has(b)).map(keyOf);
      if (gone.length) setSheet(s => s && s.layout ? { ...s, layout: { ...s.layout, removed: [...new Set([...(s.layout.removed ?? []), ...gone])] } } : s);
    }
    setSheet(s => s && ({ ...s, updatedAt: new Date().toISOString(),
      assets: s.assets.map(x => x.id === a.id ? { ...x, parts } : x), ...(assign ? { assign: { ...s.assign, ...assign } } : {}) }));
  };
  const emailDesigns = /^email-/.test(format) && sendIndex >= 0 ? EMAIL_VARIANTS[sheet.templateId] ?? [] : [];
  const siteDesigns = SITE_VARIANTS[sheet.templateId]?.[format] ?? [];
  const designs = emailDesigns.length ? emailDesigns : siteDesigns;
  const design = emailDesigns.length ? emailVariant(sheet.templateId, a.variant, sendIndex)?.id
    : siteDesigns.find(d => d.id === a.variant)?.id ?? siteDesigns[0]?.id;
  // Something the designer added (a graphic, a text layer) can be removed again.
  const added = (m => m ? [m[2] ? 'graphic' : 'text', m[1], m[2] ?? m[3]] as const : null)(
    selected?.match(/^(.*)\/(?:graphic\/([^/]+)\/(?:mark|brand\/0|product\/0)|custom-text\/([^/]+))$/));
  // Build is the quick pass: copy, photos, logos, graphics. A background
  // (an asset's or a panel's ground) is Fine-tune's, not Build's -- but for the CPLP callout's copy panel, whose
  // colour is part of the design (the user, 2026-12-10) -- the CPLP tile, a solid colour, and the LP header's panel (the user, 2026-12-18).
  const panel = !!selected && /\/(?:callout-\d+\/panel|card-\d+|card-hero\/panel)\/fill$/.test(selected);
  const picked = selected && (fine || panel || !/\/fill$/.test(selected)) ? selected : null;
  // A social's button (picked by its words or as a whole) can be deleted with its words, and restored (the user, 2026-12-10).
  const ctaOf = picked && SOCIAL_FORMATS.has(a.format) ? /^(.*\/cta)(?:\/button)?$/.exec(picked)?.[1] : undefined;
  const cta = ctaOf ? `${ctaOf}/button` : null, ctaOff = !!cta && !!api.edits.off?.[cta];
  const kind = !picked ? null : picked === cta && ctaOff ? 'deleted' : picked.endsWith('/photo') || /\/pic$|\/el\//.test(picked)
    || document.querySelector(`[data-id="${CSS.escape(picked)}"]`)?.matches('.pic:not(.media)') ? 'photo'
    : /\/fill$/.test(picked) ? 'shape' : isMediaSlot(picked) ? 'media'
    // A button moved as one (CdpMove): its size and place, its words edited on their own.
    : document.querySelector(`[data-id="${CSS.escape(picked)}"]`)?.matches('.mv') ? 'group' : 'text';
  const confirmAll = () => setSheet(s => s && confirming(s, list.filter(x => statusOf(s, x) !== 'done')));
  const doneOf = (f: string) => sheet.assets.filter(x => x.format === f && statusOf(sheet, x) === 'done').length;
  const countOf = (f: string) => sheet.assets.filter(x => x.format === f).length;

  return <div className={`st-sheet${fine ? ' st-fine' : ''}`} role="dialog" aria-label={fine ? 'Fine-tune' : nameOf(format)}>
    <header className="st-bar">
      <button className="st-link" onClick={onClose}>‹ All assets</button>
      <h2>{fine ? 'Fine-tune' : nameOf(format)}</h2>
      {fine && <nav className="st-tabs">
        {formats.map(f => <button key={f} className={`${f === format ? 'is-on' : ''}${doneOf(f) === countOf(f) ? ' is-done' : ''}`}
          onClick={() => toTab(f)}>{nameOf(f)} <small>{doneOf(f)}/{countOf(f)}</small></button>)}
      </nav>}
      {!fine && list.length > 1 && <nav className="st-carousel">
        <button onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0} aria-label="Previous">‹</button>
        {list.map((x, j) => <button key={x.id} className={`st-dot is-${statusOf(sheet, x)}${j === i ? ' is-on' : ''}`}
          onClick={() => setI(j)} title={x.label}>{j + 1}</button>)}
        <button onClick={() => setI(Math.min(list.length - 1, i + 1))} disabled={i === list.length - 1} aria-label="Next">›</button>
      </nav>}
      {!fine && <span className="st-quiet st-label">{a.label}</span>}
    </header>
    <div className="st-body" style={{ gridTemplateColumns: `${cols[0]}px 6px 1fr 6px ${cols[1]}px` }}>
      <aside className="st-copy">
        <h3>Copy</h3>
        {/* The line clicked on the asset, found in the long list and shown here (More copy stays closed). */}
        {pickedLine && !listed(pickedLine) && <div className="st-picked"><span className="st-quiet">Selected on the asset</span>
          <Field key={`picked-${pickedLine.id}`} f={pickedLine} fit={fits[pickedLine.id]} proof={proofFor(pickedLine)} on name={nameFor(pickedLine)} design={a.variant} assetId={a.id} sheet={sheet} setSheet={setSheet} /></div>}
        {fields.filter(listed).map(f => <Field key={f.id} f={f} fit={fits[f.id]} proof={proofFor(f)} on={f.id === api.selected} name={nameFor(f)} design={a.variant} assetId={a.id} sheet={sheet} setSheet={setSheet} />)}
        {!fields.some(listed) && <p className="st-quiet">Nothing from the brief on this one.</p>}
        {/* A PLP card's logo file that has no logo to hand over (PlpFiles.tsx): not in the export, and said here. */}
        {missingLogos.length > 0 && <p className="st-quiet" style={{ color: '#C00000' }}>
          {`Missing: the ${missingLogos.join(' and ')} logo file${missingLogos.length === 1 ? '' : 's'} (${sheet.content?.brand || 'the brand'}). Not in the export until a logo is added.`}</p>}
        {/* Copy the brief supplies that no asset carries, for this kind of asset or the whole campaign: listed, never
            dropped quietly. Live: a line typed in anywhere leaves the list. */}
        {(() => {
          if (!sheet.content?.copy?.length) return null;
          const kind = briefAssetOf(a.format);
          const left = unplacedLines(sheet.content, sheet.assets, sheet.edits.text).filter(l => l.for === kind || l.for === 'any');
          return left.length ? <div className="st-unplaced"><h4>From the brief, not in any asset yet</h4>
            {left.map(l => <div key={l.text} className="st-field is-wrap"><span className="st-field-head">{l.role}{l.part ? ` · ${l.part}` : ''}</span>
              <span className="st-unplaced-text">{l.text}</span>
              <button type="button" className="st-link" onClick={() => void navigator.clipboard?.writeText(l.text)}>Copy</button></div>)}
          </div> : null;
        })()}
        {fields.some(f => !listed(f)) && <details className="st-more"><summary>More copy (template)</summary>
          {fields.filter(f => !listed(f)).map(f => <Field key={f.id} f={f} fit={fits[f.id]} name={nameFor(f)} design={a.variant} assetId={a.id} sheet={sheet} setSheet={setSheet} />)}
        </details>}
      </aside>
      <div className="st-split" onMouseDown={drag(0)} role="separator" aria-orientation="vertical" title="Drag to resize" />
      <section className="st-stage" ref={pane}>
        <div className="st-zoom" role="group" aria-label="Zoom">
          {fine ? <>
            <button onClick={() => setScale(z => Math.max(0.3, Math.round(z / 1.25 * 100) / 100))} aria-label="Zoom out">−</button>
            <button className="st-zoom-k" onClick={() => setScale(1)} title="Side by side, fitted">{Math.round(scale * 100)}%</button>
            <button onClick={() => setScale(z => Math.min(4, Math.round(z * 1.25 * 100) / 100))} aria-label="Zoom in">+</button>
            <span className="st-zoom-sep" />
            <button className={boxSelect ? 'is-on' : ''} onClick={() => setBoxSelect(v => !v)} title="Drag over an asset to select several things">Select</button>
          </> : <>
          <button onClick={() => step(1 / 1.25)} aria-label="Zoom out">−</button>
          <button className="st-zoom-k" onClick={() => setZoom('fit')} title="Fit to width">{Math.round(k * 100)}%</button>
          <button onClick={() => step(1.25)} aria-label="Zoom in">+</button>
          <button className={`st-zoom-all${zoom === 'whole' ? ' is-on' : ''}`} onClick={() => setZoom('whole')} title="See the whole asset">Fit all</button>
          <span className="st-zoom-sep" />
          </>}
          <button className={grid ? 'is-on' : ''} onClick={() => setGrid(g => g ? 0 : 12)} title="A grid over the asset">Grid</button>
          {grid > 0 && <>
            <button onClick={() => setGrid(g => Math.max(4, g - 4))} aria-label="Fewer grid lines">−</button>
            <button onClick={() => setGrid(g => Math.min(48, g + 4))} aria-label="More grid lines">+</button>
          </>}
        </div>
        {/* The asset at the zoom (CSS zoom, as the editing tools measure it), and the grid over it. */}
        {!fine && <div className="col st-canvas" style={{ width: a.size[0] * k }}>
          <div ref={stage} className="scaler" style={{ '--z': k, width: a.size[0] } as React.CSSProperties}>
            <AssetVariants.Provider value={variants}><BriefFiles.Provider value={briefFiles}><One asset={a} doc={doc} template={template} outlook={outlook} /></BriefFiles.Provider></AssetVariants.Provider>
          </div>
          {grid > 0 && <div className="st-grid" aria-hidden style={{ backgroundSize: `${cell}px ${cell}px` }} />}
        </div>}
        {/* Fine-tune: side by side; the one clicked into is the current asset. */}
        {fine && <div className="st-row-assets">{list.map((x, j) => {
          const kx = kOf(x), sx = statusOf(sheet, x);
          return <article key={x.id} className={`st-fine-asset${j === i ? ' is-current' : ''}`} onMouseDownCapture={() => setI(j)}>
            <header>
              <b>{x.label}</b>
              <span className={`st-state is-${sx}`}>{sx === 'done' ? 'Confirmed' : sx === 'changed' ? 'Changed' : ''}</span>
              <button className="st-link" onClick={() => { if (resetting === x.id) { resetAsset(x); setResetting(null); } else setResetting(x.id); }}
                onBlur={() => setResetting(null)}>{resetting === x.id ? 'Click again' : 'Reset'}</button>
            </header>
            <div className="col st-canvas" style={{ width: x.size[0] * kx }}>
              <div ref={j === i ? stage : undefined} className="scaler" style={{ '--z': kx, width: x.size[0] } as React.CSSProperties}>
                <Guard where={`fine-tune asset ${x.id}`} small><AssetVariants.Provider value={variants}><BriefFiles.Provider value={briefFiles}><One asset={x} doc={doc} template={template} outlook={outlook} /></BriefFiles.Provider></AssetVariants.Provider></Guard>
              </div>
              {grid > 0 && <div className="st-grid" aria-hidden style={{ backgroundSize: `${x.size[0] / grid * kx}px ${x.size[0] / grid * kx}px` }} />}
              <Marquee active={boxSelect} />
            </div>
          </article>;
        })}</div>}
      </section>
      <div className="st-split" onMouseDown={drag(1)} role="separator" aria-orientation="vertical" title="Drag to resize" />
      {/* The studio's panel styles (thumbnail grids, swatches), in place. */}
      <aside className="st-edit panel">
        {/* A paid size's panel: its content shared with the set, its placement its own (PlaceLens). */}
        <PlaceLens shared={PAID_SIZES.has(a.format) ? paidRoot(a.id) : undefined} own={a.id}>
        {designs.length > 1 && <><h3>Design</h3>
          <select value={design} onChange={e => setDesign(e.target.value)}>
            {designs.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select></>}
        {/* A story frame's copy version (Social.tsx): where its headline and line sit. */}
        {sheet.templateId === 'cdp_campaigns' && a.format === 'paid-social-story' && <><h3>Copy</h3>
          <select value={a.copyAt ?? 'v1'} onChange={e => { const copyAt = e.target.value as 'v1' | 'v2' | 'v3';
            setSheet(s => s && ({ ...s, updatedAt: new Date().toISOString(), assets: s.assets.map(x => x.id === a.id ? { ...x, copyAt } : x) })); }}>
            <option value="v1">Headline and line at the top</option>
            <option value="v2">Line only, at the top</option>
            <option value="v3">Above the link sticker</option>
          </select></>}
        {format === 'email-body' && hasSections(sheet.templateId) && design && <><h3>Sections</h3>
          <Sections templateId={sheet.templateId} asset={a} brief={doc.sends[sendIndex]?.sections} content={sheet.content} design={design} setParts={setParts}
            setSubjectOff={sheet.templateId === 'cdp_campaigns' && a.format === 'email-body' ? off => setSheet(s => s && ({ ...s, updatedAt: new Date().toISOString(),
              assets: s.assets.map(x => x.id === a.id ? { ...x, subjectOff: off ? true : undefined } : x) })) : undefined}
            media={sheet.media} reads={sheet.reads} assign={sheet.assign} fits={(key, style) => styleFits(sheet, a.id, key, style)}
            skus={sheet.layout?.campaign.products}
            guideButton={v => guideCtx ? styleLine(v, /^(email-|secondary-email)/.test(a.format) ? 'email-button' : 'button', guideCtx).text : v}
            show={(part, top) => {
              const el = stage.current?.querySelector(`[data-part="${part}"]`), at = pane.current;
              if (!at) return;
              at.scrollTo({ top: el ? at.scrollTop + el.getBoundingClientRect().top - at.getBoundingClientRect().top - 24 : top * k, behavior: 'smooth' });
            }} /></>}
        {fine && api.selectedGroup.length > 0 ? <GroupRow /> : <>
        {!picked && <><p className="st-quiet">Click a photo, logo or line of copy on the asset to change it.</p>
          {a.custom && <FrameSize asset={a} onSize={size => setSheet(s => s && ({ ...s, updatedAt: new Date().toISOString(),
            plan: { ...s.plan, customSizes: { ...s.plan?.customSizes, [a.id]: size } },
            assets: s.assets.map(x => x.id === a.id ? { ...x, size } : x) }))} />}
          <AddPanel asset={a} /></>}
        {picked && kind !== 'photo' && <h3>{kind === 'media' ? 'Logo or graphic' : kind === 'shape' ? 'Background' : kind === 'group' || kind === 'deleted' ? (/\/card$/.test(picked) ? 'Card' : 'Button') : 'Text'}</h3>}
        {kind === 'deleted' && <p className="st-quiet">Deleted with its words{PAID_SIZES.has(a.format) ? ' from all three paid sizes' : ''}. Restore puts it back.</p>}
        {kind === 'group' && <><p className="st-quiet">{/\/card$/.test(picked ?? '') ? 'Drag it on the asset to move it.' : 'Drag it on the asset to move it; click its words to retype them.'}</p>
          <h4>Size</h4><SizeRow id={picked!} /><h4>Position</h4><PositionRow id={picked!} /></>}
        {kind === 'photo' && <PicturePanel id={picked!} />}
        {kind === 'media' && <><MediaControls id={picked!} />
          {/* Fit all (the user's feedback, 2026-12-10: a logo enlarged by hand on each of six stories): this logo's size on
              every other asset of its own type -- the story frames among themselves, the paid social sizes among themselves,
              never across types (the user, 2026-12-10). Each keeps it under its own id. */}
          {(() => {
            const slot = /\/brand\/\d+$/.exec(picked!)?.[0];
            if (!slot || !SOCIAL_FORMATS.has(a.format)) return null;
            const typeOf = (f: string) => PAID_SIZES.has(f) ? 'paid' : f, mine = typeOf(a.format);
            const others = sheet.assets.filter(x => x.id !== a.id && typeOf(x.format) === mine);
            if (!others.length) return null;
            const scale = scaleOf(api.edits, `${a.id}${slot}`), what = mine === 'paid' ? 'paid social post' : 'story frame';
            return <><h4>Fit all</h4>
              <p className="st-quiet">This logo at {Math.round(scale * 100)}% on every {what} ({others.length} more).</p>
              <button onClick={() => others.forEach(x => api.resize(`${x.id}${slot}`, scale))}>Use this logo size on every {what}</button></>;
          })()}
          <LibraryPanel selected={picked} assets={[{ id: a.id, label: a.label, size: a.size }]} /></>}
        {kind === 'text' && (() => { const g = document.querySelector(`[data-id="${CSS.escape(picked!)}"]`)?.closest<HTMLElement>('.mv[data-id]')?.dataset.id;
          return g ? <p><button className="st-link" onClick={() => api.select(g)}>Select the whole button</button> to size or place it.</p> : null; })()}
        {(kind === 'text' || kind === 'shape') && <>
          <h4>Colour</h4><Swatches id={picked!} type={kind === 'text'} />
          {/* (The callout's panel sizes with its words and picture: its colour only.) */}
          {!panel && <><h4>Size</h4><SizeRow id={picked!} />
          {fine && <><h4>Position</h4><PositionRow id={picked!} /></>}</>}</>}
        {picked && <div className="st-picked">
          <button onClick={() => (PAID_SIZES.has(a.format) ? lens(api, paidRoot(a.id), a.id) : api).reset(picked)}>Reset</button>
          {cta && <button onClick={() => { api.setOff(cta, !ctaOff); api.select(cta); }}>{ctaOff ? 'Restore button' : 'Delete button'}</button>}
          {added && <button onClick={() => added[0] === 'graphic'
            ? api.removeGraphic(added[1], added[2]) : api.removeCustomText(added[1], added[2])}>Remove</button>}
          <button onClick={() => api.select(null)}>Done</button>
        </div>}
        </>}
        </PlaceLens>
      </aside>
    </div>
    <AiCheck sheet={sheet} asset={a} />
    <footer className="st-bar st-bottom">
      <span className={`st-state is-${status}`}>{status === 'done' ? 'Confirmed' : status === 'changed' ? 'Changed since confirming' : 'Not confirmed'}</span>
      {fine && <span className="st-quiet st-label">{a.label}</span>}
      {fine && <button className="st-link" disabled={doneOf(format) === countOf(format)} onClick={confirmAll}>Confirm all {nameOf(format).toLowerCase()}</button>}
      <button className="st-primary" onClick={confirm} disabled={status === 'done'}>
        {status === 'changed' ? 'Confirm again' : status === 'done' ? 'Confirmed' : 'Confirm'}</button>
    </footer>
  </div>;
}

type Fld = { id: string; text: string; role?: string; size?: number; title?: boolean; band?: number };
const FIT_WORDS = { ok: 'Fits', contract: 'Shrinks to fit', wrap: 'Too long' } as const;

/** The copy style guide's change to a line (copyGuidePass.ts), and the records it's kept under. An email's subject line
 *  and preview are drawn as one field ("Sender Name: …\nSL: …\nPreview: …"): theirs together. */
function styledFor(sheet: Sheet, assetId: string, f: Fld) {
  const own = sheet.styled?.[f.id];
  if (own) return { ...own, keys: [f.id] };
  if (!/^(Sender Name: [^\n]*\n)?SL: /.test(f.text)) return undefined;
  const keys = [`${assetId}#subject`, `${assetId}#preview`].filter(k => sheet.styled?.[k]);
  if (!keys.length) return undefined;
  let from = f.text;
  for (const k of keys) { const x = sheet.styled![k]; from = from.replace(x.text, x.from); }
  return { from, text: f.text, rules: [...new Set(keys.flatMap(k => sheet.styled![k].rules))], keys };
}

/** One line of copy: edits the same run as typing on the asset does, says
 *  whether it fits, and can go back to the template's own words. */
type Proof = { notes: string[]; fix?: string; rules: string[] };
function Field({ f, fit, proof, name, design, assetId, sheet, setSheet, on }: { f: Fld; fit?: FieldFit; proof?: Proof; name: string; design: string; assetId: string; sheet: Sheet;
  setSheet: (f: (s: Sheet | null) => Sheet | null) => void; on?: boolean }) {
  // Selected on the asset: highlighted, and brought into view in the panel.
  const at = useRef<HTMLLabelElement>(null);
  useEffect(() => { if (on) at.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [on]);
  const value = sheet.edits.text[f.id] ?? f.text;
  // Its versions, each a click away and back: the first pass's (what the fill wrote, else the template's own words),
  // the brief's own words and Claude's fit of them where Claude fitted it for this design, and whatever was typed.
  const first = sheet.fillText?.[f.id] ?? f.text;
  const x = sheet.aiFit?.[f.id], ai = x && (!x.design || x.design === design) ? x : undefined;
  // (Claude's version held to the copy style guide is still Claude's version: one set of buttons, the brief's original
  // and Claude's -- styled.)
  const st = styledFor(sheet, assetId, f), aiGuided = !!ai && !!st && st.from === ai.text, claudeText = aiGuided ? st!.text : ai?.text;
  const fitted = !!ai && (value === ai.text || value === claudeText), brief = !!ai && !ai.written && value === ai.from;
  const pick = (text: string, declined: boolean) => setSheet(s => s && ({ ...s, updatedAt: new Date().toISOString(),
    edits: { ...s.edits, text: { ...s.edits.text, [f.id]: text } }, ...(ai ? { aiFit: { ...s.aiFit, [f.id]: { ...ai, declined } } } : {}) }));
  const set = (text: string) => setSheet(s => s && ({ ...s, updatedAt: new Date().toISOString(), edits: { ...s.edits, text: { ...s.edits.text, [f.id]: text } } }));
  // Restore: the first pass's version -- Claude's where it fitted it, else what the fill wrote.
  const restore = ai && !ai.declined ? ai.text : first;
  // The copy style guide's version and the brief's original, a click apart; the original put back stays (never styled
  // again).
  const guided = !!st && !aiGuided && value === st.text, original = !!st && !aiGuided && value === st.from;
  const guide = (declined: boolean) => st && setSheet(s => s && ({ ...s, updatedAt: new Date().toISOString(),
    edits: { ...s.edits, text: { ...s.edits.text, [f.id]: declined ? st.from : st.text } },
    styled: { ...s.styled, ...Object.fromEntries(st.keys.map(k => [k, { ...s.styled![k], declined }])) } }));
  return <label ref={at} data-field={f.id} className={`st-field is-${value.trim() ? fit?.status ?? 'ok' : 'empty'}${on ? ' is-picked' : ''}`}>
    <span className="st-field-head">{name}
      {ai && !ai.written && !brief && <button type="button" className="st-link" title={ai.from} onClick={e => { e.preventDefault(); pick(ai.from, true); }}>Brief’s original</button>}
      {ai && !fitted && <button type="button" className="st-link" title={claudeText} onClick={e => { e.preventDefault(); pick(claudeText!, false); }}>Claude’s version</button>}
      {guided && !fitted && <button type="button" className="st-link" title={st!.from} onClick={e => { e.preventDefault(); guide(true); }}>Brief’s original</button>}
      {original && <button type="button" className="st-link" title={st!.text} onClick={e => { e.preventDefault(); guide(false); }}>Guide’s version</button>}
      {!ai && value !== restore && !original && <button type="button" className="st-link" onClick={e => { e.preventDefault(); set(restore); }}>Restore</button>}</span>
    {fitted && <span className="st-ai-fit">{ai!.written ? 'Written' : ai!.reworded ? 'Reworded' : 'Fitted'} by Claude</span>}
    {(guided || (aiGuided && value === st!.text)) && <span className="st-guide" title={`Was: ${st!.from}`}>Styled to the copy guide · {st!.rules.join(', ')}</span>}
    <textarea rows={Math.min(5, Math.max(1, value.split('\n').length, Math.ceil(value.length / 32)))} value={value}
      placeholder="Empty: this line shows nothing" onChange={e => set(e.target.value)} />
    {value.trim() ? fit && <small>{FIT_WORDS[fit.status]}{fit.ideal ? ` · ${fit.chars} of ${fit.ideal} characters` : ''}
      {(fit.status !== 'ok' || /^Product name/.test(fit.note)) && fit.note ? ` · ${fit.note}` : ''}</small>
      : <small>Empty</small>}
    {proof && <span className="st-proof">{proof.notes.map(n => <small key={n}>{n}</small>)}
      {proof.fix && <button type="button" className="st-link" title={proof.fix} onClick={e => { e.preventDefault();
        setSheet(s => s && ({ ...s, updatedAt: new Date().toISOString(), edits: { ...s.edits, text: { ...s.edits.text, [f.id]: proof.fix! } },
          styled: { ...s.styled, [f.id]: { from: value, text: proof.fix!, rules: proof.rules } } })); }}>Apply the guide</button>}</span>}
  </label>;
}

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(+d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** Step 1: start a campaign from its brief, or open one. */
function Start({ onOpen }: { onOpen: (s: Sheet) => void }) {
  const [cards, setCards] = useState<Card[] | null>(null);
  useEffect(() => { listSessions().then(setCards, () => setCards([])); }, []);
  const field = useRef<HTMLDivElement>(null);
  const [brief, setBrief] = useState(''), [name, setName] = useState('');
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  // The brief says what kind of sale it is; the templates that fit come first, the one fit chosen.
  const shown = SPECS.filter(t => t.exposed !== false);
  const read = brief.trim().length >= 40 ? readBrief(field.current?.innerHTML || brief, '', brief) : undefined;
  // A CDP brief (any of its Wrike forms) is CDP Campaigns' whatever its words say about sales.
  const cdp = brief.trim().length >= 40 && isCdpBrief(brief);
  const fits = cdp ? shown.filter(t => t.id === 'cdp_campaigns') : read?.typeConfident ? shown.filter(t => t.type === read.type) : [];
  const [chosen, setChosen] = useState<string | null>(null);
  const templateId = chosen && shown.some(t => t.id === chosen) ? chosen : (fits[0] ?? shown[0]).id;
  // A CDP Campaigns run whatever the brief's form is called (an MDF vendor form is CDP too): its copy read, its files
  // read, its brand's logo, the fill.
  const cdpRun = templateId === 'cdp_campaigns';

  // The brief from Wrike: its description into the field, its files listed to take.
  const [link, setLink] = useState(''), [wrike, setWrike] = useState<WrikeBrief | null>(null);
  const [fetching, setFetching] = useState(false);
  // The link the brief was fetched from: one pasted since, not fetched, is not what Create takes.
  const [fetched, setFetched] = useState('');
  const codeOf = (s: string) => /BC\d{2}_\d{4}/i.exec(s)?.[0].toUpperCase();
  const mismatch = !wrike ? '' : link.trim() && link.trim() !== fetched ? `The Wrike link changed since the brief was fetched: press Fetch, or Create takes ${wrike.title}.`
    : codeOf(name) && codeOf(wrike.title) && codeOf(name) !== codeOf(wrike.title) ? `The name is ${codeOf(name)}'s, but the brief fetched is ${wrike.title}.` : '';
  const [take, setTake] = useState<Set<string>>(new Set());
  const [local, setLocal] = useState<File[]>([]);
  const [useDocs, setUseDocs] = useState(true);
  // Products asked for by hand: SKUs, or product page links with the SKU in them.
  const [products, setProducts] = useState('');
  // The brief's products, listed as soon as there's a brief: each SKU it names, and any typed in the Products box, each
  // checked against the catalogue (nothing downloaded yet) -- found, or why not -- and any left out by hand.
  const listed = useMemo(() => {
    const all = new Map<string, { sku: string; label?: string; typed?: boolean }>();
    for (const x of skusIn(brief)) all.set(x.sku, x);
    for (const x of skusIn(products.toUpperCase().split(/[\s,;]+/).join('\n'))) if (!all.has(x.sku)) all.set(x.sku, { ...x, typed: true });
    return [...all.values()];
  }, [brief, products]);
  const [checked, setChecked] = useState<Record<string, { found: boolean; src?: string; why?: string }>>({});
  const [left, setLeft] = useState<Set<string>>(new Set());
  useEffect(() => {
    const want = listed.filter(x => !(x.sku in checked));
    if (!want.length) return;
    const t = setTimeout(() => {
      void fetch('/api/catalogue/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ skus: want }) })
        .then(r => r.json()).then((j: { items: { sku: string; found: boolean; src?: string; why?: string }[] }) =>
          setChecked(c => ({ ...c, ...Object.fromEntries(j.items.map(i => [i.sku, i])) }))).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [listed]); // eslint-disable-line react-hooks/exhaustive-deps
  const [step, setStep] = useState('');
  const [report, setReport] = useState<{ sheet: Sheet; lines: string[] } | null>(null);
  const fromWrike = async () => {
    setFetching(true); setProblem('');
    try {
      const got = await fetchWrikeBrief(link);
      if (field.current) { field.current.innerHTML = briefMarkup(got.html); setBrief(field.current.innerText); }
      // The campaign is the brief's: named for it (a name typed for another brief is how a run took the wrong one).
      setName(got.title);
      setWrike(got); setFetched(link.trim());
      // Everything but the agency-wide naming guide, which comes with every project.
      setTake(new Set(got.attachments.filter(a => !/naming\s+convention/i.test(a.name)).map(a => a.id)));
    } catch (e) {
      const said = e instanceof Error ? e.message : String(e);
      // No Wrike token yet, or one Wrike turned down: ask for it here rather than say "add it to the .env".
      if (/wrike token|turned the token down/i.test(said)) { setAskWrike(true); setProblem(''); }
      else setProblem(said);
    }
    setFetching(false);
  };
  // The Wrike token, asked for when a fetch needs it: checked, saved in the app's own settings, then the fetch again.
  const [askWrike, setAskWrike] = useState(false);
  const [wrikeToken, setWrikeToken] = useState('');
  const [wrikeSaid, setWrikeSaid] = useState('');
  const saveWrike = async () => {
    setWrikeSaid('Checking with Wrike…');
    const r = await fetch('/api/tokens', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'wrike', value: wrikeToken }) }).then(x => x.json()).catch(() => ({ saved: false, message: 'Couldn\u2019t reach the studio.' }));
    setWrikeSaid(r.message);
    if (r.saved) { setAskWrike(false); setWrikeToken(''); setWrikeSaid(''); void fromWrike(); }
  };

  // One create at a time: it now reads the brief and its files (a minute, with many), and a second press made a second campaign.
  const creating = useRef(false);
  const create = async () => {
    if (creating.current) return;
    creating.current = true;
    try { await createOnce(); } finally { creating.current = false; }
  };
  const createOnce = async () => {
    setBusy(true); setProblem('');
    const facts = cdpRun ? readCdpBrief(brief) : undefined;
    const brandTag = facts?.brand ?? '', campaignTag = (name.trim() || facts?.brand || 'campaign').slice(0, 60);
    const lines: string[] = [];
    let text = brief, added = 0;
    // The brief's own files, by id: the campaign feeds them into its slots (edit/feed.ts).
    const media: string[] = [];
    const documents: { name: string; text: string }[] = [];
    // The vendor's files first: the copy decks and style lists they hold are read with the brief.
    const files = [...(wrike?.attachments.filter(a => take.has(a.id)) ?? []).map(a => ({ name: a.name, size: a.size, go: () => takeWrikeFile(a, brandTag, campaignTag) })),
      ...local.map(f => ({ name: f.name, size: f.size, go: () => takeLocalFile(f, brandTag, campaignTag) }))];
    for (const [i, f] of files.entries()) {
      setStep(`Taking ${f.name} (${megabytes(f.size)}), ${i + 1} of ${files.length}…`);
      try {
        const got = await f.go();
        added += got.added.length;
        media.push(...got.added.map(m => m.id));
        documents.push(...got.documents);
        for (const x of got.skipped) lines.push(`Not taken: ${x.name}: ${x.why}`);
      } catch (e) { lines.push(`${f.name} could not be taken: ${e instanceof Error ? e.message : String(e)}`); }
    }
    if (files.length) lines.unshift(`${added} picture${added === 1 ? '' : 's'} added to the media library from ${files.length} file${files.length === 1 ? '' : 's'}.`);
    // Word documents (copy decks, the vendor's brief) go in ahead of the brief, so
    // the brief and its dated updates, read later, have the last word.
    const words = documents.filter(d => !/\.xlsx$/i.test(d.name));
    if (useDocs && words.length) {
      text = words.map(d => `From ${d.name}:\n${d.text}`).join('\n\n') + '\n\n' + brief;
      lines.push(`Read into the brief: ${words.map(d => d.name).join(', ')}.`);
    }
    if (cdpRun) {
      // The catalogue: every SKU the brief, its documents and its style lists name.
      // A link or a typed SKU in the Products box is read upper-cased: a page address writes its SKU in lower case.
      const typed = skusIn(products.toUpperCase().split(/[\s,;]+/).join('\n')).map(({ sku }) => ({ sku }));
      const skus = [...skusIn([brief, ...documents.map(d => d.text)].join('\n')), ...typed].filter(x => !left.has(x.sku));
      const linked = products.split(/\s+/).filter(w => /^https?:\/\//i.test(w) && !skusIn(w.toUpperCase()).length);
      if (linked.length) lines.push(`No SKU in ${linked.length === 1 ? 'this link' : 'these links'} (product pages can't be read; a link needs its SKU in it, e.g. ?skid=ROSZ8HR-ONECOL): ${linked.join(' ')}`);
      if (skus.length) {
        setStep(`Getting ${skus.length} product picture${skus.length === 1 ? '' : 's'} from the catalogue…`);
        try {
          const got = await fetchCatalogue(skus, brandTag, campaignTag);
          media.push(...got.added.map(m => m.id));
          const angles = got.added.filter(m => m.tags.includes('angle')).length;
          lines.push(`${got.added.length - angles} product picture${got.added.length - angles === 1 ? '' : 's'} from the catalogue, and ${angles} more angle${angles === 1 ? '' : 's'}.`);
          if (got.missing.length) lines.push(`Not in the catalogue: ${got.missing.map(m => `${m.sku} (${m.why})`).join('; ')}.`);
        } catch (e) { lines.push(`The catalogue could not be reached: ${e instanceof Error ? e.message : String(e)}`); }
      }
    }
    setStep('Reading the brief…');
    let ai: AiParse | undefined;
    // CDP's form is read by its labels, on this machine; the sale reading isn't asked.
    if (!cdpRun) {
      try { ai = (await readBriefWithAi(text)).parse; }
      catch { /* built from the brief's own wording; the plan screen says so */ }
    }
    try {
      const html = useDocs && words.length ? '' : field.current?.innerHTML ?? '';
      let sheet: Sheet = { ...buildSheet(text, templateId, name.trim(), html, ai), ...(media.length ? { media } : {}) };
      if (cdpRun) {
        // The brief's copy, by role: one call per brief (cached), kept only where its words are the brief's own.
        setStep('Reading the brief\u2019s copy…');
        let content: Content;
        try {
          const raw = (await readContent(text)).content;
          const checked = checkContent({ ...raw, products: (raw.products ?? []).filter(p => p?.name), motion: !!raw.motion }, text);
          content = checked.content;
          if (checked.dropped.length) lines.push(`Not used (not the brief\u2019s own words): ${checked.dropped.join(' | ')}`);
          // Assets the brief asks for that its labels didn't say the way the brief reader looks for: built too.
          const asked = deliverableFormats(content), have = new Set(sheet.assets.map(x => x.format));
          // (Only where the brief's WHERE allows it -- it ticks that placement, or "Other" described below: a copy-template
          // form inside a paid-social-only brief made Claude read a landing page and an email that weren't asked for.)
          const where = readCdpBrief(text).where;
          // (And an email Claude read is the secondary email the campaign already has, not a primary one besides it.)
          const extra = Object.entries(asked).filter(([f]) => !have.has(f) && (!where || where.other || where.formats.includes(f))
            && !(f === 'email-body' && have.has('secondary-email')));
          if (extra.length) {
            sheet = { ...buildSheet(text, templateId, name.trim(), html, ai, { formats: [...have, ...extra.map(([f]) => f)], quantities: Object.fromEntries(extra) }),
              ...(media.length ? { media } : {}) };
            lines.push(`Also asked for by the brief: ${extra.map(([f, n]) => `${f} \u00d7${n}`).join(', ')}.`);
          }
        } catch {
          content = contentFromReader(text, name.trim());
          lines.push('The copy was read from the brief\u2019s labels (Claude couldn\u2019t be reached).');
        }
        // What each picture is (cached per file): which go in photo slots, which in product slots, which nowhere.
        const library = await listUserMedia().catch(() => [] as UserMedia[]);
        // (Videos aren't looked at: the reader reads pictures.)
        const mine = library.filter(m => media.includes(m.id) && m.kind !== 'video');
        let reads: Record<string, FileRead> = {};
        if (mine.length) {
          setStep(`Looking at ${mine.length} picture${mine.length === 1 ? '' : 's'}…`);
          try { reads = Object.fromEntries((await understandFiles(mine.map(m => ({ id: m.id, file: m.file, name: m.name })),
            content.products.map(p => p.name))).reads.map(r => [r.id, r])); }
          catch { lines.push('The pictures were sorted by their file names (Claude couldn\u2019t look at them).'); }
          // What the reader saw, kept on the library item: a packshot named like a photo is tagged a product, so a swap
          // in the editor fits it whole (Picture's panel reads the tag).
          await Promise.all(mine.filter(m => reads[m.id]?.kind === 'product' && !m.tags.includes('product'))
            .map(m => retagUserMedia(m.id, [...m.tags, 'product']).catch(() => null)));
          const skip = Object.values(reads).filter(r => ['finished', 'reference', 'texture'].includes(r.kind)).length;
          if (skip) lines.push(`${skip} file${skip === 1 ? ' is' : 's are'} a finished creative, a reference or a texture: kept in the library, placed in no slot.`);
        }
        // No logo among the brief's files: the brand's own from the Figma logo library, white and dark.
        const hasLogo = mine.some(m => (reads[m.id]?.kind ?? (m.kind === 'brand' ? 'logo' : '')) === 'logo');
        if (!hasLogo && content.brand) {
          setStep(`Finding ${content.brand}\u2019s logo…`);
          try {
            const got = await logosForBrand(content.brand, [brandTag, campaignTag].filter(Boolean));
            // Not in the Figma library either: its name as a wordmark, said, rather than another brand's logo.
            if (!got.added.length) {
              got.added = await wordmarkLogos(content.brand, [brandTag, campaignTag].filter(Boolean));
              got.said += ` ${content.brand}'s name is set as a wordmark in the logo slots until the real logo is added.`;
            }
            for (const m of got.added) { media.push(m.id); library.push(m); reads[m.id] = { id: m.id, kind: 'logo', tone: m.tags.includes('reversed') ? 'white' : 'black' }; }
            sheet = { ...sheet, media: [...media] };
            if (got.said) lines.push(got.said);
          } catch (e) { lines.push(`The Figma logo library couldn\u2019t be searched: ${e instanceof Error ? e.message : String(e)}`); }
        }
        // The campaign understood (layer 1, server/campaign.ts) and composed (compose.ts): two calls, each kept -- every
        // email's story and every other asset's content, checked against the rules and asked once more with what broke.
        // Laid out on the rules' fill below; without them, the rules' fill stands, and says so.
        let composed: { campaign: Campaign; composition: Composition; fileIds: string[] } | undefined;
        try {
          setStep('Reading the campaign: its brief, its files, its products…');
          const files = library.filter(m => media.includes(m.id) && !m.tags.includes('preview')).map(m => ({ id: m.id, file: m.file, name: m.name }));
          const r1 = await fetch('/ai/campaign', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ brief: text, files }) });
          const campaign = r1.ok ? (await r1.json() as { campaign?: Campaign }).campaign : undefined;
          if (campaign) {
            setStep('Composing the emails and every asset…');
            const { styles, assets } = composeRequest(sheet), formats = Object.fromEntries(sheet.assets.map(x => [x.id, x.format]));
            const ask = async (fix?: { previous: Composition; problems: string[] }) => {
              const r = await fetch('/ai/compose', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ campaign, styles, rules: RULES, assets, fix }) });
              return r.ok ? (await r.json() as { composition?: Composition }).composition : undefined;
            };
            let composition = await ask();
            const problems = composition ? checkComposition(composition, campaign, formats) : [];
            if (composition && problems.length) composition = await ask({ previous: composition, problems }) ?? composition;
            if (composition) {
              composed = { campaign, composition, fileIds: files.map(f => f.id) };
              if (composition.why) lines.push(`Composed: ${composition.why}`);
              lines.push(...checkComposition(composition, campaign, formats).map(x => `Still to check: ${x}`));
            }
          }
          if (!composed) lines.push('Claude couldn\u2019t compose the campaign: the rules\u2019 first pass stands.');
        } catch (e) { lines.push(`Claude couldn\u2019t compose the campaign (${e instanceof Error ? e.message : String(e)}): the rules\u2019 first pass stands.`); }
        // Which picture goes where without a composition: Claude's picture plan, else the rules.
        const planFiles = library.filter(m => media.includes(m.id)).map(m => ({ m, k: reads[m.id]?.kind ?? (m.kind === 'photo' ? 'lifestyle' : m.kind) }))
          .filter(x => x.k === 'lifestyle' || x.k === 'product')
          .map(({ m, k }) => ({ id: m.id, kind: k, product: reads[m.id]?.product, orientation: reads[m.id]?.orientation, about: reads[m.id]?.about }));
        let aiPlan: Sheet['aiPlan'];
        if (!composed && planFiles.length) try {
          setStep('Planning which picture goes where…');
          const r = await fetch('/ai/plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
            products: content.products.map(p => p.name), featured: readCdpBrief(text).featured.length,
            stories: sheet.assets.filter(a => a.format === 'paid-social-story').length,
            formats: [...new Set(sheet.assets.map(a => a.format))], files: planFiles }) });
          if (r.ok) aiPlan = (await r.json()).plan;
        } catch { /* the rules place them */ }
        if (!composed && !aiPlan) lines.push('Pictures placed by the rules (Claude couldn\u2019t plan them).');
        const filled = cdpFill({ ...sheet, content, aiPlan }, content, reads, library);
        sheet = filled.sheet;
        lines.push(...filled.notes);
        // The composition laid out on it: every email in its styles, every other asset in its design, one photo plan.
        if (composed) sheet = applyCampaign({ ...sheet, layout: { campaign: composed.campaign, composition: composed.composition, overrides: {}, fileIds: composed.fileIds } }, library);
        // The socials, each saying something different: a story frame the brief doesn't script, or the paid post with no
        // copy of its own, that would show a line another social already shows -- Claude writes theirs from the brief
        // (one call), marked. (The paid post the brief and the composition give nothing: written, as before.)
        const paidComposed = !!composed && sheet.assets.some(x => PAID_SIZES.has(x.format) && !!composed!.composition.assets?.[x.id]);
        const needs = socialNeeds(sheet, content, paidComposed);
        if (needs.want.length) {
          setStep('Writing the socials\u2019 copy…');
          try {
            const r = await fetch('/ai/social-copy', { method: 'POST', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ brief: text, want: needs.want, given: { brand: content.brand, headline: content.headline, used: needs.used } }) });
            const got = r.ok ? (await r.json() as { copy?: Record<string, { headline: string; line: string }> }).copy : undefined;
            if (got) { sheet = writtenSocialCopy(sheet, got);
              lines.push(`The socials\u2019 copy: ${Object.keys(got).length} written by Claude so no two say the same (marked in the Copy panel).`); }
            else lines.push('Some socials repeat another\u2019s copy (Claude couldn\u2019t write theirs).');
          } catch { lines.push('Some socials repeat another\u2019s copy (Claude couldn\u2019t write theirs).'); }
        }
      }
      // Every line the first pass wrote held to Backcountry's copy style guide, the brief's original a click away.
      sheet = applyGuide(sheet);
      await saveSession(sheet);
      if (cdpRun) {
        const asked = readCdpBrief(text).deliverables;
        lines.unshift(asked.length ? `The brief asks for: ${asked.map(d => `${d.format} ×${d.count}${d.note ? ` (${d.note})` : ''}`).join(', ')}.`
          : 'No deliverables found in Channel Deliverables, Contractual Obligations or WHERE: the plan uses the template\u2019s defaults.');
      }
      if (lines.length) { setReport({ sheet, lines }); setBusy(false); setStep(''); }
      else onOpen(sheet);
    } catch (e) { setProblem(e instanceof Error ? e.message : String(e)); setBusy(false); setStep(''); }
  };
  const open = async (id: string) => {
    try { onOpen(await loadSession(id)); } catch (e) { setProblem(e instanceof Error ? e.message : String(e)); }
  };
  // A campaign saved elsewhere (a file from the Sessions folder, a teammate's):
  // read, brought up to date, saved here, opened.
  const pick = useRef<HTMLInputElement>(null);
  // Starts in Documents (where SAC_Studio keeps its Sessions folder) and
  // remembers the folder last picked from; a browser without that picker
  // gets the plain file dialog.
  const choose = async () => {
    const picker = (window as unknown as { showOpenFilePicker?: (o: object) => Promise<{ getFile(): Promise<File> }[]> }).showOpenFilePicker;
    if (!picker) return pick.current?.click();
    try {
      const [handle] = await picker({ id: 'sac-campaigns', startIn: 'documents', multiple: false,
        types: [{ description: 'Campaign', accept: { 'application/json': ['.json'] } }] });
      await importFile(await handle.getFile());
    } catch (e) { if ((e as Error).name !== 'AbortError') setOpenProblem((e as Error).message); }
  };
  const [all, setAll] = useState(false), [find, setFind] = useState('');
  const importFile = async (file?: File) => {
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      const sheet = migrateSheet(raw.sheet ?? raw);
      if (!sheet.id || !Array.isArray(sheet.assets)) throw new Error('That file isn\u2019t a campaign.');
      await saveSession(sheet);
      onOpen(sheet);
    } catch (e) { setOpenProblem(e instanceof SyntaxError ? 'That file isn\u2019t a campaign.' : e instanceof Error ? e.message : String(e)); }
  };
  const [openProblem, setOpenProblem] = useState('');

  return <main className="st st-start">
    <header className="st-hero">
      <h1 className="st-brand">CDP Studio<span aria-hidden>.</span></h1>
    </header>
    <div className="st-start-grid">
      <section className="st-card">
        <h2>New campaign</h2>
        <label className="st-in"><span>Name</span>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="From the brief if left empty" /></label>
        <div className="st-in"><span>From Wrike</span>
          <div className="st-row">
            <input value={link} onChange={e => setLink(e.target.value)} placeholder="The project’s Wrike link" />
            <button className="st-ghost" disabled={!link.trim() || fetching} onClick={fromWrike}>{fetching ? 'Fetching…' : 'Fetch'}</button>
          </div>
          {askWrike && <div className="st-ask-token">
            <p className="st-quiet">CDP Studio needs your Wrike token to read briefs. In Wrike: Apps &amp; Integrations → API →
              create a permanent access token (read access is enough). It's saved only on this computer.</p>
            <div className="st-row">
              <input type="password" value={wrikeToken} onChange={e => setWrikeToken(e.target.value)} placeholder="Paste your Wrike token" autoComplete="off" spellCheck={false} />
              <button className="st-ghost" disabled={wrikeToken.trim().length < 20} onClick={saveWrike}>Save and fetch</button>
            </div>
            {wrikeSaid && <p className="st-quiet">{wrikeSaid}</p>}
          </div>}{wrike && <p className="st-quiet">Fetched: {wrike.title} · {wrike.attachments.length} file{wrike.attachments.length === 1 ? '' : 's'}</p>}</div>
        <label className="st-in"><span>Brief</span>
          <div ref={field} className="st-paste" contentEditable suppressContentEditableWarning
            data-empty="Paste the brief here, or fetch it from Wrike" onInput={e => setBrief(e.currentTarget.innerText)} /></label>
        {(wrike?.attachments.length || local.length || cdpRun) ? <div className="st-in"><span>Brand files</span>
          <div className="st-files"
            onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
            onDrop={e => { e.preventDefault(); setLocal(l => [...l, ...[...e.dataTransfer.files]]); }}>
            {wrike?.attachments.map(a => <label key={a.id} className="st-file">
              <input type="checkbox" checked={take.has(a.id)} onChange={() => setTake(t => { const n = new Set(t); n.has(a.id) ? n.delete(a.id) : n.add(a.id); return n; })} />
              <span>{a.name}</span><span className="st-quiet">{megabytes(a.size)}{a.task ? ' · on a task' : ''}</span></label>)}
            {local.map((f, i) => <label key={`${f.name}-${i}`} className="st-file">
              <input type="checkbox" checked onChange={() => setLocal(l => l.filter((_, j) => j !== i))} />
              <span>{f.name}</span><span className="st-quiet">{megabytes(f.size)} · from this computer</span></label>)}
            <p className="st-quiet">Zips are opened and their pictures added to the media library; Word documents and spreadsheets are read for copy and SKUs. Drop more files here.</p>
          </div>
          {cdpRun && <label className="st-in"><span>Products</span>
            <textarea className="st-products" rows={3} value={products} onChange={e => setProducts(e.target.value)}
              placeholder="SKUs or product page links, any separator: PATZAY9-BLA-M, ROSZ8HR-ONECOL, https://www.backcountry.com/…?skid=POCZ1RB-…" />
            <span className="st-quiet">Each one's catalogue pictures (the main shot and every angle) go in the media library, with the brief's own SKUs.</span>
            {listed.length > 0 && <>
              <span className="st-quiet"><b>{listed.filter(x => !left.has(x.sku)).length} product{listed.length === 1 ? '' : 's'}</b> from the brief and the box
                ({listed.filter(x => checked[x.sku]?.found && !left.has(x.sku)).length} in the catalogue). SKUs in the Word documents are added at Create.</span>
              <ul className="st-skus">
                {listed.map(x => { const c = checked[x.sku], off = left.has(x.sku);
                  return <li key={x.sku} className={off ? 'is-off' : ''}>
                    {c?.src ? <img src={c.src} alt="" loading="lazy" /> : <span className="st-sku-none" />}
                    <span><b>{x.sku}</b>{x.label ? ` · ${x.label}` : ''}<br />
                      <span className="st-quiet">{!c ? 'Checking the catalogue…' : c.found ? 'In the catalogue' : c.why} · {x.typed ? 'typed' : 'from the brief'}</span></span>
                    <button type="button" className="st-link" onClick={e => { e.preventDefault(); setLeft(s => { const n = new Set(s); if (n.has(x.sku)) n.delete(x.sku); else n.add(x.sku); return n; }); }}>
                      {off ? 'Use' : 'Leave out'}</button>
                  </li>; })}
              </ul></>}</label>}
          <label className="st-check"><input type="checkbox" checked={useDocs} onChange={e => setUseDocs(e.target.checked)} /> Read the Word documents into the brief (the brief itself still has the last word)</label>
        </div> : null}
        <label className="st-in"><span>Template</span>
          <select value={templateId} onChange={e => setChosen(e.target.value)}>
            {[...fits, ...shown.filter(t => !fits.includes(t))].map(t => <option key={t.id} value={t.id}>{templateLabel(t.id, t.name)}</option>)}
          </select></label>
        {problem && <p className="st-note">{problem}</p>}
        {mismatch && <p className="st-note">{mismatch}</p>}
        <button className="st-primary" disabled={brief.trim().length < 40 || busy} onClick={create}>
          {busy ? step || 'Reading the brief…' : 'Create campaign'}</button>
        {report && <div className="st-report">
          <h3>{report.sheet.name}</h3>
          <ul>{report.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          <button className="st-primary" onClick={() => onOpen(report.sheet)}>Open the campaign</button>
        </div>}
      </section>
      <section className="st-card">
        <h2>{all ? 'All campaigns' : 'Recent'}</h2>
        {!cards ? <p className="st-quiet">Loading…</p> : !cards.length ? <p className="st-quiet">No campaigns yet.</p>
          : <>
            {all && <input className="st-find" value={find} onChange={e => setFind(e.target.value)} placeholder="Find a campaign" autoFocus />}
            <ul className={`st-list${all ? ' is-all' : ''}`}>{cards
              .filter(c => !all || !find.trim() || c.name.toLowerCase().includes(find.trim().toLowerCase()))
              .slice(0, all ? undefined : 5).map(c => <li key={c.id}><button onClick={() => open(c.id)}>
              <b>{c.name}</b><span className="st-quiet">{templateLabel(c.templateId, specById(c.templateId)?.name)} · {when(c.updatedAt)}</span>
            </button></li>)}</ul></>}
        <div className="st-row">
          {cards && cards.length > 5 && <button className="st-ghost" onClick={() => { setAll(!all); setFind(''); }}>
            {all ? 'Show recent' : `All campaigns (${cards.length})`}</button>}
          <button className="st-ghost" onClick={choose}>Import a file…</button>
        </div>
        <input ref={pick} type="file" accept=".json,application/json" hidden onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ''; }} />
        {openProblem && <p className="st-note">{openProblem}</p>}
      </section>
    </div>
  </main>;
}
