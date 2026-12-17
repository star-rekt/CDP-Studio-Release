/** The first pass's colour check, in the background after Create (the user, 2026-12-10: "automatic switching should
 *  happen at first pass, dont need a new button or thing for user to do"). Each asset of a new campaign is measured by
 *  the server (server/contrast.ts) as it was saved; a line of campaign copy that can't be read where black or white
 *  could gets that colour -- an ordinary colour edit, so the swatches (or × for the template's own) undo it.
 *
 *  - Only campaign copy: Backcountry's own nav, footer and notes (an email's, the store page's) are never touched.
 *  - Never over a colour already picked by hand.
 *  - Words shared by several assets (the paid sizes' one set, a Card Hero's desktop and mobile) switch only when every
 *    one of them says so, to the same colour: their votes wait in the campaign until the last is measured.
 *  - Once: the list empties as it goes (a campaign closed halfway picks up where it left off), and nothing runs after. */
import { useEffect, useRef } from 'react';
import type { Sheet, SheetAsset } from '../sheet/types';
import { DESIGNS } from '../render/templates/cdp-campaigns/designs';
import { cdpOwnParts, cdpSections } from '../render/templates/cdp-campaigns/sections';
import { cplpPage } from '../render/templates/cdp-campaigns/cplpPage';

type Verdict = { switch: boolean; to: string };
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

/** One asset's verdicts into the campaign: its own lines' switches now, shared lines' votes kept -- and, with the last
 *  asset measured, the shared lines every vote agreed on. */
export function applyVerdicts(s: Sheet, assetId: string, lines: Record<string, Verdict>): Sheet {
  const paint = { ...s.edits.paint }, votes = { ...(s.contrastVotes ?? {}) };
  const put = (id: string, to: string) => { if (!paint[id]?.fg) paint[id] = { ...paint[id], fg: to }; };
  for (const [id, v] of Object.entries(lines)) {
    if (own(assetId, id)) { if (v.switch) put(id, v.to); continue; }
    const was = votes[id], now = v.switch ? v.to : '';
    votes[id] = was === undefined ? now : was === now ? was : '';
  }
  const pending = (s.contrastPending ?? []).filter(x => x !== assetId);
  if (pending.length) return { ...s, edits: { ...s.edits, paint }, contrastPending: pending, contrastVotes: votes };
  for (const [id, to] of Object.entries(votes)) if (to) put(id, to);
  const { contrastPending: _p, contrastVotes: _v, ...rest } = s;
  return { ...rest, edits: { ...s.edits, paint } };
}

/** Runs the campaign's pending checks, one asset at a time, while it's open. */
export function useContrastPass(sheet: Sheet | null, setSheet: (f: (s: Sheet | null) => Sheet | null) => void) {
  const running = useRef<string | null>(null);
  useEffect(() => {
    // (Another campaign opened: the one before stops where it is; its list waits for it to be opened again.)
    if (running.current && running.current !== sheet?.id) running.current = null;
    if (!sheet || sheet.base || !sheet.contrastPending?.length || running.current === sheet.id) return;
    const id = sheet.id, queue = [...sheet.contrastPending], assets = sheet.assets;
    running.current = id;
    void (async () => {
      for (const assetId of queue) {
        if (running.current !== id) return;
        const a = assets.find(x => x.id === assetId);
        let lines: Record<string, Verdict> = {};
        if (a) try {
          const r = await fetch('/api/contrast', { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ session: id, asset: a.id, origin: location.origin, skip: chromeIds(a) }) });
          if (r.ok) lines = (await r.json()).lines ?? {};
        } catch { /* (A failed one changes nothing; the rest go on.) */ }
        setSheet(s => s && s.id === id ? applyVerdicts(s, assetId, lines) : s);
      }
      if (running.current === id) running.current = null;
    })();
  }, [sheet?.id, !!sheet?.contrastPending?.length]); // eslint-disable-line react-hooks/exhaustive-deps
}
