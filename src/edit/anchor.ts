/** Where a scaled element holds still (the user, 2026-12-18: a logo scaled up "extends to the right", off centre).
 *
 *  Read from the page, not from a rule per layout: the element's place in the nearest ancestor that does not depend
 *  on it, as it sits unscaled. Centred in it (equal room each side) it stays centred; nearer its left edge, it keeps
 *  that edge; nearer its right, that one. The same on the vertical axis. Auto-layout cells, absolute boxes and
 *  fixed frames all answer to the same two questions: how much room each side, and does that ancestor move. */

export type Hold = { x: 0 | .5 | 1; y: 0 | .5 | 1 };
const NONE: Hold = { x: 0, y: 0 };

/** The room around `r` in the nearest ancestor of `el` that is wider/taller than it and the same size with the
 *  element unscaled as scaled (so it doesn't hug it): 0, .5 or 1 as the fraction of its own size the element holds. */
function hold(el: Element, r0: DOMRect, before: Map<Element, DOMRect>, after: Map<Element, DOMRect>): Hold {
  const out: { x: Hold['x']; y: Hold['y'] } = { ...NONE };
  const pick = (axis: 'x' | 'y') => {
    const [lo, hi, size] = axis === 'x' ? ['left', 'right', 'width'] as const : ['top', 'bottom', 'height'] as const;
    // The nearest such ancestor says which edge it keeps -- but across (x), one centred anywhere up to its section is
    // centred: a logo drawn at the start of a board frame wider than the logo, that frame itself set over centred words,
    // reads -- and must scale -- as centred (the user, 2026-12-18: PLP card logos grew to the right).
    let first: 0 | .5 | 1 | undefined;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const a = before.get(p), b = after.get(p);
      const last = p.hasAttribute('data-export-frame') || p.classList.contains('sheet');
      if (a && b && Math.abs(a[size] - b[size]) <= 1 && a[size] >= r0[size] + 3) {
        const near = r0[lo] - a[lo], far = a[hi] - r0[hi];
        if (Math.abs(near - far) <= Math.max(2, a[size] * .01)) return .5;
        first ??= near < far ? 0 : 1;
        if (axis === 'y') return first;
      }
      if (last) break;
    }
    return first ?? 0;
  };
  out.x = pick('x'); out.y = pick('y');
  return out;
}

function ancestors(el: Element) {
  const m = new Map<Element, DOMRect>();
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) m.set(p, p.getBoundingClientRect());
  return m;
}

/** A shift in page px as the element's own `translate` has it: that property works in its parent's axes, which are
 *  turned or mirrored when a frame above it is (the art of an email section is grouped and turned). */
function local(el: Element, dx: number, dy: number): [number, number] {
  let m = new DOMMatrix();
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const t = getComputedStyle(p).transform;
    if (t && t !== 'none') { const q = new DOMMatrix(t); m = new DOMMatrix([q.a, q.b, q.c, q.d, 0, 0]).multiply(m); }
  }
  const { a, b, c, d } = m, det = a * d - b * c;
  return Math.abs(det) < 1e-6 ? [dx, dy] : [(d * dx - c * dy) / det, (-b * dx + a * dy) / det];
}

/** The shift (page px, divide by the canvas zoom) that puts a box laid out at its scaled size where it would hold
 *  still, and what it holds. `unscaled` sets the element to its unscaled size for a moment (read back, put back). */
export function anchorShift(el: HTMLElement, unscaled: { width?: string; height?: string }, turned = false): { dx: number; dy: number; hold: Hold } {
  const s = el.style, keep = { w: s.width, h: s.height, tr: s.translate };
  try {
    s.translate = 'none';
    const r1 = el.getBoundingClientRect(), a1 = ancestors(el);
    if (unscaled.width) s.width = unscaled.width; if (unscaled.height) s.height = unscaled.height;
    const r0 = el.getBoundingClientRect(), a0 = ancestors(el);
    // A turned box pivots about its middle, so its middle is what holds still.
    const h: Hold = turned ? { x: .5, y: .5 } : hold(el, r0, a0, a1);
    const at = (lo0: number, size0: number, size1: number, f: number) => lo0 + (size0 - size1) * f;
    const [dx, dy] = local(el, at(r0.left, r0.width, r1.width, h.x) - r1.left, at(r0.top, r0.height, r1.height, h.y) - r1.top);
    return { hold: h, dx, dy };
  } finally { s.width = keep.w; s.height = keep.h; s.translate = keep.tr; }
}

/** What a transform-scaled box (a button) holds still: where `area` (the box it draws, in the element's own px, the
 *  whole element when not given) sits unscaled and unmoved in the room around it. */
export function holdOf(el: HTMLElement, zoom: number, moved: string, area?: { left: number; top: number; width: number; height: number }): Hold {
  const keep = el.style.transform;
  try {
    el.style.transform = moved;
    const o = el.getBoundingClientRect(), a = ancestors(el);
    const r = area ? new DOMRect(o.left + area.left * zoom, o.top + area.top * zoom, area.width * zoom, area.height * zoom) : o;
    return hold(el, r, a, a);
  } finally { el.style.transform = keep; }
}
