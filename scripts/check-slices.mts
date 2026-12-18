/** An email's sections cut into the email team's slices in the Figma export (src/render/slices.ts): a product row as
 *  Blake Hedges's section 46:5123 has it -- a header, a photo block, a row of two buttons (two 600 px frames, one button
 *  each) -- a lone button keeping its 1200 px row, a button on a photo cut out of it, a hero over its photo cut only at
 *  its button; words never cut, nothing drawn lost, every clip before what's in it. */
import { sliceEmail } from '../src/render/slices.ts';
import type { Layer } from '../src/render/toLayers.ts';

let bad = 0, n = 0;
const ok = (c: boolean, what: string) => { if (!c) { bad++; console.log('FAIL', what); } };
const clip = (name: string, x: number, y: number, w: number, h: number, parent?: number, more: object = {}) =>
  ({ n: ++n, parent, type: 'clip', name, x, y, width: w, height: h, ...more }) as Layer;
const rect = (x: number, y: number, w: number, h: number, parent: number, fill = '#FFFFFF', more: object = {}) =>
  ({ n: ++n, parent, type: 'rect', name: 'block', fill, x, y, width: w, height: h, ...more }) as Layer;
const text = (name: string, t: string, x: number, y: number, w: number, h: number, parent: number) =>
  ({ n: ++n, parent, type: 'text', name, text: t, font: 'Flama', weight: 600, size: 50, lineHeight: 60, letterSpacing: 0, colour: '#000000', align: 'center', x, y, width: w, height: h }) as Layer;
const image = (x: number, y: number, w: number, h: number, parent: number) =>
  ({ n: ++n, parent, type: 'image', name: 'image', src: '/a.jpg', x, y, width: w, height: h, draw: { x, y, width: w, height: h } }) as Layer;

// A product row: its white ground, a header (title, body), three photos in a block, swatches, two buttons in a row.
const S = clip('Section · Hooded Jacket', 0, 1000, 1200, 1900, undefined, { section: true });
const row: Layer[] = [S, rect(0, 1000, 1200, 1900, S.n), rect(0, 1000, 1200, 400, S.n),
  text('base/title', 'StretchDown Hooded Jacket', 174, 1075, 852, 80, S.n), text('base/body', 'Medium baffles', 86, 1190, 1028, 120, S.n)];
const p1 = clip('left/photo', 74, 1400, 639, 1024, S.n); row.push(p1, image(-300, 1400, 1500, 1024, p1.n));
const p2 = clip('left/photo-2', 742, 1400, 385, 499, S.n); row.push(p2, image(600, 1400, 700, 499, p2.n));
row.push(rect(398, 2510, 81, 81, S.n, '#333333'), rect(506, 2510, 81, 81, S.n, '#666666'));
row.push(rect(49, 2690, 500, 114, S.n, '#121212', { component: { kind: 'button', id: 'e/s/button' } }),
  text('email-buttons-v2/cta-up', "SHOP MEN'S", 129, 2722, 342, 50, S.n),
  rect(652, 2690, 500, 114, S.n, '#121212'), text('email-buttons-v2/cta-up-2', "SHOP WOMEN'S", 732, 2722, 342, 50, S.n));
// A lone button section, and a hero drawn over its photo with words and a button on it.
const B = clip('Button', 0, 2900, 1200, 264, undefined, { section: true });
const lone: Layer[] = [B, rect(0, 2900, 1200, 264, B.n), rect(350, 2975, 500, 114, B.n, '#121212'), text('base/cta-3', 'SHOP ALL', 429, 3007, 342, 50, B.n)];
const H = clip('Hero', 0, 0, 1200, 1000, undefined, { section: true });
const hp = clip('hero/photo', 0, 0, 1200, 1000, H.n);
const hero: Layer[] = [H, hp, image(0, 0, 1200, 1400, hp.n), text('base/headline', 'Stretch Your Comfort Zone', 100, 200, 1000, 100, H.n),
  text('base/line', 'Three levels of down', 100, 340, 1000, 60, H.n), rect(350, 820, 500, 114, H.n, '#FFFFFF'), text('base/cta-up', 'SHOP NOW', 429, 852, 342, 50, H.n)];

