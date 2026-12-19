/** A CDP hero's background as a slot: the board's own (a gradient, textures
 *  blended over it -- not one photo) until a picture or a GIF is picked, then
 *  that, with everything on the hero over it. A background has no surface of
 *  its own (on Cardiff's hero, the GIF's frames lie over it), so a click on
 *  any bare part of the hero -- not on a photo, a logo, a line of copy or a
 *  button -- selects it. */
import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { FeedCtx } from '../../../edit/feed';
import { Picture } from '../../../edit/Picture';
import { useEdits, moveOf, sizeOf } from '../../../edit/store';
import { canvasZoom, pick } from '../../../edit/Editable';
import { holdOf, type Hold } from '../../../edit/anchor';
import { CopyBlock } from '../../../edit/autoPlace';
import type { Zone } from '../../../model/compose';

/** The hero, drawn as it is: a click that lands on none of its slots selects its background. */
export function CdpHeroClick({ background, children }: { background: string; children: ReactNode }) {
  const api = useEdits(), wrap = useRef<HTMLDivElement>(null);
  const click = (e: MouseEvent) => {
    if (api.mode !== 'edit') return;
    const hit = (e.target as Element).closest('[data-id]');
    if (hit && wrap.current?.contains(hit)) return;
    e.stopPropagation();
    api.select(background);
  };
  return <div ref={wrap} style={{ display: 'contents' }} onClick={click}>{children}</div>;
}

export function CdpBackground({ id, zone, box, board, bare, hero }: {
  id: string; zone: Zone; box: CSSProperties;
  /** The board's background and what's on it, as drawn. */
  board: ReactNode;
  /** What's on it, without the background. */
  bare: ReactNode;
  /** The background is the hero frame's own: a click on its bare art selects it. */
  hero?: boolean;
}) {
  const api = useEdits(), feed = useContext(FeedCtx);
  const pic = api.edits.pic[id], gif = api.edits.gif?.[id];
  // A picture chosen for it: by hand, or by the fill (assign) or its GIF frames (gifAssign) -- else the board's own art.
  // One removed (hidden): what's on it, without a background -- its Picture kept (transparent; "Image removed" in the
  // editor), so it can still be selected and brought back.
  const chosen = !!gif || !!pic?.hidden || !!(pic?.url || pic?.zone) || !!feed?.assigned?.(id) || !!feed?.gif?.(id);
  const drawn = chosen ? <><Picture id={id} zone={zone} slot style={{ ...box, overflow: 'hidden' }} />{bare}</> : board;
  return hero ? <CdpHeroClick background={id}>{drawn}</CdpHeroClick> : drawn;
}

/** A press on a button's words: a click edits them; a drag (past 4 px) moves the whole button and selects it -- on a
 *  social the words fill the pill, so this is the only way to reach the button itself. */
