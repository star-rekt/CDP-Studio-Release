/** The colour check, in the background (the user, 2026-12-10: "automatic switching should happen at first pass, dont
 *  need a new button or thing for user to do"). Each asset is measured by the server (server/contrast.ts) as it was
 *  saved; a line of campaign copy that can't be read where the template's own text colours, black or white could gets
 *  the colour that reads -- an ordinary colour edit, so the swatches (or × for the template's own) undo it.
 *
 *  - When: whenever what an asset looks like could have changed -- after Create, a design switch, a section restyled or
 *    added, a picture swapped or cropped -- and once for a campaign made before the check existed. Each asset's picture
 *    of itself (`sigOf`, without any colour edit) is kept in the campaign (`contrastSeen`); the check runs for the assets
 *    whose picture differs, a few seconds after the changes stop, and never over its own colour edits.
 *  - Only campaign copy: Backcountry's own nav, footer and notes (an email's, the store page's) are never touched.
 *  - Never over a colour picked by hand: the colours the check wrote are kept (`contrastAuto`); a line whose colour is
 *    no longer that one (changed, or undone with ×) is the designer's now, and left alone for good.
 *  - Words shared by several assets (the paid sizes' one set, a Card Hero's desktop and mobile) switch only when every
 *    one of them says so, to the same colour: a re-run measures all that draw them (`contrastDrawers`). */
import { useEffect, useMemo, useRef } from 'react';
import type { Sheet, SheetAsset } from '../sheet/types';
import { DESIGNS } from '../render/templates/cdp-campaigns/designs';
import { cdpOwnParts, cdpSections } from '../render/templates/cdp-campaigns/sections';
import { cplpPage } from '../render/templates/cdp-campaigns/cplpPage';
import { saveSession } from '../session/store';

export type Verdict = { switch: boolean; to: string; stuck?: boolean; held?: number; scrim?: { color: string; alpha: number }; unscrim?: boolean;
  options?: Record<string, number | null>; pad?: number };
const CHROME = new Set(['nav', 'footer', 'notes']);

/** The asset's lines that are Backcountry's, not the campaign's: what the check leaves alone. */
export function chromeIds(a: SheetAsset): string[] {
  const out: string[] = [];
  const of = (prefix: string, design: string, only?: number) => cdpSections(design).forEach((s, i) => {
    if ((only === undefined || only === i) && CHROME.has(s.kind)) for (const t of s.texts ?? []) out.push(`${prefix}/${t.field}`);
  });
  if (a.format === 'email-body') {
    // (Its notes -- subject line, preview -- are the base design's, outside its parts.)
    if (a.variant !== 'base') of(a.id, a.variant);
    for (const p of a.parts ?? cdpOwnParts(a.variant)) of(p.key ? `${a.id}~${p.key}` : a.id, p.design, p.section);
  } else if (/^(plp-card|lp)-/.test(a.format)) {
    // (The design as the fill and the page pick it: the variant, else design 2 for an LP desktop, else the first.)
    const list = DESIGNS.filter(d => d.format === a.format), base = a.variant.replace(/~flip$/, '');
    const d = list.find(x => x.id === base) ?? (a.format === 'lp-desktop' ? list.find(x => x.id === 'design-2') : undefined) ?? list[0];
    if (d) of(a.id, `asset:${a.format}:${d.id}`);
  }
  for (const t of cplpPage(a.format)?.texts ?? []) if (CHROME.has(t.kind)) out.push(`${a.id}/${t.field}`);
  return out;
}

const own = (assetId: string, id: string) => id.startsWith(`${assetId}/`) || id.startsWith(`${assetId}~`);

const hash = (t: string) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
/** What an asset looks like, but for its colours, and its words and their places (typing and dragging go on without end,
 *  and the pictures behind them stay): the asset itself (design, sections), the picture edits that are its own or nobody's
 *  (the store page's `cplp/...`), the campaign's layout (a restyle, a section added). */
