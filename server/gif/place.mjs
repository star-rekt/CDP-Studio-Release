/** Where things sit in a GIF, as pure functions: the renderer (render/main.js)
 *  and the studio's live preview (src/gif/GifSlot.tsx) draw from the same
 *  geometry, so what Build plays is what the .gif and Figma get. */

/** The box an image is drawn in inside its cell, from its natural size. A
 *  picture bigger than its cell (a cover crop, a zoom) is placed so its focus
 *  sits in the middle, as near as its edges allow, so any size of cell keeps
 *  its subject; a smaller one is centred. */
export function boxOf(nw, nh, cellW, cellH, spec) {
  const k = (spec.fit === 'cover' ? Math.max : Math.min)(cellW / nw, cellH / nh) * spec.scale;
  const w = nw * k, h = nh * k, f = spec.focus ?? { x: 0.5, y: 0.5 };
  const at = (cell, size, point) => size > cell ? Math.min(0, Math.max(cell - size, cell / 2 - point * size)) : (cell - size) / 2;
  return { x: at(cellW, w, f.x) + spec.dx, y: at(cellH, h, f.y) + spec.dy, w, h };
}

/** Outgoing and incoming placement for a transition at eased progress p:
 *  offset (x, y), opacity (o) and scale (s). */
export function place(kind, dir, p, W, H) {
  const v = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
  const dx = v[0] * W, dy = v[1] * H;
  switch (kind) {
    // The incoming image slides in over a stationary outgoing one.
    case 'slide': return { out: { x: 0, y: 0, o: 1, s: 1 }, in: { x: -dx * (1 - p), y: -dy * (1 - p), o: 1, s: 1 } };
    // Both move as one strip -- the Figma carousel.
    case 'push': return { out: { x: dx * p, y: dy * p, o: 1, s: 1 }, in: { x: -dx * (1 - p), y: -dy * (1 - p), o: 1, s: 1 } };
    case 'fade': return { out: { x: 0, y: 0, o: 1 - p, s: 1 }, in: { x: 0, y: 0, o: p, s: 1 } };
    case 'zoom': return { out: { x: 0, y: 0, o: 1 - p, s: 1 + 0.15 * p }, in: { x: 0, y: 0, o: p, s: 0.85 + 0.15 * p } };
    default: return { out: { x: 0, y: 0, o: 1, s: 1 }, in: { x: 0, y: 0, o: 0, s: 1 } };
  }
}
