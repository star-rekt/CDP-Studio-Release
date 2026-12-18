/** An email's sections cut the way the email team builds an email -- as images, each linked to its own place (Blake
 *  Hedges's note and his section 46:5123 / CTA frames, BC26_0516 Figma; the user, 2026-12-18): every section (a frame
 *  marked `section` by toLayers) becomes a stack of full-width slices -- a header (its words), a photo block (its
 *  pictures, swatches), a button row -- each its own frame, set to export as JPG; a row of two buttons is two frames
 *  side by side, one button each (600 px of a 1200 px email); one button keeps the row.
 *
 *  Cut by geometry, so it holds for any design: what the section draws is grouped into rows (things overlapping in
 *  height), the rows into slices by what they are (words, pictures, buttons), cut halfway through the gap between two
 *  slices. A button row is always a slice of its own -- on a photo too: the photo is cut round it. Words are never cut.
 *  On a section drawn over one photo (a hero), only its buttons are cut out. Whatever a slice's box crosses (the
 *  section's ground, a photo cut through) is copied into it, cut by it: each slice exports as the email shows it.
 *
 *  Pure: layers in, layers out (numbers and parents as toLayers gives them; renumbered by the caller). */
import type { Layer } from './toLayers';

type Unit = { roots: Layer[]; all: Layer[]; y0: number; y1: number; x0: number; x1: number;
  kind: 'text' | 'button' | 'media' | 'ground'; label?: string };

const EPS = 0.5;
/** The room kept round a button in its slice, at most (Blake's 600 x 264 CTA frames: 75 + 114 + 75). */
const PAD = 75;
/** A button's label, by its field (as sections.ts `isButtonField` reads one): email-buttons/..., cta, cta-up. */
const BUTTON = /(^|\/)(email-)?buttons?(-v\d+)?\/|(^|\/)cta(-[\w]+)?$/i;
const r1 = (v: number) => Math.round(v * 10) / 10;

