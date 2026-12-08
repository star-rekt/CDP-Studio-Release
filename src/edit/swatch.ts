/** A product's colours, read off its pictures, for a product row's colour swatches (the user, 2026-12-07: "each swatch
 *  container contains 1 primary/secondary/tertiary color of the product"). Each picture's ground is what can be
 *  reached from its edges through gently changing colour (a backdrop's gradient, a soft shadow); the product the rest; its pixels, from every picture given, grouped by colour -- the
 *  biggest group the primary, then the next that is plainly another colour, and so on, as many as asked for. A group
 *  under 4% of the product is a detail, not one of its colours. CSS colours, biggest first; none when no picture is
 *  loaded. */
type C = [number, number, number];
const far = (a: C, b: C) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function productPixels(img: HTMLImageElement): C[] {
  if (!img.naturalWidth) return [];
  const N = 64, c = document.createElement('canvas');
  c.width = N; c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true }); if (!g) return [];
  const k = Math.min(N / img.naturalWidth, N / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
  g.drawImage(img, (N - w) / 2, (N - h) / 2, w, h);
  let px: Uint8ClampedArray;
  try { px = g.getImageData(0, 0, N, N).data; } catch { return []; }
  const at = (i: number): C => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
  const seen = (i: number) => px[i * 4 + 3] > 128;
  // The ground: everything reached from the picture's own edge through colour that changes only gently from one pixel
  // to the next -- a studio backdrop's gradient and the soft shadow on it, not the product, whose outline is a sharp
  // change. (A cut-out's transparent edge: nothing to reach -- everything seen is product.)
  const x0 = Math.ceil((N - w) / 2), y0 = Math.ceil((N - h) / 2), x1 = Math.floor((N + w) / 2) - 1, y1 = Math.floor((N + h) / 2) - 1;
  const ground = new Uint8Array(N * N), queue: number[] = [];
  const reach = (i: number) => { if (!ground[i] && seen(i)) { ground[i] = 1; queue.push(i); } };
  for (let x = x0; x <= x1; x++) { reach(y0 * N + x); reach(y1 * N + x); }
  for (let y = y0; y <= y1; y++) { reach(y * N + x0); reach(y * N + x1); }
  while (queue.length) {
    const i = queue.pop()!, x = i % N, y = (i - x) / N, here = at(i);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
      const j = ny * N + nx;
      if (!ground[j] && seen(j) && far(at(j), here) < 14) { ground[j] = 1; queue.push(j); }
    }
  }
  const all: C[] = [], product: C[] = [];
  for (let i = 0; i < N * N; i++) if (seen(i)) { all.push(at(i)); if (!ground[i]) product.push(at(i)); }
  return product.length >= all.length * 0.03 ? product : all;
}

export function paletteOf(imgs: HTMLImageElement[], count: number): string[] {
  const px = imgs.flatMap(productPixels);
  if (!px.length || count < 1) return [];
  // k-means, seeded from points far apart.
  const K = Math.min(8, Math.max(count + 2, 4));
  const seeds: C[] = [px[0]];
  while (seeds.length < K) seeds.push(px.reduce((m, v) => Math.min(...seeds.map(s => far(v, s))) > Math.min(...seeds.map(s => far(m, s))) ? v : m, px[0]));
  let groups: C[][] = [];
  for (let it = 0; it < 10; it++) {
    groups = seeds.map(() => []);
    for (const v of px) { let best = 0; for (let j = 1; j < seeds.length; j++) if (far(v, seeds[j]) < far(v, seeds[best])) best = j; groups[best].push(v); }
    groups.forEach((g, j) => { if (g.length) seeds[j] = [0, 1, 2].map(c => g.reduce((t, v) => t + v[c], 0) / g.length) as C; });
  }
  const ranked = seeds.map((s, j) => ({ s, n: groups[j].length })).filter(x => x.n >= px.length * 0.04).sort((a, b) => b.n - a.n);
  const out: C[] = [];
  for (const x of ranked) { if (out.length >= count) break; if (out.every(o => far(o, x.s) > 50)) out.push(x.s); }
  return out.map(v => `rgb(${v.map(Math.round).join(', ')})`);
}
