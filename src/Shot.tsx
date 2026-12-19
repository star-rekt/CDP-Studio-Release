/** The view the judge photographs: one asset, at its own size, with no studio
 *  chrome around it.
 *
 *  It loads the session off disk rather than rebuilding from the bundled
 *  brief, which is what makes the verdict worth having -- the judge sees this
 *  campaign, with this designer's edits on it, and not a clean render of
 *  something nobody is looking at any more.
 *
 *  It renders through the same `One` the studio does, so the thing being
 *  judged is the thing being designed.
 */
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { compose } from './model/compose';
import { loadSession } from './session/store';
import { resolveBrief, sendsOf } from './sheet/build';
import { templateById } from './templates/registry';
import { specById, outlookFor } from './templates/spec';
import { One } from './render/One';
import { Ctx, EMPTY, type Edits } from './edit/store';
import { useEditApi } from './edit/useEditApi';
import { ZONE_LIST } from './model/compose';
import { placeOn, safeBox } from './model/safe';
import { toSvg } from './render/toSvg';
import { toLayers } from './render/toLayers';
import { GifTime } from './gif/GifSlot';
import { AssetVariants, BriefFiles } from './edit/feed';
import type { Sheet } from './sheet/types';
import { listUserMedia, type UserMedia } from './model/userMedia';

const Say = ({ children }: { children: string }) =>
  <pre style={{ font: '14px monospace', padding: 24 }}>{children}</pre>;

/** The page says when it is worth photographing.
 *
 *  Waiting on fonts and images is not enough once the session is fetched over
 *  HTTP: a page still waiting for its campaign has neither, so it looks
 *  settled and the judge gets handed a screenshot of the word 'opening'. The
 *  flag is the only thing that actually knows. */
function flag(state: 'ready' | 'failed') {
  document.documentElement.dataset.shot = state;
}

export default function Shot({ id, session }: { id: string; session: string }) {
  const [gifTime, setGifTime] = useState(() => Number(new URLSearchParams(location.search).get('t')) || 0);
  useEffect(() => {
    // Every GIF on the page to time t, resolved once it's painted.
    (window as unknown as { __gifTime: (t: number) => Promise<void> }).__gifTime = t => new Promise(done => {
      setGifTime(t);
      // Painted, and every clip parked on its frame (GifSlot's Clip marks one still seeking).
      const settled = () => document.querySelector('video[data-seeking]') || [...document.querySelectorAll('video')].some(v => v.readyState < 2)
        ? setTimeout(settled, 10) : requestAnimationFrame(() => requestAnimationFrame(() => done()));
      requestAnimationFrame(settled);
    });
  }, []);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [library, setLibrary] = useState<UserMedia[] | null>(null);
  const [err, setErr] = useState('');
  // The real edit api, over edits kept here and never saved: what the page does on its own as it
  // draws -- smart placement cropping a brief's photo round its subject, moving the copy clear --
  // takes effect in the shot, as it does in the studio, for an asset nobody has opened.
  const [live, setLive] = useState<Edits | null>(null);
  const api = useEditApi({ edits: live ?? sheet?.edits ?? EMPTY, setEdits: f => setLive(e => f(e ?? sheet?.edits ?? EMPTY)),
    library: library ?? [], setLibrary: () => {}, mode: 'preview' });

  useEffect(() => {
    loadSession(session).then(setSheet,
      e => setErr(e instanceof Error ? e.message : String(e)));
    listUserMedia().then(setLibrary, () => setLibrary([]));
  }, [session]);

  const doc = useMemo(() => sheet ? compose(sheet.brief.text, sendsOf(sheet),
    resolveBrief(sheet.brief.text, sheet.brief.html, sheet.brief.ai)) : null, [sheet]);

  const asset = sheet?.assets.find(a => a.id === id);
  const template = sheet ? templateById(sheet.templateId) : null;
  const outlook = sheet ? specById(sheet.templateId) : null;
  const drawable = !!(sheet && doc && asset && template && outlook && library);

  // The screenshotter asks for this when it wants layers rather than pixels.
  // It lives on window because the page is the only place that knows what was
  // actually drawn, which is the same reason the photograph is taken here.
  useLayoutEffect(() => {
    const w = window as unknown as { __svg?: () => string; __layers?: () => unknown };
    const el = () => document.getElementById('root')?.firstElementChild as HTMLElement;
    w.__svg = () => {
      const b = el().getBoundingClientRect();
      return toSvg(el(), Math.ceil(b.width), Math.ceil(b.height));
    };
    w.__layers = () => toLayers(el());
  }, []);

  // After paint, not during it, or the shutter can beat the pixels.
  useLayoutEffect(() => {
    if (err) flag('failed');
    else if (drawable) requestAnimationFrame(() => flag('ready'));
    // Session opened, but it holds no such asset: settled, and not worth a shot.
    else if (sheet && library !== null) flag('failed');
  }, [err, drawable, sheet, library]);

  if (err) return <Say>{`could not open session ${session}: ${err}`}</Say>;
  if (!sheet || !doc) return <Say>opening…</Say>;
  if (!asset || !template || !outlook)
    return <Say>{`no asset ${id} in ${sheet.name}`}</Say>;

  // The clear band, published on the element the screenshotter already reads,
  // so a verdict on where the copy sits is checked against the hand-reviewed
  // band rather than estimated off the pixels.
  //   Only when the copy actually sits on the photograph. A collage hero puts
  //   its type on cream and its photographs in tiles; telling the judge there
  //   is a clear band across the top of that is describing a different asset.
  //   An email hero is drawn by Email.tsx rather than the composer, so no
  //   outlook describes it; it is always a full-bleed photograph with the
  //   ticket sitting on it, which is exactly the case this rule is for.
  const bleeds = asset.format === 'email-hero'
    || (!!outlook && outlookFor(outlook, asset.format).ground === 'photo-bleed');
  const zone = bleeds ? ZONE_LIST.find(z => z.id === asset.media.photo) : undefined;
  const band = safeBox(zone, asset.size[0], asset.size[1]);

  return (
    <Ctx.Provider value={api}>
      {/* A GIF holds still for a photograph: its first image (what Outlook shows), the moment
          &t= names, or one window.__gifTime sets (the composite .gif, server/gif/slot.ts). */}
      <GifTime.Provider value={gifTime}>
        <div style={{ width: asset.size[0], background: '#fff' }}
             data-band={band ? `${band.x},${band.y},${band.w},${band.h}` : ''}
             data-band-why={zone ? placeOn(zone).why : ''}>
          <AssetVariants.Provider value={Object.fromEntries(sheet.assets.map(x => [x.id, x.variant]))}><BriefFiles.Provider value={sheet.media?.length ? { files: sheet.media, order: sheet.assets.map(x => x.id), reads: sheet.reads, assign: sheet.assign, gifAssign: sheet.gifAssign, photoOrder: sheet.photoOrder } : null}>
            <One asset={asset} doc={doc} template={template} outlook={outlook} />
          </BriefFiles.Provider></AssetVariants.Provider>
        </div>
      </GifTime.Provider>
    </Ctx.Provider>
  );
}
