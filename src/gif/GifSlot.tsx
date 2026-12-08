/** A photo slot playing its GIF, live: the gif-lab's renderer in React. The
 *  recipe is validated as the gif-lab's (toRecipe + validate), timed by its
 *  stateAt and placed by its geometry (server/gif/place.mjs), so this is the
 *  picture the .gif and the Figma Motion export are made of. GifTime freezes
 *  every GIF at one moment (the export page's &t=). A clip (socials) plays
 *  while it's on, from its in point; frozen, it's parked on the instant. */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { validate, type Recipe } from '../../server/gif/validate.mjs';
import { clipElapsed, startOf, stateAt } from '../../server/gif/timeline.mjs';
import { boxOf, place } from '../../server/gif/place.mjs';
import { toRecipe, type GifRecipe } from './recipe';

/** A moment, in seconds, to hold every GIF at; unset, they play. */
export const GifTime = createContext<number | undefined>(undefined);

/** `held`: the picture to hold on (framing it by hand), else it plays. */
export function GifSlot({ gif, held }: { gif: GifRecipe; held?: number }) {
  const at = useContext(GifTime);
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = host.current; if (!el) return;
    const measure = () => setSize(s => s && s.w === el.offsetWidth && s.h === el.offsetHeight ? s
      : { w: el.offsetWidth, h: el.offsetHeight });
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect();
  }, []);
  const recipe = useMemo<Recipe | string | null>(() => {
    if (!size?.w || !size.h) return null;
    try { return validate(toRecipe(gif, size)); } catch (e) { return e instanceof Error ? e.message : String(e); }
  }, [gif, size]);

  // Each image's natural size, for its box; the clock, unless frozen.
  const [natural, setNatural] = useState<Record<string, { w: number; h: number }>>({});
  const [t, setT] = useState(0);
  useEffect(() => {
    if (at !== undefined) return;
    let frame = 0; const start = performance.now();
    const tick = (now: number) => { setT((now - start) / 1000); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [at]);

  // data-recipe: what the export reads to rebuild it in Figma as frames and keyframes (toLayers).
  return <div ref={host} className="gif-slot" data-recipe={recipe && typeof recipe !== 'string' ? JSON.stringify(recipe) : undefined}
    // Clear: a cut-out shows what's behind the slot, not white.
    style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
    {typeof recipe === 'string' && <span className="gif-error">{recipe}</span>}
    {recipe && typeof recipe !== 'string' && <Frame recipe={recipe} t={held !== undefined ? startOf(recipe, held) : at ?? t}
      live={held === undefined && at === undefined} natural={natural}
      loaded={(src, w, h) => setNatural(n => n[src] ? n : { ...n, [src]: { w, h } })} />}
  </div>;
}

function Frame({ recipe: r, t, live, natural, loaded }: { recipe: Recipe; t: number; live: boolean;
  natural: Record<string, { w: number; h: number }>; loaded: (src: string, w: number, h: number) => void }) {
  // (A frame already loaded -- cached -- is measured when its image element appears: one callback for all of them that
  // React calls only as an element comes and goes, never on the animation's every tick, as an inline one is -- a state
  // update from a ref on every commit loops until React stops the page (#185).)
  const latest = useRef(loaded); latest.current = loaded;
  const seen = useCallback((el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth && el.dataset.src) latest.current(el.dataset.src, el.naturalWidth, el.naturalHeight);
  }, []);
  const s = stateAt(r, t), { w: W, h: H } = r.slot;
  const m = s.from === s.to ? null : place(r.motion.transitions[s.from], r.motion.direction, s.progress, W, H);
  const at = (i: number) => i === s.from ? (m ? m.out : { x: 0, y: 0, o: 1, s: 1 }) : i === s.to ? m!.in : null;
  return <>{r.images.map((spec, i) => {
    const pose = at(i), n = natural[spec.src];
    const box = n ? boxOf(n.w, n.h, W, H, spec) : null;
    const o = spec.shadowOpts;
    return <div key={i} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H,
      visibility: pose ? 'visible' : 'hidden', opacity: pose?.o ?? 0,
      transform: pose ? `translate(${pose.x}px, ${pose.y}px) scale(${pose.s})` : undefined,
      background: spec.background === 'color' ? spec.bgColor : undefined }}>
      {box && spec.shadow === 'contact' && (() => {
        // The ellipse the boards carry under a product. A keyed image is
        // cropped to its product, so its box stands for the outline.
        const w = box.w * 0.9 * o.spread, h = Math.max(8, box.h * 0.07 * o.spread);
        return <div style={{ position: 'absolute', left: box.x + (box.w - w) / 2, top: box.y + box.h - h * 0.35,
          width: w, height: h, borderRadius: '50%', background: `rgba(0,0,0,${o.opacity})`, filter: `blur(${o.blur / 2}px)` }} />;
      })()}
      {(() => {
        const style: React.CSSProperties = box ? { position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h,
          filter: spec.shadow === 'drop' ? `drop-shadow(0 ${o.offsetY}px ${o.blur}px rgba(0,0,0,${o.opacity}))` : undefined }
          : { position: 'absolute', opacity: 0 };
        return spec.kind === 'video'
          ? <Clip src={spec.src} at={spec.start + clipElapsed(r, i, t)} from={spec.start} loop={spec.loop} on={!!pose} live={live}
            style={style} loaded={(w, h) => loaded(spec.src, w, h)} />
          : <img src={spec.src} data-src={spec.src} alt="" draggable={false} ref={seen}
            onLoad={e => loaded(spec.src, e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} style={style} />;
      })()}
    </div>;
  })}</>;
}

/** A clip in its cell. Live, it plays while it's on screen, put back where the loop says it
 *  is whenever it drifts (so it keeps to its in point and length, not the whole video's), and
 *  goes back to its in point when it leaves; frozen, it's parked on the instant `at`, marked
 *  `data-seeking` until it's there (the export waits on that). */
function Clip({ src, at, from, loop, on, live, style, loaded }: { src: string; at: number; from: number; loop: boolean;
  on: boolean; live: boolean; style: React.CSSProperties; loaded: (w: number, h: number) => void }) {
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = v.current; if (!el || el.readyState < 1) return;
    if (!on) { el.pause(); if (el.currentTime !== from) el.currentTime = from; return; }
    const dur = el.duration || 1, want = loop ? at % dur : Math.min(at, dur - 0.05);
    if (live) {
      if (Math.abs(el.currentTime - want) > 0.25) el.currentTime = want;
      if (el.paused) void el.play().catch(() => {});
      return;
    }
    el.pause();
    if (Math.abs(el.currentTime - want) > 0.01) { el.dataset.seeking = ''; el.currentTime = want; }
  });
  return <video ref={v} src={src} muted playsInline preload="auto" style={style}
    onLoadedMetadata={e => loaded(e.currentTarget.videoWidth, e.currentTarget.videoHeight)}
    onSeeked={e => { delete e.currentTarget.dataset.seeking; }} />;
}
