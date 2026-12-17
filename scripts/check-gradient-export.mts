/** The Figma export keeps CSS linear gradients (a swatch chip's glass sheen and streak): toLayers reads them off the
 *  computed style, the plugin turns each into a Figma gradient fill. Checks the parse, and that Figma's handles --
 *  the inverse of gradientTransform applied to (0, .5) and (1, .5), as Figma reads it -- land on CSS's gradient line. */
import { gradientsOf } from '../src/render/toLayers.ts';
import { linearPaint } from '../plugin/src/gradient.ts';

let bad = 0;
const ok = (c: boolean, what: string) => { if (!c) { bad++; console.log('FAIL', what); } };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

// The chip's two backgrounds, as Chrome computes them (Swatches.tsx).
const sheen = gradientsOf('linear-gradient(170deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0) 45%, rgba(0, 0, 0, 0.16) 100%)');
ok(sheen.length === 1 && sheen[0].angle === 170 && sheen[0].stops.length === 3, 'sheen parsed');
ok(sheen[0].stops[1].alpha === 0 && sheen[0].stops[1].at === 0.45 && sheen[0].stops[2].color === '#000000', 'sheen stops');
const streak = gradientsOf('linear-gradient(135deg, rgba(255, 255, 255, 0) 30%, rgba(255, 255, 255, 0.5) 38%, rgba(255, 255, 255, 0.5) 44%, rgba(255, 255, 255, 0) 50%, rgba(255, 255, 255, 0) 55%, rgba(255, 255, 255, 0.35) 57%, rgba(255, 255, 255, 0) 60%)');
ok(streak.length === 1 && streak[0].stops.length === 7 && streak[0].stops[5].alpha === 0.35, 'streak parsed');
// Two gradients over a photo, unpositioned stops, a side keyword; a url() and a radial are not linear gradients.
const two = gradientsOf('linear-gradient(rgb(0, 0, 0), rgba(0, 0, 0, 0) , rgb(9, 9, 9)), linear-gradient(to right, rgb(1, 2, 3), rgb(4, 5, 6)), url("a.png"), radial-gradient(rgb(0, 0, 0), rgb(1, 1, 1))');
ok(two.length === 2 && two[0].angle === 180 && two[0].stops.map(s => s.at).join() === '0,0.5,1' && two[1].angle === 90, 'list, spread stops, sides');
ok(gradientsOf('none').length === 0 && gradientsOf('url("x.jpg")').length === 0, 'no gradient');

// Handles: invert [[a b c][d e f]] and map gradient points back to the box's 0..1 space.
const handles = (t: number[][]) => {
  const [[a, b, c], [d, e, f]] = t, det = a * e - b * d;
  const back = (x: number, y: number) => ({ u: (e * (x - c) - b * (y - f)) / det, v: (-d * (x - c) + a * (y - f)) / det });
  return [back(0, 0.5), back(1, 0.5)];
};
for (const [angle, w, h] of [[170, 81, 81], [135, 81, 81], [90, 400, 100], [180, 200, 50], [30, 120, 300], [0, 10, 10]]) {
  const p = linearPaint({ angle, stops: [{ color: '#FFFFFF', alpha: 1, at: 0 }, { color: '#000000', alpha: 0, at: 1 }] }, w, h);
  const [s, e] = handles(p.gradientTransform);
  // CSS: through the centre, direction (sin, -cos), length |w sin| + |h cos|.
  const r = angle * Math.PI / 180, L = Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r));
  const sx = w / 2 - Math.sin(r) * L / 2, sy = h / 2 + Math.cos(r) * L / 2, ex = w / 2 + Math.sin(r) * L / 2, ey = h / 2 - Math.cos(r) * L / 2;
  ok(near(s.u * w, sx) && near(s.v * h, sy) && near(e.u * w, ex) && near(e.v * h, ey), `handles ${angle}deg ${w}x${h}`);
  ok(p.gradientStops[1].color.a === 0, 'alpha kept');
}
// A horizontal gradient on a square is Figma's identity.
const id = linearPaint({ angle: 90, stops: [] }, 50, 50).gradientTransform;
ok(id.flat().map(v => Math.round(v * 1e9) / 1e9 + 0).join() === '1,0,0,0,1,0', 'identity at 90deg');

console.log(bad ? `${bad} failed` : 'gradient export: all passed');
process.exit(bad ? 1 : 0);
