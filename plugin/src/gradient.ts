/** CSS linear gradients as Figma gradient fills (kept apart from main.ts so a check can run it without Figma). */
type RGB = { r: number; g: number; b: number };
const rgbOf = (h: string): RGB => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 });

/** A CSS linear-gradient as a Figma gradient fill on a w x h box. CSS's gradient line runs through the centre at its
 *  angle (0deg up, clockwise) and is as long as it takes to reach the far corners; Figma's gradientTransform maps the
 *  box's own 0..1 space onto the gradient's, where the gradient runs x 0 to 1. So: x is the distance along CSS's line
 *  from its start, over its length; y the distance across it (the isolines), both in px so a wide box keeps its angle. */
export function linearPaint(g: { angle: number; stops: { color: string; alpha: number; at: number }[] }, w: number, h: number): { type: 'GRADIENT_LINEAR'; gradientTransform: [[number, number, number], [number, number, number]]; gradientStops: { position: number; color: RGB & { a: number } }[] } {
  const a = g.angle * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a);
  const L = Math.abs(w * dx) + Math.abs(h * dy) || 1;
  // gx = ((px - centre) . d) / L + 0.5, gy = ((px - centre) . e) / L + 0.5, with px = (u * w, v * h), e = (-dy, dx).
  const gx: [number, number, number] = [w * dx / L, h * dy / L, 0.5 - (w / 2 * dx + h / 2 * dy) / L];
  const gy: [number, number, number] = [-w * dy / L, h * dx / L, 0.5 - (-w / 2 * dy + h / 2 * dx) / L];
  return { type: 'GRADIENT_LINEAR', gradientTransform: [gx, gy],
    gradientStops: g.stops.map(s => ({ position: Math.min(1, Math.max(0, s.at)), color: { ...rgbOf(s.color), a: s.alpha } })) };
}