export function sigsOf(s: Sheet): Record<string, string> {
  const ids = s.assets.map(a => a.id), mine = (k: string) => ids.some(i => k === i || own(i, k));
  const { pic, gif, graphics, customBackground, off } = s.edits, groups = { pic, gif, graphics, customBackground, off };
  const shared = hash(JSON.stringify([s.layout, ...Object.entries(groups).map(([n, g]) => [n, Object.entries(g ?? {}).filter(([k]) => !mine(k))])]));
  const out: Record<string, string> = {};
  for (const a of s.assets) out[a.id] = hash(JSON.stringify([a, shared, Object.entries(groups).map(([n, g]) => [n, Object.entries(g ?? {}).filter(([k]) => own(a.id, k) || k === a.id)])]));
  return out;
}

/** Verdicts into the campaign: each asset's own lines now; the shared lines (drawn by several assets) once every asset that
 *  draws them has been measured, on all their votes. Lines with a colour picked by hand are left alone; what's written is noted. */
export function applyVerdicts(s: Sheet, votes: Record<string, Record<string, Verdict>>, seen: Record<string, string>, chrome: string[] = []): Sheet {
  const paint = { ...s.edits.paint }, auto = { ...(s.contrastAuto ?? {}) }, drawers = { ...(s.contrastDrawers ?? {}) };
  const keep = { ...(s.contrastShared ?? {}) }, known = { ...drawers };
  // (Free: nothing there and nothing written before. Ours: still what was written. Else the designer's, for good.)
  const ours = (key: string, cur: string | undefined) => {
    const rec = auto[key];
    if (rec === undefined) return cur ? 'hand' : 'free';
    if (rec !== '' && cur === rec) return 'ours';
    auto[key] = ''; return 'hand';
  };
  const put = (id: string, v: Verdict) => {
    const fg = ours(id, paint[id]?.fg), bg = ours(`${id}|bg`, paint[id]?.bg);
    if (v.scrim) {
      // (A panel only behind words whose colour is the check's to set, over a fill that's its own or none.)
      if (fg === 'hand' || bg === 'hand') return;
      const c = v.scrim.color === '#FFFFFF' ? '255,255,255' : '0,0,0', css = `rgba(${c},${v.scrim.alpha})`;
      paint[id] = { ...paint[id], fg: v.to, bg: css, pad: v.pad ?? 8 }; auto[id] = v.to; auto[`${id}|bg`] = css; return;
    }
    // (The words' own colour reads now: a panel the check made earlier comes off.)
    if (bg === 'ours' && (v.switch || v.unscrim)) { const { bg: _b, pad: _p, ...rest } = paint[id]; paint[id] = rest; delete auto[`${id}|bg`]; }
    if (v.switch && v.to && fg !== 'hand' && paint[id]?.fg !== v.to) { paint[id] = { ...paint[id], fg: v.to }; auto[id] = v.to; }
  };
  // (Backcountry's own lines the check once wrote to, before it knew their words by `field/0`: put back as the template draws them.)
  const isChrome = (id: string) => chrome.some(k => id === k || id.startsWith(`${k}/`));
  for (const k of Object.keys(auto)) {
    const id = k.endsWith('|bg') ? k.slice(0, -3) : k;
    if (!isChrome(id) || auto[k] === '' || !paint[id]) continue;
    const p = { ...paint[id] };
    if (k === id ? p.fg === auto[k] : p.bg === auto[k]) { if (k === id) delete p.fg; else { delete p.bg; delete p.pad; } }
    if (Object.keys(p).length) paint[id] = p; else delete paint[id];
    delete auto[k];
  }
  const sharedIds = new Set<string>();
  for (const [assetId, lines] of Object.entries(votes)) for (const [id, v] of Object.entries(lines)) {
    if (own(assetId, id)) { if (v.switch || v.unscrim) put(id, v); continue; }
    sharedIds.add(id);
    drawers[id] = [...new Set([...(drawers[id] ?? []), assetId])];
    keep[id] = { ...(keep[id] ?? {}), [assetId]: v };
  }
  const seenNow = { ...(s.contrastSeen ?? {}), ...seen }, sigs = sigsOf({ ...s, edits: { ...s.edits, paint } });
  const fresh = (a: string) => seenNow[a] === sigs[a] || !(a in sigs);
  const allFresh = Object.keys(sigs).every(fresh);
  // Words shared by several assets: one colour and one panel for all, settled on what every one of them needs. (Every
  // line with kept votes, not only this batch's: one whose drawers were all measured in earlier batches settles now.)
  for (const id of new Set([...sharedIds, ...Object.keys(keep)])) {
    if (!(known[id] ? known[id].every(d => fresh(d) && keep[id]?.[d]) : allFresh)) continue;
    const vs = Object.values(keep[id]);
    if (!vs.some(v => v.switch)) continue;
    const plain = vs.every(v => v.switch && !v.scrim && v.to === vs[0].to);
    if (plain) { put(id, vs[0]); continue; }
    if (!vs.every(v => v.options)) continue;
    // (Light words on black, dark on white: the least panel every asset's picture asks of that pair.)
    const need = (c: string) => vs.some(v => v.options![c] == null) ? null : Math.max(...vs.map(v => v.options![c]!));
    const bk = need('#000000'), wh = need('#FFFFFF');
    if (bk === null && wh === null) continue;
    const useBlack = bk !== null && (wh === null || bk <= wh), alpha = (useBlack ? bk : wh)!;
    put(id, { switch: true, to: useBlack ? '#FFFFFF' : '#121212', pad: Math.max(...vs.map(v => v.pad ?? 8)),
      ...(alpha > 0 ? { scrim: { color: useBlack ? '#000000' : '#FFFFFF', alpha } } : {}) });
  }
  const { contrastPending: _p, contrastVotes: _v, ...rest } = s;
  return { ...rest, edits: { ...s.edits, paint }, contrastAuto: auto, contrastDrawers: drawers, contrastShared: keep, contrastSeen: seenNow };
}