// A header with a GIF slot over its photo and a button under the GIF: the GIF never cut, the button's strip tight.
const G = clip('Hero', 0, 4000, 1200, 1200, undefined, { section: true });
const gp = clip('hero/photo', 0, 4000, 1200, 1200, G.n);
const gif = { n: ++n, parent: G.n, type: 'motion', name: 'gif', x: 100, y: 4100, width: 1000, height: 820, frames: [], duration: 3, tracks: [] } as unknown as Layer;
const gifHero: Layer[] = [G, gp, image(0, 4000, 1200, 1200, gp.n), gif, rect(350, 4960, 500, 114, G.n, '#FFFFFF'), text('base/cta-up', 'SHOP NOW', 429, 4992, 342, 50, G.n)];

const all = [...hero, ...row, ...lone, ...gifHero], out = sliceEmail(all), by = new Map(out.map(l => [l.n, l]));
const slices = (s: Layer) => out.filter(l => l.type === 'clip' && l.slice && l.parent === s.n);
const rs = slices(S);
ok(rs.length === 4, `product row: header, photos, two button frames (got ${rs.map(l => l.name).join(' | ')})`);
ok(/· header$/.test(rs[0]?.name ?? '') && /· photos$/.test(rs[1]?.name ?? ''), 'header then photos');
const [men, women] = rs.slice(2);
ok(!!men && !!women && men.width === 600 && women.width === 600 && men.x === 0 && women.x === 600 && men.y === women.y,
  "two buttons: two 600 px frames side by side");
ok(/Shop Men's$/i.test(men?.name ?? '') && /Shop Women's$/i.test(women?.name ?? ''), 'button frames named for their buttons');
ok(rs.every((l, i) => i === 0 || l.y >= rs[i - 1].y), 'slices top to bottom');
ok(rs[0].y === 1000 && Math.abs(men.y + men.height - 2900) < 0.2, 'slices span the section');
const ls = slices(B);
ok(ls.length === 1 && ls[0].width === 1200 && ls[0].height === 264, 'a lone button keeps its 1200 px row');
const hs = slices(H);
ok(hs.length === 1 && hs[0].height === 1000, `a hero with its button on its photo: one slice, whole (got ${hs.map(l => l.name).join(' | ')})`);
const gs = slices(G);
ok(gs.length === 1, `a header with a GIF and a button on its photo: one slice, whole -- the GIF uncut (got ${gs.map(l => `${l.name} y${l.y} h${l.height}`).join(' | ')})`);
// Every slice exports as JPG (the plugin reads `slice`); every clip before what's in it; nothing drawn lost; words once.
ok(out.filter(l => l.slice).every(l => l.type === 'clip'), 'slices are frames');
ok(out.every(l => l.parent === undefined || (by.has(l.parent) && out.indexOf(by.get(l.parent)!) < out.indexOf(l))), 'every clip before its contents');
const texts = all.filter(l => l.type === 'text').map(l => (l as { text: string }).text).sort();
ok(JSON.stringify(out.filter(l => l.type === 'text').map(l => (l as { text: string }).text).sort()) === JSON.stringify(texts), 'every line of words once');
const where = (t: string) => { const l = out.find(x => x.type === 'text' && (x as { text: string }).text === t)!; return by.get(l.parent!)!; };
ok(where("SHOP MEN'S") === men && where("SHOP WOMEN'S") === women, 'each button in its own frame');
ok(out.filter(l => l.type === 'image').length >= all.filter(l => l.type === 'image').length, 'no picture lost');
// An email without sections (any other asset) passes through untouched.
const plain = [clip('frame', 0, 0, 100, 100), rect(0, 0, 10, 10, 1)];
ok(sliceEmail(plain) === plain, 'other assets untouched');

console.log(bad ? `check:slices: ${bad} fault(s)` : 'Email slices: product row header/photos/two 600 px buttons, lone button row, a header with its button on its photo whole, nothing lost');
process.exit(bad ? 1 : 0);