function useWordsDrag(id: string) {
  const api = useEdits();
  return (e: MouseEvent) => {
    if (api.mode !== 'edit' || e.button !== 0 || !(e.target as Element).closest?.('.ed')) return;
    // (Alt, Shift or Cmd held: the button's drag alone, not the words' own move under it.)
    if (e.altKey || e.shiftKey || e.metaKey) e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY, { dx, dy } = moveOf(api.edits, id), z = canvasZoom(e.currentTarget) || 1;
    let dragging = false;
    const move = (m: globalThis.MouseEvent) => {
      if (!dragging && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
      if (!dragging) { dragging = true; api.select(id); window.getSelection()?.removeAllRanges(); (document.activeElement as HTMLElement | null)?.blur?.(); }
      m.preventDefault();
      api.nudge(id, dx + (m.clientX - x0) / z, dy + (m.clientY - y0) / z);
    };
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  };
}

/** A button -- its pill or picture, its label, an arrow -- moved as one: a drag on it (not on
 *  its words, which stay editable; Alt-drag moves from them too). */
/** A button that resizes itself (the story's link sticker, grown round its words) calls this to have its hit box measured again. */
export const Remeasure = createContext<() => void>(() => {});
export function CdpMove({ id, children }: { id: string; children: ReactNode }) {
  const api = useEdits(), wrap = useRef<HTMLDivElement>(null), words = useWordsDrag(id);
  const on = api.mode === 'edit', picked = api.selected === id;
  const mv = moveOf(api.edits, id), sc = sizeOf(api.edits, id);
  // What it holds, measured: the board's layers take no clicks, so the button's own area is a hit box under its words
  // -- a press on the pill or the arrow selects and drags the button, a press on its words edits them.
  const again = useRef<() => void>(() => {}), remeasure = useCallback(() => again.current(), []);
  const [area, setArea] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return;
    const measure = () => {
      const z = canvasZoom(el) || 1, o = el.getBoundingClientRect();
      // Only what draws: a colour, a picture, words, a vector -- not a frame's empty box (a button instance is often far
      // taller than its pill).
      const draws = (k: Element) => {
        if ((k as HTMLElement).dataset?.hit !== undefined) return false;
        if (k.tagName === 'IMG' || k.tagName === 'svg' || k.closest('svg')) return true;
        if ([...k.childNodes].some(n => n.nodeType === 3 && n.textContent?.trim())) return true;
        const cs = getComputedStyle(k);
        return cs.backgroundImage !== 'none' || (!/rgba\([^)]*,\s*0\)|transparent/.test(cs.backgroundColor) && cs.backgroundColor !== '')
          || parseFloat(cs.borderTopWidth) > 0 || !!cs.webkitMaskImage && cs.webkitMaskImage !== 'none';
      };
      let rs = [...el.querySelectorAll('*')].filter(draws).map(k => k.getBoundingClientRect()).filter(r => r.width && r.height);
      // The button frame's own fill (an instance often far taller than its pill, filled white on white) is its ground,
      // not the button: dropped when something else draws inside it.
      const frame = el.firstElementChild?.getBoundingClientRect();
      const same = (r: DOMRect) => !!frame && Math.abs(r.left - frame.left) < 2 && Math.abs(r.top - frame.top) < 2 && Math.abs(r.width - frame.width) < 2 && Math.abs(r.height - frame.height) < 2;
      if (rs.some(r => !same(r))) rs = rs.filter(r => !same(r));
      if (!rs.length) return;
      const l = Math.min(...rs.map(r => r.left)), t = Math.min(...rs.map(r => r.top));
      const r = Math.max(...rs.map(r => r.right)), b = Math.max(...rs.map(r => r.bottom));
      // In the wrapper's own px, before its move and size.
      const next = { left: (l - o.left) / z / sc, top: (t - o.top) / z / sc, width: (r - l) / z / sc, height: (b - t) / z / sc };
      setArea(a => a && Math.abs(a.left - next.left) < .5 && Math.abs(a.top - next.top) < .5 && Math.abs(a.width - next.width) < .5
        && Math.abs(a.height - next.height) < .5 ? a : next);
    };
    measure(); void document.fonts?.ready.then(measure);
    again.current = measure;
  }, [sc]); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = (e: MouseEvent) => {
    if (!on) return;
    e.preventDefault(); e.stopPropagation();
    pick(api, id, e);
    const x0 = e.clientX, y0 = e.clientY, { dx, dy } = mv, z = canvasZoom(e.currentTarget) || 1;
    const move = (m: globalThis.MouseEvent) => api.nudge(id, dx + (m.clientX - x0) / z, dy + (m.clientY - y0) / z);
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  };
  // About the point it holds still: its middle where it's centred in its room, its left or right edge where it keeps
  // that (the user, 2026-12-18: scaled things must stay where they're aligned).
  const [held, setHeld] = useState<Hold>({ x: .5, y: .5 });
  useLayoutEffect(() => {
    const el = wrap.current; if (!el || !area || sc === 1) return;
    const h = holdOf(el, canvasZoom(el) || 1, `translate(${mv.dx}px, ${mv.dy}px)`, area);
    if (h.x !== held.x || h.y !== held.y) setHeld(h);
  });
  const origin = area ? `${area.left + area.width * held.x}px ${area.top + area.height * held.y}px` : '0 0';
  return <div ref={wrap} data-id={id} data-scaled={sc !== 1 || undefined} onMouseDownCapture={words} className={'mv' + (on ? ' on' : '') + (picked ? ' picked' : '')}
    style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, transformOrigin: origin,
      transform: `translate(${mv.dx}px, ${mv.dy}px)${sc !== 1 ? ` scale(${sc})` : ''}` }}>
    {area && <div data-hit="" onMouseDown={drag} onClick={e => e.stopPropagation()}
      title={on ? 'Drag to move the button · size in the editor panel' : undefined}
      style={{ position: 'absolute', ...area, pointerEvents: on ? 'auto' : 'none', cursor: on ? 'move' : undefined,
        outline: picked ? '2px solid #3b82f6' : undefined }} />}
    <Remeasure.Provider value={remeasure}>{children}</Remeasure.Provider>
  </div>;
}