/** Runs the check for the assets that changed (or never had it), while the campaign is open. Each asset is its own job
 *  (with the assets that share words with it, where their say isn't kept yet or is out of date): the one being worked on, `focus` (its format), first and
 *  at once; the rest a few at a time. A job starts a beat after its asset stopped changing and lands the moment it is
 *  measured -- nothing waits for the rest of the campaign. */
export function useContrastPass(sheet: Sheet | null, setSheet: (f: (s: Sheet | null) => Sheet | null) => void, focus?: string | null) {
  const latest = useRef(sheet), focusRef = useRef(focus), box = useRef({ id: '', flying: new Set<string>(), tries: new Map<string, number>(),
    changed: new Map<string, { sig: string; at: number }>(), timer: 0 as unknown as ReturnType<typeof setTimeout>, saved: null as Sheet | null });
  latest.current = sheet; focusRef.current = focus;
  const on = !!sheet && !sheet.base && sheet.templateId === 'cdp_campaigns';
  const sigs = useMemo(() => on && sheet ? sigsOf(sheet) : {}, [sheet?.id, sheet?.assets, sheet?.edits.pic, sheet?.edits.gif, sheet?.edits.graphics,
    sheet?.edits.customBackground, sheet?.edits.off, sheet?.layout]); // eslint-disable-line react-hooks/exhaustive-deps
  const STILL = 500, SIDE = 4;

  const pump = () => {
    const b = box.current, s = latest.current;
    clearTimeout(b.timer);
    if (!s || s.base || s.templateId !== 'cdp_campaigns') return;
    if (b.id !== s.id) { b.id = s.id; b.flying.clear(); b.tries.clear(); b.changed.clear(); b.saved = null; }
    const now = Date.now(), cur = sigsOf(s);
    let wait = 0;
    const todo = s.assets.filter(a => (s.contrastSeen ?? {})[a.id] !== cur[a.id] && !b.flying.has(a.id) && (b.tries.get(`${a.id}|${cur[a.id]}`) ?? 0) < 3);
    const fmt = focusRef.current;
    const isFocus = (a: SheetAsset) => !!fmt && (a.format === fmt || (fmt === 'email-body' && a.format === 'email-hero'));
    todo.sort((x, y) => +isFocus(y) - +isFocus(x));
    for (const a of todo) {
      // (Already gone with an earlier one's job.)
      if (b.flying.has(a.id)) continue;
      // (A beat after it stopped changing.)
      const c = b.changed.get(a.id);
      if (!c || c.sig !== cur[a.id]) { b.changed.set(a.id, { sig: cur[a.id], at: now }); wait = Math.max(wait, STILL); continue; }
      if (now - c.at < STILL) { wait = Math.max(wait, STILL - (now - c.at) + 30); continue; }
      const side = b.flying.size;
      if (side >= SIDE && !isFocus(a)) continue;
      // (The assets that share words with it go with it.)
      const unit = new Set([a.id]);
      // (Those whose say on the shared words isn't kept yet, or is out of date -- their own look changed too: measured
      // together, on the same saved campaign, the shared words settle the moment this one's verdict lands. The others'
      // votes are in the campaign.)
      const due = (d: string) => (s.contrastSeen ?? {})[d] !== cur[d] && (b.tries.get(`${d}|${cur[d]}`) ?? 0) < 3;
      for (const [lid, ds] of Object.entries(s.contrastDrawers ?? {})) if (ds.includes(a.id) && !own(a.id, lid)) for (const d of ds) if (!b.flying.has(d) && (!s.contrastShared?.[lid]?.[d] || due(d))) unit.add(d);
      void job(s, [...unit], cur);
    }
    if (wait) b.timer = setTimeout(pump, wait);
  };

  const job = async (s0: Sheet, ids: string[], at: Record<string, string>) => {
    const b = box.current, id = s0.id;
    for (const x of ids) b.flying.add(x);
    const votes: Record<string, Record<string, Verdict>> = {}, seen: Record<string, string> = {};
    try {
      // (What the server draws is the campaign as saved: so saved first, once for whatever is the latest.)
      const now = latest.current!;
      if (b.saved !== now) { await saveSession(now); b.saved = now; }
      const start = latest.current!, made = start.contrastAuto ?? {};
      const madeBg = Object.keys(made).filter(k => k.endsWith('|bg') && start.edits.paint[k.slice(0, -3)]?.bg === made[k]).map(k => k.slice(0, -3));
      await Promise.all(ids.map(async assetId => {
        const a = start.assets.find(x => x.id === assetId); if (!a) return;
        const key = `${assetId}|${at[assetId]}`;
        try {
          const r = await fetch('/api/contrast', { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ session: id, asset: a.id, origin: location.origin, skip: chromeIds(a), madeBg }) });
          if (!r.ok) throw new Error(String(r.status));
          const lines: Record<string, Verdict> = (await r.json()).lines ?? {};
          votes[assetId] = lines; seen[assetId] = at[assetId];
          for (const [lid, v] of Object.entries(lines)) if (v.stuck) console.info(`contrast: ${assetId} ${lid} can't be read even with a panel (holds ${v.held})`);
        } catch (e) { b.tries.set(key, (b.tries.get(key) ?? 0) + 1); console.info(`contrast: ${assetId} not measured (${(e as Error).message}); try ${b.tries.get(key)}`); }
      }));
    } catch (e) { for (const x of ids) { const k = `${x}|${at[x]}`; b.tries.set(k, (b.tries.get(k) ?? 0) + 1); } console.info(`contrast: not saved (${(e as Error).message})`); }
    for (const x of ids) b.flying.delete(x);
    if (Object.keys(votes).length && latest.current?.id === id) setSheet(s => s && s.id === id ? applyVerdicts(s, votes, seen, s.assets.flatMap(chromeIds)) : s);
    // (Whatever is still to do, or failed and is to be tried again in a moment.)
    clearTimeout(b.timer); b.timer = setTimeout(pump, 400);
  };

  useEffect(() => { if (on) pump(); return () => clearTimeout(box.current.timer); }, [sheet?.id, sigs, focus]); // eslint-disable-line react-hooks/exhaustive-deps
}
