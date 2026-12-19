import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { anchorShift } from './anchor';
import { canvasZoom } from './Editable';

/** A scaled box's `translate` that keeps it where it sat (anchor.ts): centred stays centred, an edge keeps its edge.
 *  `style` is the box's own style before scaling, whose numeric width and height are the unscaled size; `turned` when
 *  the box is turned (it pivots about its middle). Put the ref on the element, spread the result into its style. */
export function useHeld<T extends HTMLElement>(sc: number, style: CSSProperties | undefined, turned: boolean) {
  const ref = useRef<T>(null);
  const [held, setHeld] = useState({ dx: 0, dy: 0 });
  const [, tick] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || sc === 1) { if (held.dx || held.dy) setHeld({ dx: 0, dy: 0 }); return; }
    const z = canvasZoom(el) || 1, px = (v: unknown) => typeof v === 'number' ? `${v}px` : undefined;
    const r = anchorShift(el, { width: px(style?.width), height: px(style?.height) }, turned);
    const dx = Math.round(r.dx / z * 10) / 10, dy = Math.round(r.dy / z * 10) / 10;
    if (Math.abs(dx - held.dx) > .3 || Math.abs(dy - held.dy) > .3) setHeld({ dx, dy });
  });
  // The room it sits in can change without this box rendering (words above it set, fonts loading).
  useEffect(() => {
    const p = ref.current?.parentElement; if (!p || sc === 1 || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => tick(n => n + 1)); ro.observe(p); return () => ro.disconnect();
  }, [sc]);
  return { ref, held: held.dx || held.dy ? { translate: `${held.dx}px ${held.dy}px` } : null };
}