/** A section's copy group (its lines, its brush stroke, its button) as one block, which smart
 *  placement moves clear of the subject of the photo under it (autoPlace.tsx). */
export function CdpCopyBlock({ id, children }: { id: string; children: ReactNode }) {
  const { edits } = useEdits();
  return <CopyBlock id={id} edits={edits}>{children}</CopyBlock>;
}

/** A button laid out in flow (a coded format's: a pill in a row, a banner's underlined call to action) moved and sized as
 *  one, like CdpMove: a press on its ground selects and drags it, a press on its words edits them. */
export function CdpButton({ id, children, style }: { id: string; children: ReactNode; style?: CSSProperties }) {
  const api = useEdits(), on = api.mode === 'edit', picked = api.selected === id, words = useWordsDrag(id);
  const mv = moveOf(api.edits, id), sc = sizeOf(api.edits, id);
  // Scaled about the point it holds still (centred stays centred, left stays left, right stays right).
  const box = useRef<HTMLDivElement>(null), [held, setHeld] = useState<Hold>({ x: .5, y: .5 });
  useLayoutEffect(() => {
    const el = box.current; if (!el || sc === 1) return;
    const h = holdOf(el, canvasZoom(el) || 1, `translate(${mv.dx}px, ${mv.dy}px)`);
    if (h.x !== held.x || h.y !== held.y) setHeld(h);
  });
  const drag = (e: MouseEvent) => {
    if (!on) return;
    e.preventDefault(); e.stopPropagation();
    pick(api, id, e);
    const x0 = e.clientX, y0 = e.clientY, { dx, dy } = mv, z = canvasZoom(e.currentTarget) || 1;
    const move = (m: globalThis.MouseEvent) => api.nudge(id, dx + (m.clientX - x0) / z, dy + (m.clientY - y0) / z);
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  };
  return <div ref={box} data-id={id} data-scaled={sc !== 1 || undefined} onMouseDownCapture={words} className={'mv' + (on ? ' on' : '') + (picked ? ' picked' : '')}
    style={{ position: 'relative', display: 'inline-block', flex: 'none', ...style,
      transformOrigin: `${held.x * 100}% ${held.y * 100}%`, transform: `translate(${mv.dx}px, ${mv.dy}px)${sc !== 1 ? ` scale(${sc})` : ''}` }}>
    <div data-hit="" onMouseDown={drag} onClick={e => e.stopPropagation()}
      title={on ? 'Drag to move the button · size in the editor panel' : undefined}
      style={{ position: 'absolute', inset: 0, pointerEvents: on ? 'auto' : 'none', cursor: on ? 'move' : undefined,
        outline: picked ? '2px solid #3b82f6' : undefined }} />
    <div style={{ position: 'relative', pointerEvents: 'none' }}><div style={{ pointerEvents: 'auto', display: 'inline-block' }}>{children}</div></div>
  </div>;
}


/** A fixed frame's copy column fitted to its room (auto layout in a frame that can't grow: a social, a story, the 2:1
 *  homepage card; the user, 2026-12-10): when its words run past the room's bottom, their type steps down -- to 80% of
 *  the design at most, the copy fit's floor; past that the Copy panel flags the line. It can't loop: the scale only falls
 *  while the column overruns, starts again at 1 when the words change, and is read again when the column's size changes
 *  (a font arriving). The room: its bottom -- and its top, for a column anchored at its foot that grows upward -- in the
 *  frame's own pixels. */
export function useFitColumn(room: number | { top?: number; bottom?: number }) {
  const { top, bottom } = typeof room === 'number' ? { top: undefined, bottom: room } : room;
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1), [words, setWords] = useState(''), [, setTick] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setTick(t => t + 1)); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const now = el.textContent ?? '';
    if (now !== words) { setWords(now); if (scale !== 1) { setScale(1); return; } }
    const sheet = el.closest<HTMLElement>('.sheet'); if (!sheet || !sheet.offsetWidth) return;
    const z = sheet.getBoundingClientRect().width / sheet.offsetWidth || 1;
    const r = el.getBoundingClientRect(), s0 = sheet.getBoundingClientRect().top;
    const over = Math.max(bottom === undefined ? 0 : (r.bottom - s0) / z - bottom, top === undefined ? 0 : top - (r.top - s0) / z);
    if (over > 1 && scale > 0.8) setScale(Math.max(0.8, Math.round((scale - 0.05) * 100) / 100));
  });
  return [ref, scale] as const;
}