export function sliceEmail(layers: Layer[]): Layer[] {
  if (!layers.some(l => l.type === 'clip' && l.section)) return layers;
  let next = Math.max(0, ...layers.map(l => l.n)) + 1;
  const kids = new Map<number | undefined, Layer[]>();
  for (const l of layers) kids.set(l.parent, [...(kids.get(l.parent) ?? []), l]);
  const subtree = (l: Layer): Layer[] => [l, ...(kids.get(l.n) ?? []).flatMap(subtree)];
  const done = new Set<number>(), out: Layer[] = [];
  let order = 0;
  // A copy of a piece (with what's inside it) under another parent, with numbers of its own.
  const copy = (all: Layer[], parent: number): Layer[] => {
    const map = new Map<number, number>();
    return all.map((l, i) => { const n = next++; map.set(l.n, n);
      return { ...l, n, parent: i === 0 ? parent : map.get(l.parent!) ?? parent } as Layer; });
  };

  for (const S of layers) {
    if (done.has(S.n)) continue;
    if (!(S.type === 'clip' && S.section)) { out.push(S); continue; }
    for (const k of kids.get(S.n) ?? []) for (const x of subtree(k)) done.add(x.n);
    out.push(S);
    // (Through the frames that hold words -- its band, its board's ground, a hero's photo frame with its words over it,
    // a block's frame holding its header and its photos -- to what it draws; each piece remembers the frames it was in,
    // rebuilt in every slice it shows in, so a photo stays cropped -- and a torn or rounded panel torn and rounded -- as
    // its frame cuts it. A frame round a picture alone is a piece.)
    const worded = (k: Layer) => subtree(k).some(x => x.type === 'text');
    const opens = (k: Layer) => k.type === 'clip' && worded(k) && (kids.get(k.n) ?? []).length > 0;
    const within = new Map<Layer, Layer[]>();
    const open = (ls: Layer[], anc: Layer[]): Layer[] => ls.flatMap(k => opens(k) ? open(kids.get(k.n)!, [...anc, k]) : (within.set(k, anc), [k]));
    const own = open(kids.get(S.n) ?? [], []);
    // What it draws: each top-level piece with what's inside it. A button (its pill, texture, label) is one piece: a
    // label known by its component or its name (a button field: email-buttons/..., cta), with the pill round it -- a
    // painted shape not much bigger than it -- and whatever lies inside the pill.
    const labelled = own.filter((k): k is Extract<Layer, { type: 'text' }> => k.type === 'text' && (k.component?.kind === 'button' || BUTTON.test(k.name)));
    const pills = labelled.map(t => {
      const round = own.filter(k => k !== t && (k.type === 'rect' || k.type === 'clip') && k.x <= t.x + EPS && k.y <= t.y + EPS
        && k.x + k.width >= t.x + t.width - EPS && k.y + k.height >= t.y + t.height - EPS && k.width <= S.width * 0.75 && k.height <= t.height * 3.5);
      const p = round.sort((a, b) => a.width * a.height - b.width * b.height)[0];
      return { t, box: p ? { x0: p.x, y0: p.y, x1: p.x + p.width, y1: p.y + p.height } : { x0: t.x, y0: t.y, x1: t.x + t.width, y1: t.y + t.height } };
    });
    const units: Unit[] = [], taken = new Set<Layer>();
    for (const { t, box } of pills) {
      const roots = own.filter(k => !taken.has(k) && (k === t || (k.x >= box.x0 - EPS && k.y >= box.y0 - EPS && k.x + k.width <= box.x1 + EPS && k.y + k.height <= box.y1 + EPS)));
      roots.forEach(k => taken.add(k));
      units.push({ roots, all: roots.flatMap(subtree), ...box, kind: 'button', label: t.text });
    }
    const pictured = (all: Layer[]) => all.some(x => x.type === 'image' || x.type === 'motion' || x.type === 'video');
    for (const k of own) {
      if (taken.has(k)) continue;
      const all = subtree(k), box = { y0: k.y, y1: k.y + k.height, x0: k.x, x1: k.x + k.width };
      // The ground: what covers the section, or a panel across it (a block's own background) -- copied into each slice
      // it crosses, never a row of its own.
      const ground = (k.width >= S.width * 0.9 && k.height >= S.height * 0.9) || (k.type === 'rect' && k.width >= S.width * 0.9);
      units.push({ roots: [k], all, ...box, kind: ground ? 'ground' : all.some(x => x.type === 'text') && !pictured(all) ? 'text' : 'media' });
    }
    // Drawn over one photo (a hero): a photo across the whole section that the opaque panels drawn over it (a block's
    // white ground, together) don't hide.
    const opaque = (k: Layer) => k.type === 'rect' && k.width >= S.width * 0.9 && !!k.fill && (k.opacity ?? 1) >= 0.99 && (k.fade ?? 1) >= 0.99;
    const hidden = (i: number) => {
      const spans = own.slice(i + 1).filter(opaque).map(k => [Math.max(S.y, k.y), Math.min(S.y + S.height, k.y + k.height)] as const)
        .filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
      let covered = 0, end = S.y;
      for (const [a, b] of spans) { if (b > end) { covered += b - Math.max(a, end); end = b; } }
      return covered >= S.height * 0.9;
    };
    const overPhoto = own.some((k, i) => !taken.has(k) && k.width >= S.width * 0.9 && k.height >= S.height * 0.9 && pictured(subtree(k)) && !hidden(i));
    const unitOf = new Map(units.flatMap(u => u.roots.map(r => [r, u] as const)));
    const content = units.filter(u => u.kind !== 'ground');
    // Never cut: words, and a GIF or a video -- one image each, its frames whole (the user, 2026-12-18: a hero button's
    // strip had cut into a GIF slot above it).
    const words = units.filter(u => u.kind === 'text' || u.all.some(x => x.type === 'motion' || x.type === 'video'));
    const clear = (y: number) => !words.some(u => y > u.y0 + EPS && y < u.y1 - EPS);
    const cuts = new Set<number>();
    // Rows of what isn't a button: pieces overlapping in height, cut apart where what they are changes (words, then
    // pictures) -- halfway through the gap -- unless the section is drawn over one photo.
    const rows: { y0: number; y1: number; media: boolean }[] = [];
    for (const u of content.filter(u => u.kind !== 'button').sort((a, b) => a.y0 - b.y0)) {
      const last = rows.at(-1);
      if (last && u.y0 < last.y1 - EPS) { last.y1 = Math.max(last.y1, u.y1); last.media ||= u.kind === 'media'; }
      else rows.push({ y0: u.y0, y1: u.y1, media: u.kind === 'media' });
    }
    if (!overPhoto) for (let i = 1; i < rows.length; i++)
      if (rows[i].media !== rows[i - 1].media) { const y = (rows[i - 1].y1 + rows[i].y0) / 2; if (clear(y)) cuts.add(r1(y)); }
    // Each button row a slice of its own: cut halfway to what's above and below it, or at its own edge where it sits on
    // something (a photo).
    const buttons = content.filter(u => u.kind === 'button');
    const brows: { y0: number; y1: number }[] = [];
    for (const u of [...buttons].sort((a, b) => a.y0 - b.y0)) {
      const last = brows.at(-1);
      if (last && u.y0 < last.y1 - EPS) last.y1 = Math.max(last.y1, u.y1); else brows.push({ y0: u.y0, y1: u.y1 });
    }
    const others = content.filter(u => u.kind !== 'button');
    for (const b of brows) {
      const over = others.filter(u => u.y1 > b.y0 + EPS && u.y0 < b.y1 - EPS);
      const above = Math.max(S.y, ...others.filter(u => u.y1 <= b.y0 + EPS).map(u => u.y1));
      const below = Math.min(S.y + S.height, ...others.filter(u => u.y0 >= b.y1 - EPS).map(u => u.y0));
      // (Its room round it as Blake's CTA frame has it, 75 px, at most -- halfway to what's next where that's nearer: the
      // rest goes with the slice above or below.)
      // (Nothing between it and the section's edge: up to the edge where that's within twice its room -- a lone button
      // keeps its row -- else its room, the rest a slice of its own.)
      const top = above <= S.y + EPS, end = below >= S.y + S.height - EPS;
      const t = over.length ? b.y0 : top ? (b.y0 - S.y <= 2 * PAD ? S.y : b.y0 - PAD) : Math.max((above + b.y0) / 2, b.y0 - PAD);
      const bt = over.length ? b.y1 : end ? (S.y + S.height - b.y1 <= 2 * PAD ? S.y + S.height : b.y1 + PAD) : Math.min((b.y1 + below) / 2, b.y1 + PAD);
      // (A cut that would land in words or a GIF moves to its edge, toward the button -- the button still its own slice.)
      const settle = (y: number, down: boolean) => {
        for (let i = 0; i < 6 && !clear(y); i++) {
          const across = words.filter(u => y > u.y0 + EPS && y < u.y1 - EPS);
          y = down ? Math.max(...across.map(u => u.y1)) : Math.min(...across.map(u => u.y0));
        }
        return y;
      };
      const t2 = settle(t, true), b2 = settle(bt, false);
      if (clear(t2) && t2 <= b.y0 + EPS) cuts.add(r1(t2));
      if (clear(b2) && b2 >= b.y1 - EPS) cuts.add(r1(b2));
    }
    const top = S.y, bottom = S.y + S.height;
    let ys = [top, ...[...cuts].filter(y => y > top + 1 && y < bottom - 1).sort((a, b) => a - b), bottom];
    // A slice that would show nothing but ground (the room under a button row), or a sliver (a photo's last few px
    // under a button cut out of it), joins the one above it -- the first, the one below. The nav and the footer, the
    // house's own, are one slice each.
    const chrome = /^(nav|footer)\b/i.test(S.name);
    // A button on a picture (a header's, a section drawn over its photo): the section one slice, whole -- a button cut
    // out of a photo is no use downstream (the user, 2026-12-18).
    const onImage = buttons.some(b => overPhoto || others.some(u => u.kind === 'media' && u.y1 > b.y0 + EPS && u.y0 < b.y1 - EPS && u.x1 > b.x0 + EPS && u.x0 < b.x1 - EPS));
    const whole = chrome || onImage;
    if (whole) ys = [top, bottom];
    // (Room with nothing in it goes to the slice beside it that isn't a button's -- a button's strip keeps its 75 px;
    // with only a button's beside it, it stays a slice of its own. A sliver joins whichever is beside it.)
    const shows = (y0: number, y1: number) => content.some(u => u.y1 > y0 + EPS && u.y0 < y1 - EPS);
    const holdsButton = (y0: number, y1: number) => buttons.some(u => u.y1 > y0 + EPS && u.y0 < y1 - EPS);
    for (let i = 0; i < ys.length - 1 && ys.length > 2;) {
      const y0 = ys[i], y1 = ys[i + 1], sliver = y1 - y0 < 24;
      if (shows(y0, y1) && !sliver) { i++; continue; }
      const up = i > 0 && (sliver || !holdsButton(ys[i - 1], y0)), down = i < ys.length - 2 && (sliver || !holdsButton(y1, ys[i + 2]));
      if (up) ys = [...ys.slice(0, i), ...ys.slice(i + 1)];
      else if (down) ys = [...ys.slice(0, i + 1), ...ys.slice(i + 2)];
      else i++;
    }

    for (let i = 0; i < ys.length - 1; i++) {
      const y0 = ys[i], y1 = ys[i + 1];
      const inside = (u: Unit) => u.y1 > y0 + EPS && u.y0 < y1 - EPS;
      const shown = units.filter(u => u.kind !== 'ground' && inside(u)), bs = shown.filter(u => u.kind === 'button');
      const what = whole ? '' : bs.length ? 'buttons' : shown.some(u => u.kind === 'media') || (!shown.length && overPhoto) ? 'photos' : shown.length ? 'header' : 'space';
      // Two buttons side by side and nothing else: a frame each, split at the email's middle where that falls between
      // them (Blake's 600 px frames), else halfway between them.
      const [L, R] = [...bs].sort((a, b) => a.x0 - b.x0);
      const two = !whole && bs.length === 2 && shown.length === 2 && L.x1 <= R.x0 + EPS;
      const mid = S.x + S.width / 2, split = two ? (L.x1 <= mid + EPS && R.x0 >= mid - EPS ? mid : (L.x1 + R.x0) / 2) : 0;
      const frames = two ? [{ x0: S.x, x1: split, label: L.label }, { x0: split, x1: S.x + S.width, label: R.label }]
        : [{ x0: S.x, x1: S.x + S.width, label: bs.length === 1 ? bs[0].label : undefined }];
      for (const f of frames) {
        const n = next++, label = (f.label ?? '').replace(/\s+/g, ' ').trim();
        out.push({ n, parent: S.n, type: 'clip', slice: true, x: r1(f.x0), y: r1(y0), width: r1(f.x1 - f.x0), height: r1(y1 - y0),
          name: `${String(++order).padStart(2, '0')} ${S.name}${what ? ` · ${what}` : ''}${label && !chrome && (!whole || bs.length === 1) ? ` · ${label}` : ''}` } as Layer);
        // What it shows, in the section's own order: the ground and anything a cut crosses, copied and cut by it.
        const frame = new Map<Layer, number>();
        const holder = (k: Layer) => { let at = n;
          for (const a of within.get(k) ?? []) { let c = frame.get(a);
            if (c === undefined) { c = next++; frame.set(a, c); out.push({ ...a, n: c, parent: at, section: undefined, slice: undefined } as Layer); }
            at = c; }
          return at; };
        for (const k of own) {
          const u = unitOf.get(k);
          if (!u || !inside(u) || (two && u.kind === 'button' && !(u.x1 > f.x0 + EPS && u.x0 < f.x1 - EPS))) continue;
          out.push(...copy(subtree(k), holder(k)));
        }
      }
    }
  }
  return out;
}
