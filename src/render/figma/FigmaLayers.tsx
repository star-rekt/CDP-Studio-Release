/** A compiled frame drawn layer for layer, from a full-detail compile
 *  (figma-pull FIGMA_PULL_FULL): fills in order (colour, gradient, cropped
 *  image), vector outlines and strokes, box strokes, clipping, opacity,
 *  blend, blur and shadows, each layer inside its parent so clips and turns
 *  nest as Figma's do.
 *
 *  A template built on it (the template lab generates them) passes `slots`:
 *  for the layers a designer edits -- copy, the photo, brand logos -- an
 *  element of its own, drawn at that layer's box and in its place in the
 *  board's stacking order. Everything else (bands, waves, textures, marks) is
 *  drawn from the board as it is, so a template's own code stays the part
 *  that does something.
 *
 *  `nudges` are per-layer corrections the lab's fix loop found to match
 *  Figma's render (dx/dy px; for text ls: letter spacing px, fs: size
 *  factor, lh: line height px). NudgeOverride lets the lab try one live. */
import { Children, createContext, Fragment, isValidElement, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Editable } from '../../edit/Editable';
import { Media } from '../../edit/Media';
import { CellFit, LogoRoom, SlotLayerId, type Fit, type Room } from '../../edit/cellFit';
import { useEdits, textOf, moveOf, sizeOf as scaleOf, rotOf } from '../../edit/store';
import { CopyBlock, settled } from '../../edit/autoPlace';
import { pending } from '../../edit/cutout';
import { boardFit, measureAndFit } from '../../model/textContracts';
import { stack } from '../../fonts';
import { placeIn, typeOf, shadowFilter, type FigmaLayer, type FigmaLayout, type FigmaPaint } from './layout';
import { CdpMove } from '../templates/cdp-campaigns/Background';
import { TrimCell } from './trim';

/** Figma's auto layout drawn as flow (the user, 2026-12-07; the only way the boards are drawn since 2026-12-10, no
 *  switch): a layer in an auto-layout frame takes its place in a flexbox row or column -- its padding, gap and alignment
 *  -- instead of a fixed spot, so copy that grows pushes what comes after it. Held to the boards by
 *  scripts/check-flow.mjs and check-grow.mjs (scripts/flow-baseline.json). */
const JUSTIFY = { CENTER: 'center', MAX: 'flex-end', SPACE_BETWEEN: 'space-between' } as const;
const ALIGN = { CENTER: 'center', MAX: 'flex-end', BASELINE: 'baseline' } as const;
/** A layer flows when its parent has auto layout, it isn't placed absolutely in it, and the parent is upright
 *  (a turned or mirrored auto-layout frame keeps its children where the board has them). */
const flows = (l: FigmaLayer, parent: FigmaLayer | null): boolean =>
  !!parent?.flow && !l.item?.abs && !parent.turn && !parent.mirror;
/** An auto-layout frame's own box: its children in a row or a column, with its padding and gap; mirrored (a flip of
 *  this frame) by reversing a row, or aligning a column's children to the other side. */
function flowBox(l: FigmaLayer, flipped: boolean, flowing: number): CSSProperties {
  // A column by the template's own spacing: its children's margins place them (spacedCell).
  if (l.flow!.gaps) return { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', boxSizing: 'border-box', padding: 0 };
  const f = l.flow!, [t, r, b, lft] = f.pad, row = f.dir === 'H';
  // Figma centres a lone child in a space-between row; CSS would put it at the start.
  const main = f.main === 'SPACE_BETWEEN' && flowing === 1 ? 'CENTER' : f.main;
  const cross = flipped && !row ? (f.cross === 'MAX' ? undefined : !f.cross ? 'MAX' : f.cross) : f.cross;
  return { display: 'flex', flexDirection: row ? (flipped ? 'row-reverse' : 'row') : 'column', flexWrap: f.wrap !== undefined ? 'wrap' : 'nowrap',
    // Space-between is Figma's auto spacing: its gap setting doesn't apply (CSS would add it, and overflow the row).
    gap: f.wrap !== undefined ? `${f.wrap}px ${main === 'SPACE_BETWEEN' ? 0 : f.gap}px` : main === 'SPACE_BETWEEN' ? 0 : f.gap, boxSizing: 'border-box',
    padding: `${t}px ${flipped ? lft : r}px ${b}px ${flipped ? r : lft}px`,
    justifyContent: main ? JUSTIFY[main] : 'flex-start', alignItems: cross ? ALIGN[cross as keyof typeof ALIGN] : 'flex-start' };
}
/** The flex item a flowing layer sits in: its size along and across the row fixed, hugging what it holds (a text,
 *  an auto-layout frame drawn from the board) or filling the row's room, as Figma sizes it. What the layer draws is
 *  laid over it, every child in the one grid cell. A turned layer takes the room of its upright box. */
/** Whether a band draws one of the frame's top-level layers: one the template cut gave it, or any other lying mostly in
 *  it (half the band's height or the layer's, whichever is less, and more than a sliver) -- a frame the cut gave to the
 *  section below that draws this one's background and photos. What lies outside the band is clipped. */
export function inBand(layout: FigmaLayout, band: Band | null, id: string): boolean {
  if (!band || band.blocks.includes(id)) return true;
  const l = layout.layers[id]; if (!l?.visible) return false;
  const [top, bottom] = extentOf(layout, id);
  const over = Math.min(bottom, band.top + band.height) - Math.max(top, band.top);
  return over > 40 && over >= Math.min(band.height, bottom - top) * 0.5;
}
/** How far down the board a layer draws: its own box, and, where it doesn't clip, its visible children's (a banner frame
 *  whose photos hang up over the header above it). */
const extents = new WeakMap<FigmaLayout, Map<string, [number, number]>>();
function extentOf(layout: FigmaLayout, id: string): [number, number] {
  let m = extents.get(layout);
  if (!m) {
    m = new Map(); extents.set(layout, m);
    const kids = new Map<string, string[]>();
    for (const [k, l] of Object.entries(layout.layers)) if (l.parent) kids.set(l.parent, [...(kids.get(l.parent) ?? []), k]);
    const walk = (k: string): [number, number] => {
      const l = layout.layers[k]; let top = l.y, bottom = l.y + l.h;
      if (!l.clips) for (const c of kids.get(k) ?? []) if (layout.layers[c].visible) { const [t, b] = walk(c); top = Math.min(top, t); bottom = Math.max(bottom, b); }
      m!.set(k, [top, bottom]); return [top, bottom];
    };
    for (const [k, l] of Object.entries(layout.layers)) if (!l.parent) walk(k);
  }
  return m.get(id) ?? [layout.layers[id].y, layout.layers[id].y + layout.layers[id].h];
}

/** A frame whose sections are stacked by its own auto layout (an email, a page), as the blocks a band draws stacked:
 *  each block's room before it (the gap the template leaves, so every block lands where it does), what's left after
 *  the last, and the blocks that keep their place (Figma's absolute ones, turned ones). Null when the frame isn't a
 *  column, or its blocks don't follow one another down it. */
function stackOf(layout: FigmaLayout, band: Band | null, grown = 0) {
  const f = layout.frame.flow;
  if (!f || f.dir !== 'V' || f.wrap !== undefined) return null;
  const roots = Object.entries(layout.layers).filter(([, l]) => !l.parent).map(([id]) => id);
  const top = roots.filter(id => !band || band.blocks.includes(id));
  // (One lying in the band that the cut gave another section keeps its place, behind what flows.)
  const extra = band ? roots.filter(id => !top.includes(id) && inBand(layout, band, id)) : [];
  const flowing = top.filter(id => { const l = layout.layers[id]; return l.visible && !l.item?.abs && !l.turn; });
  if (!flowing.length) return null;
  const from = band?.top ?? 0, to = from + (band?.height ?? layout.size[1]) + grown;
  const before: number[] = [];
  let at = from;
  // Exact, a fraction below zero included: a band's top and height are whole pixels and its blocks aren't (a block at
  // 4507.2 in a band from 4507), so rounding these up would add a fraction a section and drift the page down.
  for (const id of flowing) { const l = layout.layers[id]; if (l.y < at - 1) return null; before.push(l.y - at); at = l.y + l.h; }
  // (A section kept to one rhythm: the cut's own pixel or two above its first block and below its last -- the board's
  // rounding, not its design -- are no room: the first part stands the section's padding from its top.)
  if (band?.rhythm && before[0] <= 2) before[0] = 0;
  // (Those the board stacks below the band's own blocks are drawn first, under them; the rest over them.)
  const first = Math.min(...flowing.map(id => roots.indexOf(id)));
  return { flowing, under: extra.filter(id => roots.indexOf(id) < first), loose: [...extra.filter(id => roots.indexOf(id) >= first), ...top.filter(id => !flowing.includes(id))], before, after: band?.rhythm && to - at <= 2 ? 0 : to - at };
}

/** A child's margins in a column laid out by the template's own spacing: its room before it (and after it, the last),
 *  and its own inset from the column's left (mirrored when the column is flipped). */
function spacedCell(l: FigmaLayer, id: string, holder: FigmaLayer, siblings: string[], flipped: boolean): CSSProperties | undefined {
  const f = holder.flow;
  if (!f?.gaps) return undefined;
  const i = siblings.indexOf(id);
  if (i < 0) return undefined;
  return { marginTop: f.gaps[i] ?? 0, marginLeft: flipped ? holder.x + holder.w - l.x - l.w : l.x - holder.x,
    ...(i === siblings.length - 1 ? { marginBottom: f.tail ?? 0 } : null) };
}

/** The room a hugging text has in flow: where it stands alone -- the only thing in its row or column, up through the
 *  frames that hug round it to the first that doesn't -- that frame's inner width (an LP's page title, made for
 *  "Cardiff", takes "Helly Hansen" at its size). Anything sharing a row (a nav's links, a listing's toolbar, a button's
 *  label in its button) keeps its board box, as before: room it seems to have there can be under something else. */
function hugRoom(layout: FigmaLayout, l: FigmaLayer): number {
  let child = l;
  for (let p = l.parent ? layout.layers[l.parent] : undefined; p?.flow && !p.turn && !p.mirror; p = p.parent ? layout.layers[p.parent] : undefined) {
    const kids = Object.values(layout.layers).filter(x => x.parent === child.parent && x.visible !== false && !x.item?.abs);
    if (kids.length !== 1) return l.w;
    if (p.item?.w === 'HUG') { child = p; continue; }
    const [, r, , lft] = p.flow.pad;
    return Math.max(l.w, l.w + (p.w - r - lft) - child.w);
  }
  return l.w;
}

/** A button alone in its row (an email's closing "Shop All Mountain Hardwear"): it grows round its label, set at the
 *  board's size, up to two-thirds of the frame's width; past that the label is fitted (the user, 2026-12-17: the label
 *  was set at 21px in the board's 439px button). A short label keeps the board's button. Its widest, its sides (the
 *  room round its label) and its label's layer; undefined when it isn't one. */
type Sole = { max: number; sides: number; label: string; centred: boolean };
const soles = new WeakMap<FigmaLayout, Map<string, Sole | null>>();
export function soleButton(layout: FigmaLayout, bid: string | null | undefined): Sole | undefined {
  if (!bid) return undefined;
  const memo = soles.get(layout) ?? new Map<string, Sole | null>(); soles.set(layout, memo);
  if (memo.has(bid)) return memo.get(bid) ?? undefined;
  const kids = (p: string) => Object.entries(layout.layers).filter(([, x]) => x.parent === p && x.visible !== false && !x.item?.abs);
  const b = layout.layers[bid], row = b?.parent ? layout.layers[b.parent] : undefined;
  let sole: Sole | null = null;
  if (b && row && b.flow && row.flow && !b.turn && !row.turn && /button/i.test(b.name ?? '')) {
    const inside = kids(bid);
    if (inside.length === 1 && inside[0][1].type === 'TEXT' && kids(b.parent!).length === 1) {
      const [, r, , lft] = row.flow.pad;
      const max = Math.min(Math.round(layout.size[0] * 2 / 3), row.w - r - lft);
      if (max > b.w) sole = { max, sides: b.w - inside[0][1].w, label: inside[0][0],
        centred: Math.abs((b.x - row.x - lft) - (row.x + row.w - r - b.x - b.w)) < 2 };
    }
  }
  memo.set(bid, sole);
  return sole ?? undefined;
}
/** A sole button's label reports its drawn width to its button's cell (the button itself is drawn in a mover taken
 *  out of flow, so the cell can't size round it). */
const SoleGrow = createContext<((w: number) => void) | null>(null);
/** The cell of a sole button, or of its label: grown round the label (the board's width at least). */
function soleCell(layout: FigmaLayout, id: string, l: FigmaLayer, holder: FigmaLayer | null | undefined, grown?: number): CSSProperties | undefined {
  const asButton = soleButton(layout, id);
  if (asButton) return { width: Math.min(asButton.max, Math.max(l.w, grown ?? l.w)),
    // (Centred in a column that places it by its left edge: centred still as it grows.)
    ...(asButton.centred && holder?.flow?.dir === 'V' ? { marginLeft: 'auto', marginRight: 'auto' } : null) };
  const asLabel = soleButton(layout, l.parent);
  if (asLabel?.label === id) return { width: 'max-content', minWidth: l.w, maxWidth: asLabel.max - asLabel.sides };
  return undefined;
}

/** A frame's sheet height: what its stacked sections take (none set) where it stacks them; otherwise the board's. */
export function useFrameHeight(layout: FigmaLayout, fixed: number): number | undefined {
  const band = useBand(), room = useContext(LogoRoom);
  // (Not stacked: the board's own height, and the room opened under a logo (CellFit's LogoRoom).)
  return stackOf(layout, band) ? undefined : fixed + Object.values(room?.applied ?? {}).reduce((t, r) => t + r.by, 0);
}

/** A cell at least as big as the slot drawn in it (CellFit), on the sides the board fixes. */
function fitCell(s: CSSProperties, fit?: Fit): CSSProperties {
  if (!fit || fit.top !== undefined) return s;
  return { ...s, ...(typeof s.width === 'number' ? { width: Math.max(s.width, fit.w) } : null),
    ...(typeof s.height === 'number' ? { height: Math.max(s.height, fit.h) } : typeof s.minHeight === 'number' ? { minHeight: Math.max(s.minHeight, fit.h) } : null) };
}
function cellStyle(l: FigmaLayer, parent: FigmaLayer, hugs: boolean): CSSProperties {
  const row = parent.flow!.dir === 'H', it = l.item ?? {}, turned = !!l.turn;
  const along = row ? it.w : it.h, across = row ? it.h : it.w;
  // A turned layer is centred in its room, as Figma turns it about its centre: its upright box when fixed, the row's
  // room when it fills.
  // (Its grid track held to the cell's own size: a track sized by the layer's unturned length -- a 115 px line turned
  // upright in a 4 px room -- would centre it 55 px off.)
  const s: CSSProperties = { position: 'relative', flexShrink: 0, display: 'grid', boxSizing: 'border-box',
    ...(turned ? { placeItems: 'center', gridTemplateColumns: '100%', gridTemplateRows: '100%' } : null) };
  // A fixed height is a least for a text (its slot grows it when its words need more room, FigmaText) and for an
  // auto-layout frame drawn from the board (it grows round what it holds): words never spill out of their box.
  const fix = (axis: 'w' | 'h', how?: string) => { if ((how === 'HUG' || (axis === 'h' && l.flow?.exact)) && hugs && !turned) return; if (axis === 'w') s.width = l.w;
    else if (!turned && ((l.type === 'TEXT' && l.text?.resize !== 'TRUNCATE') || (l.flow?.grows && hugs))) s.minHeight = l.h; else s.height = l.h; };
  if (along === 'FILL' || it.grow) { s.flex = '1 1 0'; if (row) s.minWidth = 0; else s.minHeight = 0; }
  else fix(row ? 'w' : 'h', along);
  if (across === 'FILL' || it.stretch) {
    // Stretched across the row -- and never smaller than its own box when what it holds can't size it (a button's
    // mover holds its pill out of flow): Figma sizes a hugging row by such a child's own height.
    s.alignSelf = 'stretch';
    if (!hugs || turned) { if (row) s.minHeight = l.h; else s.minWidth = l.w; }
  } else fix(row ? 'h' : 'w', across);
  return s;
}

export type Nudge = { dx?: number; dy?: number; ls?: number; fs?: number; lh?: number };
/** A slot: what to draw for a layer, given its placed box (its parent's px,
 *  turn and nudge included), its nudge, and `board()` -- the layer drawn as
 *  the board has it (a brand slot shows the board's logo until the brief
 *  names a brand). */
export type Slot = (l: FigmaLayer, box: CSSProperties & { width: number; height: number }, nudge: Nudge,
  board: (how?: { bare?: boolean }) => ReactNode) => ReactNode;
/** Nudges tried live (the lab's fix loop), over a template's own. */
export const NudgeOverride = createContext<Record<string, Nudge> | null>(null);
/** A strip of a compiled board -- one of an email's sections (designs.ts):
 *  only its top-level blocks are drawn, from its top, at its height. */
export type Band = { top: number; height: number; blocks: string[]; name?: string;
  /** The layer saying the section's title, and words to say there instead (a brief's header). */
  title?: string; heading?: string;
  /** Its style, where the email shows it more than once (three product rows of one style): its lines are set at one
   *  size across them -- the smallest any of them is fitted to (the user, 2026-12-17: titles at 60, 52 and 70px in
   *  one email read as three designs). */
  siblings?: string;
  /** A product row's layers set in the house's row styles (rowRestyle, understand.ts): its title, body and button labels. */
  restyle?: RowRestyle;
  /** A header that draws no button: one drawn on it (the user, 2026-12-18) -- the section's id, its words. */
  heroCta?: { id: string; words: string };
  /** Button labels to take out, with their buttons (a copy section's: no button under the header's own). */
  drop?: string[];
  /** Board layers the design has taken out (REMOVED_SLOTS): not drawn, and no room kept for them. */
  hide?: string[];
  /** A header's button labels: each button set in a row of its own, to grow round its words (soleButton). */
  grow?: string[];
  /** A section whose parts sit closer (every one but the header, nav and footer): its room capped. */
  tight?: boolean;
  /** A section the 30 px rhythm holds in (not a header, nav, footer or notes). */
  rhythm?: boolean };
export const FigmaBand = createContext<Band | null>(null);
/** Type set over a board's own, by layer (a PLP card's header and subhead at Blake Hedges's mock sizes): drawn so, and
 *  exported so. */
export const BoardType = createContext<Record<string, Partial<NonNullable<FigmaLayer['text']>>> | null>(null);
/** A board's spacing set by hand, by layer (cdp-campaigns/spacing.ts): a frame's padding, a column's room before each
 *  part and after the last, a height, a move down of a layer and all it holds. */
export const BoardSpacing = createContext<Record<string, { pad?: [number, number, number, number]; gaps?: number[]; tail?: number; h?: number; dx?: number; dy?: number }> | null>(null);

/** A product row's title, body and button labels, by board layer, to set in Blake Hedges's row styles (BC26_0516
 *  Figma, his section 46:5123 and CTA frames; the user, 2026-12-18: every product row design). */
export type RowRestyle = { title: string[]; body: string[]; labels: string[] };
const restyled = new WeakMap<FigmaLayout, Map<string, { layout: FigmaLayout; ids: Set<string>; less: number }>>();
/** The board with a product row in those styles: the title Tiempos Headline 600 70/80 #222222, the body Flama 600
 *  50/60; each button 500 x 114 in #121212 (the board's texture left off), its label Blake's 342 px box 79 px in,
 *  white Flama Condensed 700 50, tracked 3, in capitals -- a text link (designs 6 and 7: words, an underline, an arrow)
 *  made a button the same, its underline and arrow out. Each button keeps its centre. The layers changed are returned
 *  too: the lab's nudges for the board's own type don't apply to them. */
function patchBand(layout: FigmaLayout, band: Band): { layout: FigmaLayout; ids: Set<string>; less: number } {
  const r: RowRestyle = band.restyle ?? { title: [], body: [], labels: [] };
  const key = JSON.stringify([band.restyle, band.heroCta?.words, band.drop, band.hide, band.grow, band.tight, band.blocks]), memo = restyled.get(layout) ?? new Map(); restyled.set(layout, memo);
  const hit = memo.get(key); if (hit) return hit;
  const L = { ...layout.layers }, ids = new Set<string>();
  // A button's own box: the painted shape round its label, not much bigger than it (a pill -- as understand.ts tells a
  // button). (Not a painted row further up: design 7's white row is no button.)
  const pillOf = (id: string) => {
    const lab = L[id];
    for (let u: string | null = lab?.parent ?? null, n = 0; u && L[u] && n < 3; u = L[u].parent, n++) {
      const c = L[u];
      if ((c.paints?.length || c.fill) && c.h <= lab.h * 3.5 && c.w <= layout.size[0] * 0.75 && c.x <= lab.x + 1 && c.x + c.w >= lab.x + lab.w - 1) return u;
    }
    return undefined;
  };
  // A slot the design has taken out, in a column placed on its own in a section with no auto layout (design 4's header:
  // the copy under the photo cards): what is left of that column stacks as the board does without it -- under the picture
  // above it, the column's own gap between them (the board's, where its column already cleared the picture), what is left
  // of the column, then the board's room under the column to the section's end. The section takes that height: no room
  // kept where the slot was, and what is left never sits over the picture. (Only where the column is the section's last
  // part, besides what spans the whole section -- else the column just closes up round the slot.)
  const closeUp = (id: string) => {
    const gone = L[id], col = gone.parent ? L[gone.parent] : undefined;
    if (!col?.flow || col.flow.dir !== 'V') return;
    let top = gone.parent!;
    while (L[top].parent && L[L[top].parent!]?.flow) top = L[top].parent!;
    const blockId = L[top].parent, block = blockId ? L[blockId] : undefined;
    if (!blockId || !block || !band.blocks.includes(blockId) || block.flow) return;
    const T = L[top], end = block.y + block.h;
    const under = (k: string): string[] => Object.entries(L).filter(([, x]) => x.parent === k).flatMap(([c]) => [c, ...under(c)]);
    const inside = under(top), spans = (x: FigmaLayer) => x.y <= block.y + 0.5 && x.y + x.h >= end - 0.5;
    const sibs = Object.entries(L).filter(([k, x]) => x.parent === blockId && k !== top && x.visible && !spans(x)).map(([, x]) => x);
    const shown = inside.map(k => L[k]).filter(x => x.visible);
    if (!shown.length || sibs.some(x => x.y >= T.y - 0.5)) return;
    const removed = gone.h + col.flow.gap, foot = Math.max(...shown.map(x => x.y + x.h)), room = end - foot, content = foot - T.y - removed;
    const pics = sibs.filter(x => x.x < T.x + T.w && x.x + x.w > T.x), above = pics.length ? Math.max(...pics.map(x => x.y + x.h)) : undefined;
    const y = above === undefined ? T.y : above + Math.max(col.flow.gap, T.y - above), dy = y - T.y, grow = y + content + room - end;
    // The column and what's in it moved to its place (what was below the slot up by the slot's room too); the frames
    // round the slot smaller by it.
    for (const k of inside) { const x = L[k]; L[k] = { ...x, y: x.y + dy - (x.y >= gone.y + gone.h - 0.5 ? removed : 0) }; ids.add(k); }
    for (let u = gone.parent!; ; u = L[u].parent!) { L[u] = { ...L[u], h: Math.max(u === top ? content : 0, L[u].h - removed) }; ids.add(u); if (u === top) break; }
    L[top] = { ...L[top], y };
    // The section ends the board's room under the column; what spans the section ends with it.
    for (const k of [blockId, ...under(blockId)]) { const x = L[k]; if (!inside.includes(k) && k !== top && x.visible && spans(x)) { L[k] = { ...x, h: x.h + grow }; ids.add(k); } }
  };
  // A copy section's buttons out, with the row that held only them: what follows closes up.
  for (const id of band.hide ?? []) if (L[id]) { L[id] = { ...L[id], visible: false }; ids.add(id); closeUp(id); }
  for (const id of band.drop ?? []) {
    const lab = L[id]; if (!lab) continue;
    const box = pillOf(id) ?? lab.parent ?? id;
    L[box] = { ...L[box], visible: false }; L[id] = { ...lab, visible: false }; ids.add(box); ids.add(id);
    let gone = box, up = L[box].parent;
    if (up && !band.blocks.includes(up) && Object.values(L).every(x => x.parent !== up || !x.visible)) { L[up] = { ...L[up], visible: false }; gone = up; up = L[up].parent; }
    // The frames it was in give up its room, up to the section's block, as Figma's auto layout closes up round a hidden
    // layer: a column by its height (and its gap), a row to its tallest left. (A block drawn by a slot keeps its board
    // size otherwise.)
    // (The last part of its column gone, the column keeps 40 px under what's left: words never run into the next section.)
    const h = L[gone].h;
    let kept = false;
    for (let u = up, last = gone; u && L[u]; last = u, u = L[u].parent) {
      const f = L[u];
      // (Where the template's spacing is set by hand -- spacing.ts -- its own padding stands.)
      const wasLast = band.tight && !kept && f.flow?.dir === 'V' && !Object.entries(L).some(([k, x]) => x.parent === u && x.visible && x.y > L[last].y);
      if (f.flow?.dir === 'V' && wasLast) { kept = true;
        L[u] = { ...f, h: Math.max(0, f.h - h - (f.flow.gap ?? 0) + Math.max(0, 40 - f.flow.pad[2])), flow: { ...f.flow, pad: [f.flow.pad[0], f.flow.pad[1], Math.max(f.flow.pad[2], 40), f.flow.pad[3]],
          ...(f.flow.gaps ? { tail: Math.max(f.flow.tail ?? 0, 40) } : null) } }; }
      else if (f.flow?.dir === 'V') L[u] = { ...f, h: Math.max(0, f.h - h - (f.flow.gap ?? 0)) };
      else if (f.flow?.dir === 'H') L[u] = { ...f, h: Math.max(...Object.values(L).filter(x => x.parent === u && x.visible).map(x => x.h), 0) + f.flow.pad[0] + f.flow.pad[2] };
      ids.add(u);
      if (band.blocks.includes(u) || !f.flow) break;
      void last;
    }
  }
  // A header's own buttons grow round their words ("Shop <brand>", the user, 2026-12-18) as a button alone in its row
  // does (soleButton): each set in a row of its own across its frame, in the button's place -- in its frame's flow, in
  // its order -- the button centred in it.
  for (const id of band.grow ?? []) {
    const bid = pillOf(id), b = bid ? L[bid] : undefined, P = b?.parent ? L[b.parent] : undefined;
    if (!bid || !b || !P || !b.flow) continue;
    const row = `${bid}~row`, x = P.flow ? P.x + P.flow.pad[3] : P.x, w = P.flow ? P.w - P.flow.pad[1] - P.flow.pad[3] : P.w;
    const at = Object.keys(L).indexOf(bid), keys = Object.keys(L);
    const made: FigmaLayer = { name: 'CTA', type: 'FRAME', parent: b.parent, visible: true, x, y: b.y, w, h: b.h,
      flow: { dir: 'H', pad: [0, 0, 0, 0], gap: 0, main: 'CENTER', grows: true, exact: true }, ...(b.item ? { item: b.item } : null) };
    const next = Object.fromEntries([...keys.slice(0, at).map(k => [k, L[k]]), [row, made], ...keys.slice(at).map(k => [k, L[k]])]) as typeof L;
    next[bid] = { ...b, parent: row, item: undefined };
    for (const k of Object.keys(L)) delete L[k];
    Object.assign(L, next);
    ids.add(bid); ids.add(row);
  }
  // The header's button, where its design draws none: white, 500 x 114, its words Flama Condensed 700 50 in capitals
  // (the house's hero button, designs 2, 4, 7). In a header laid out as a column (design 1's line and logo over its
  // photo) it's the column's last item, 40 px under the one before, and the header grows round it; on a header that's
  // its photo alone (design 5), over the photo, 75 px off its foot.
  if (band.heroCta) {
    const blocks = band.blocks.map(b => L[b]).filter(Boolean);
    const col = band.blocks.find(b => L[b]?.flow?.dir === 'V' && L[b].w >= layout.size[0] * 0.9);
    const host = col ?? band.blocks.slice().sort((a, b) => L[b].w * L[b].h - L[a].w * L[a].h)[0];
    if (host && blocks.length) {
      const H = L[host], inside = Object.values(L).filter(x => x.parent === host && x.visible);
      const y = col ? Math.max(H.y, ...inside.map(x => x.y + x.h)) + 40 : H.y + H.h - 75 - 114, x = H.x + (H.w - 500) / 2;
      // (In a row of its own across the header: a button alone in its row grows round its words, as the email's do --
      // soleButton -- to two-thirds of the email's width, past that its words fitted.)
      L['hero-cta-row'] = { name: 'CTA', type: 'FRAME', parent: host, visible: true, x: H.x, y, w: H.w, h: 114,
        flow: { dir: 'H', pad: [0, 0, 0, 0], gap: 0, main: 'CENTER', grows: true, exact: true } };
      L['hero-cta'] = { name: 'Button', type: 'FRAME', parent: 'hero-cta-row', visible: true, x, y, w: 500, h: 114, paints: [{ type: 'SOLID', color: '#FFFFFF' }], fill: '#FFFFFF',
        flow: { dir: 'V', pad: [0, 0, 0, 0], gap: 0, gaps: [32], tail: 32, grows: true, exact: true } };
      L['hero-cta~label'] = { name: 'Label', type: 'TEXT', parent: 'hero-cta', visible: true, x: x + 79, y: y + 32, w: 342, h: 50, paints: [{ type: 'SOLID', color: '#121212' }],
        text: { chars: band.heroCta.words, family: 'Flama Condensed', weight: 700, size: 50, lineHeight: 50, letterSpacing: 3, align: 'CENTER', valign: 'TOP',
          resize: 'NONE', trim: false, case: 'UPPER' } } as FigmaLayer;
      if (col && H.flow?.gaps) L[host] = { ...H, flow: { ...H.flow, gaps: [...H.flow.gaps, 40] } };
    }
  }
  const solid = (color: string): FigmaPaint[] => [{ type: 'SOLID', color }];
  const type = (id: string, t: Partial<NonNullable<FigmaLayer['text']>>, colour?: string) => {
    const l = L[id]; if (!l?.text) return;
    // (Its box as many lines tall at the new line as it held at the board's: a body set 50/60 where the board set
    // 54/67.5 would otherwise keep the board's height, room under its words. In flow, the room of the lines it really has,
    // drawn at whatever size they're fitted to: a row's gaps follow its words, not the board's two lines.)
    const lines = Math.max(1, Math.round(l.h / (l.text.lineHeight || l.text.size * 1.2)));
    const flowing = !!l.parent && !!L[l.parent]?.flow && !l.item?.abs;
    const h = flowing && t.lineHeight ? 0 : t.lineHeight ? lines * t.lineHeight : l.h;
    L[id] = { ...l, h, text: { ...l.text, ...t, italic: false }, ...(colour ? { paints: solid(colour), fill: colour } : null) }; ids.add(id);
  };
  for (const id of r.title) type(id, { family: 'Tiempos Headline', weight: 600, size: 70, lineHeight: 80, letterSpacing: 0 }, '#222222');
  for (const id of r.body) type(id, { family: 'Flama', weight: 600, size: 50, lineHeight: 60, letterSpacing: 0 });
  for (const id of r.labels) {
    const lab = L[id]; if (!lab?.text || !lab.parent) continue;
    // Its button: the painted shape round it, not much bigger than it (a pill -- as understand.ts tells a button), else
    // the frame it sits in (a text link's). (Not a painted row further up: design 7's white row is no button.)
    let painted: string | undefined;
    for (let u: string | null = lab.parent, n = 0; u && L[u] && n < 3; u = L[u].parent, n++) {
      const c = L[u];
      if ((c.paints?.length || c.fill) && c.h <= lab.h * 3.5 && c.w <= layout.size[0] * 0.75 && c.x <= lab.x + 1 && c.x + c.w >= lab.x + lab.w - 1) { painted = u; break; }
    }
    const bid = painted ?? lab.parent, box = L[bid];
    if (!painted) for (const [k, x] of Object.entries(L))
      if (k !== id && (x.parent === bid || (x.parent === box.parent && k !== bid && x.type === 'VECTOR'))) L[k] = { ...x, visible: false };
    const x = box.x + (box.w - 500) / 2;
    // (A text link's button sits in the middle of the room the link had -- its first frame up tall enough -- not on the
    // picture above it.)
    let room: FigmaLayer | undefined = painted ? undefined : box;
    while (room && room.h < 114 && room.parent) room = L[room.parent];
    const y = room && room.h >= 114 ? room.y + (room.h - 114) / 2 : box.y;
    L[bid] = { ...box, x, y, w: 500, h: 114, paints: solid('#121212'), fill: '#121212', images: undefined, image: undefined,
      ...(painted ? null : { flow: undefined, item: undefined }) };
    L[id] = { ...lab, x: x + 79, y: y + 32, w: 342, h: 50, paints: solid('#FFFFFF'), fill: '#FFFFFF',
      text: { ...lab.text, family: 'Flama Condensed', weight: 700, size: 50, lineHeight: 50, letterSpacing: 3, case: 'UPPER', align: 'CENTER',
        italic: false, resize: lab.text.resize === 'WIDTH_AND_HEIGHT' ? 'NONE' : lab.text.resize } };
    ids.add(id); ids.add(bid);
  }
  // One spacing for every section's parts (the user, 2026-12-18: the app's sections ran looser than the designer's --
  // 75 px round a header, 92 each side of a row's swatches; "generalized", every part kept): in each frame laid out in
  // flow, the room above, below and between its parts at most 40 px, and a band centred round what it holds (a row's
  // swatches) that holding it with 40 px above and below. A frame over a picture keeps its room: there it places words
  // on the picture.
  if (band.tight) {
    const MAX = 40;
    const under = (id: string): string[] => Object.entries(L).filter(([, x]) => x.parent === id).flatMap(([k]) => [k, ...under(k)]);
    const onPicture = (x: FigmaLayer) => !!x.image || !!x.images?.length || !!x.paints?.some(p => p.type === 'IMAGE');
    for (const k of band.blocks.flatMap(b => [b, ...under(b)])) {
      const f = L[k]; if (!f?.visible || !f.flow || onPicture(f)) continue;
      const [t, r2, b2, l2] = f.flow.pad, cap = (v: number) => Math.min(v, MAX);
      const flow = { ...f.flow, pad: [cap(t), r2, cap(b2), l2] as [number, number, number, number],
        ...(f.flow.dir === 'V' ? { gap: cap(f.flow.gap), ...(f.flow.gaps ? { gaps: f.flow.gaps.map(cap) } : null),
          ...(f.flow.tail !== undefined ? { tail: cap(f.flow.tail) } : null) } : null) };
      let h = f.h;
      const kids = Object.values(L).filter(x => x.parent === k && x.visible);
      if (f.flow.dir === 'H' && f.flow.cross === 'CENTER' && kids.length) { const tall = Math.max(...kids.map(x => x.h)); if (h > tall + 2 * MAX) h = tall + 2 * MAX; }
      L[k] = { ...f, h, flow }; ids.add(k);
    }
  }
  // (What the section's own blocks gave up: its room below them doesn't take it back -- the section closes up.)
  const less = band.blocks.reduce((t, b) => t + Math.max(0, (layout.layers[b]?.h ?? 0) - (L[b]?.h ?? 0)), 0);
  const out = { layout: { ...layout, layers: L }, ids, less };
  memo.set(key, out);
  return out;
}

/** The sizes the lines of an email's repeated sections are fitted to, by style and layer, by section: each reports its
 *  own, each is set at the smallest. `v` changes when one does, so the others draw again. */
export type SiblingSizes = { sizes: Map<string, Map<string, number>>; v: number; changed: () => void };
export const SiblingFit = createContext<SiblingSizes | null>(null);

/** A frame drawn mirrored left to right at one level (the user, 2026-11-12: "image left or right"): the
 *  direct children of this layer -- or of the frame itself, 'frame' -- swap sides across its width,
 *  each still laid out inside as the board has it (the picture and the copy trade places, the copy's
 *  own lines don't). */
export const FlipCtx = createContext<string | undefined>(undefined);
export const useBand = () => useContext(FigmaBand);

const blendOf = (b?: string) => b ? b.toLowerCase().replace(/_/g, '-') as CSSProperties['mixBlendMode'] : undefined;
/** An image fill's CSS size: a tile at its scale of the image's own size. */
const sizeOf = (p: Extract<FigmaPaint, { type: 'IMAGE' }>, layout: FigmaLayout) => {
  const a = layout.assets?.[p.ref];
  return p.mode === 'TILE' ? a ? `${a.w * (p.scale ?? 1)}px ${a.h * (p.scale ?? 1)}px` : 'auto'
    : p.mode === 'FIT' ? 'contain' : p.mode === 'STRETCH' ? '100% 100%' : 'cover';
};

/** One fill as a full-size layer of its box. */
export function Paint({ p, layout, w, h }: { p: FigmaPaint; layout: FigmaLayout; w: number; h: number }) {
  const base: CSSProperties = { position: 'absolute', inset: 0, mixBlendMode: blendOf(p.blend), pointerEvents: 'none' };
  if (p.type === 'SOLID') return <div style={{ ...base, background: p.color }} />;
  if (p.type === 'GRADIENT') return <div style={{ ...base, background: p.css }} />;
  const src = layout.assets?.[p.ref]?.src;
  if (!src) return null;
  if (p.crop) {
    // imageTransform maps the box (0..1) onto the image (0..1) -- scale, turn
    // and offset. Its inverse carries a box-size element showing the whole
    // image to where the image sits, as a CSS matrix in px.
    const [[a, b, tx], [c, d, ty]] = p.crop, det = a * d - b * c;
    const m00 = d / det, m01 = -b / det, m10 = -c / det, m11 = a / det;
    const m02 = -(m00 * tx + m01 * ty), m12 = -(m10 * tx + m11 * ty);
    return <div style={{ ...base, overflow: 'hidden', opacity: p.opacity }}>
      {/* (In the box's own terms -- its offset a share of its size -- so a box grown past the board's, a button round
          longer words, carries its fill across all of it; at the board's size, the same px as before.) */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', transformOrigin: '0 0',
        transform: `translate(${m02 * 100}%, ${m12 * 100}%) matrix(${m00}, ${m10 * h / w}, ${m01 * w / h}, ${m11}, 0, 0)`,
        backgroundImage: `url(${src})`, backgroundSize: '100% 100%' }} />
    </div>;
  }
  return <div style={{ ...base, opacity: p.opacity, backgroundImage: `url(${src})`, backgroundSize: sizeOf(p, layout),
    backgroundPosition: p.mode === 'TILE' ? '0 0' : 'center', backgroundRepeat: p.mode === 'TILE' ? 'repeat' : 'no-repeat' }} />;
}

/** The type of a text layer, as the board sets it (with its nudge). */
export function textLook(l: FigmaLayer, fontSize: number | undefined, nudge: Nudge, width: number): CSSProperties {
  const t = l.text!, size = (fontSize ?? t.size) * (1 + (nudge.fs ?? 0)), k = size / t.size;
  const wraps = t.resize !== 'WIDTH_AND_HEIGHT';
  // Its colour is its topmost solid fill: a text can carry several (white
  // under black, say), and Figma shows the top one.
  const top = l.paints?.filter((p): p is Extract<FigmaPaint, { type: 'SOLID' }> => p.type === 'SOLID').at(-1)?.color;
  return { ...typeOf(l, size), ...(top ? { color: top } : null), width: wraps ? width : undefined, whiteSpace: wraps ? 'pre-wrap' : 'pre',
    letterSpacing: t.letterSpacing * k + (nudge.ls ?? 0), lineHeight: `${t.lineHeight * k + (nudge.lh ?? 0)}px`,
    textTransform: t.case === 'UPPER' ? 'uppercase' : t.case === 'LOWER' ? 'lowercase' : t.case === 'TITLE' ? 'capitalize' : undefined,
    textDecoration: t.decoration === 'UNDERLINE' ? 'underline' : t.decoration === 'STRIKETHROUGH' ? 'line-through' : undefined,
    fontStyle: t.italic ? 'italic' : undefined,
    alignSelf: t.align === 'CENTER' ? 'center' : t.align === 'RIGHT' ? 'flex-end' : 'flex-start' };
}

/** The lab's corrections on a text's box, for the Figma export to take back
 *  off: they match the browser's type to Figma's render, and Figma itself
 *  wants the board's own numbers. */
const nudgeOf = (n: Nudge) => Object.keys(n).length ? { 'data-nudge': JSON.stringify(n) } : null;

/** The box a text layer is set in: its vertical alignment. */
const textBox = (l: FigmaLayer, box: CSSProperties): CSSProperties => ({ ...box, display: 'flex', flexDirection: 'column',
  justifyContent: l.text!.valign === 'CENTER' ? 'center' : l.text!.valign === 'BOTTOM' ? 'flex-end' : 'flex-start',
  pointerEvents: 'none' });

/** A text's image fills (a grain laid over its colour): each a copy of the
 *  run over it, the image clipped to its letters, in the fill's opacity and
 *  blend -- so the copy under it stays live, editable text. */
function Grain({ l, layout, look, children }: { l: FigmaLayer; layout: FigmaLayout; look: CSSProperties; children: ReactNode }) {
  return <>{(l.paints ?? []).map((p, i) => {
    const src = p.type === 'IMAGE' && layout.assets?.[p.ref]?.src;
    if (p.type !== 'IMAGE' || !src) return null;
    return <div key={i} aria-hidden data-export="skip" style={{ ...look, position: 'absolute', left: 0, top: 0, color: 'transparent',
      WebkitTextStroke: undefined, paintOrder: undefined, pointerEvents: 'none', opacity: p.opacity, mixBlendMode: blendOf(p.blend),
      backgroundImage: `url(${src})`, WebkitBackgroundClip: 'text', backgroundClip: 'text',
      backgroundRepeat: p.mode === 'TILE' ? 'repeat' : 'no-repeat', backgroundPosition: p.mode === 'TILE' ? '0 0' : 'center',
      backgroundSize: sizeOf(p, layout) }}>{children}</div>;
  })}</>;
}
/** A run with its grain over it (when its layer has one). */
const grained = (l: FigmaLayer, layout: FigmaLayout, look: CSSProperties, run: ReactNode, letters: ReactNode) =>
  l.paints?.some(p => p.type === 'IMAGE')
    ? <div style={{ position: 'relative', alignSelf: look.alignSelf }}>{run}<Grain l={l} layout={layout} look={look}>{letters}</Grain></div>
    : run;

/** A board text a designer edits, set exactly as the board sets it: its
 *  contract from the board layer (boardFit), the brief's copy or the
 *  board's own. A run styled apart on the board (a bold code word) is its
 *  own field, keeping that style -- an editable field is plain text. */
/** Fitted again once the page's fonts are in: a fit measures its words in the board's font, and measured before that
 *  font arrives it measured a stand-in (a label set at 15 px on one load, 14 on the next). */
function useFontsIn() {
  const [, bump] = useState(0);
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return;
    let live = true;
    const again = () => { if (live) bump(n => n + 1); };
    document.fonts.addEventListener('loadingdone', again);
    void document.fonts.ready.then(again);
    return () => { live = false; document.fonts.removeEventListener('loadingdone', again); };
  }, []);
}

/** The board a band draws, patched (patchBand), for the slots that name the board itself: a slot's text reads the
 *  patched one (a header button in its own row knows it's alone there). */
const BoardPatch = createContext<{ board: FigmaLayout; layout: FigmaLayout } | null>(null);
export function FigmaText({ l, box, nudge, id, text, contract, layout: given }: { l: FigmaLayer; box: CSSProperties & { width: number };
  nudge: Nudge; id: string; text: string; contract: string; layout: FigmaLayout }) {
  // (The same board, however the frame passes it: some frames draw a copy -- their own photo taken out -- and hand
  // their slots the original.)
  const patch = useContext(BoardPatch), same = !!patch && (patch.board === given || (patch.board.source?.node === given.source?.node && patch.board.source?.file === given.source?.file));
  const layout = useMemo(() => same ? { ...given, layers: { ...given.layers, ...patch!.layout.layers } } : given, [same, given, patch]);
  const { edits } = useEdits();
  useFontsIn();
  const band = useBand(), siblings = useContext(SiblingFit), grow = useContext(SoleGrow), spaced = useContext(BoardSpacing);
  // (This line's place among its section's repeats, and the size it's fitted to on its own: reported after drawing.)
  // (A product row's title: one group across the whole email, whatever row design it sits in -- its rows' titles are one size.)
  const rowTitle = !!band?.restyle?.title.some(k => layout.layers[k] === l);
  const group = siblings && rowTitle ? 'row-title' : band?.siblings && siblings ? `${band.siblings}|${l.x}:${l.y}:${l.w}` : undefined, own = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!group || !siblings || own.current === undefined) return;
    const m = siblings.sizes.get(group) ?? new Map<string, number>();
    siblings.sizes.set(group, m);
    if (m.get(id) !== own.current) { m.set(id, own.current); siblings.changed(); }
  });
  // (Gone -- the section removed, restyled or the line retyped elsewhere: its size no longer counts. Only then: the store
  // itself is the same one through every redraw.)
  const store = useRef(siblings); store.current = siblings;
  useEffect(() => () => { const x = store.current; if (group && x?.sizes.get(group)?.delete(id)) x.changed(); }, [group, id]);
  // Body copy's lines as drawn (Backcountry's copy style guide, Promo Email: centred unless it runs past 6 lines, then
  // left-aligned) -- measured, as the browser broke them; the alignment doesn't move a break.
  const drawn = useRef<HTMLDivElement>(null), [pastSix, setPastSix] = useState(false);
  // (A sole button's label: its drawn width, its sides round it, is its button's -- reported to the button's cell.)
  const soleOf = soleButton(layout, l.parent), isLabel = !!soleOf && layout.layers[soleOf.label] === l;
  useLayoutEffect(() => { if (isLabel && grow && drawn.current) grow(Math.ceil(drawn.current.offsetWidth + soleOf!.sides)); });
  useLayoutEffect(() => {
    const e = drawn.current?.querySelector<HTMLElement>('.ed'); if (!e) return;
    const lh = parseFloat(getComputedStyle(e).lineHeight), past = !!lh && Math.round(e.offsetHeight / lh) > 6;
    if (past !== pastSix) setPastSix(past);
  });
  if (band?.heading && band.title && layout.layers[band.title] === l) text = band.heading;
  const t = l.text!, board = t.chars.replace(/\u2028/g, '\n');
  text = text.replace(/\u2028/g, '\n');
  // Runs only while the copy is the board's own: another line has no runs to keep.
  const runs = text === board && t.runs?.length ? t.runs : undefined;
  if (!runs) {
    // Each line fitted on its own (a two-line board run, "EXTRA⏎20% OFF"); the run takes the smallest.
    // A paragraph (a fixed-width box the board's own copy wraps in) wraps at
    // the board's size instead: fitted as one line, a sentence shrank to 40%.
    const live = textOf(edits, id, text);
    // In flow (auto layout), new words grow the box the way Figma's auto-resize does -- a wrapping text down, a
    // hugging one both ways -- and push what follows; the board's own words keep the board's box.
    // A box Figma keeps a fixed height (a product name set in two lines' room) holds at least that room and grows down
    // past it rather than letting the words spill over what follows: fixed text boxes are what make copy overlap.
    // (A hugging box grown for its words is fitted to the room its row gives it, not to the board's box: Figma grows the
    // box. A label alone in a wide row -- an LP's page title made for "Cardiff" -- takes "Helly Hansen" at its size; a
    // button's label, whose room is its button, stays as it was.)
    let room = l.w;
    // A product row's title (restyled to the house's 70/80): never set below 80% of its size, and by the body's, wrapping
    // to a second line rather than shrinking past that (the team's copy-fit rule: never cut a headline).
    // (Only where its box grows with its lines, in flow: a title placed by hand over a card has no room for a second line,
    // so it keeps to its one line, fitted as before.)
    const floor = rowTitle && box.position === 'relative' ? Math.max(Math.round(t.size * 0.8), 50) : 0;
    if (box.position === 'relative' && (live.trim() !== board.trim() || rowTitle || (spaced && band?.rhythm))) {
      if (t.resize === 'WIDTH_AND_HEIGHT') { box = { ...box, width: undefined as unknown as number, height: undefined as unknown as number }; room = hugRoom(layout, l); }
      else if (t.resize === 'HEIGHT') box = { ...box, height: undefined as unknown as number };
      // (In a board whose spacing is set by hand (spacing.ts) a box takes the room of the lines it really has: the board's
      // taller box would leave blank room the rhythm doesn't count.)
      else if (t.resize !== 'TRUNCATE') box = { ...box, height: undefined as unknown as number, minHeight: spaced || rowTitle ? undefined : l.h };
    }
    // The label of a button alone in its row: the button grows round it (soleButton) -- its room the button's widest.
    const sole = soleButton(layout, l.parent), label = !!sole && layout.layers[sole.label] === l && box.position === 'relative';
    if (label) { room = sole!.max - sole!.sides;
      box = { ...box, width: 'max-content' as unknown as number, minWidth: l.w, maxWidth: room, height: undefined as unknown as number }; }
    const paragraph = t.resize !== undefined && t.resize !== 'WIDTH_AND_HEIGHT' && l.h > t.lineHeight * 1.5;
    const byBoard = live.split('\n').map(line => boardFit(line, contract, l, room)).reduce((a, b) => b.fontSize < a.fontSize ? b : a);
    // (A growing label is measured in its own face, as set -- the board box's usual character width over-counts a
    // condensed face and would shrink it with room to spare. A hair under its room for letter spacing.)
    const said = (x: string) => t.case === 'UPPER' ? x.toUpperCase() : x;
    const fitted = label && t.family && t.weight ? { ...byBoard, fontSize: Math.min(...live.split('\n').map(line => measureAndFit(said(line.trimEnd()),
      { family: stack(t.family), weight: t.weight }, { widthBudget: room * 0.97, fontMax: t.size, fontMin: Math.round(t.size * 0.4) }))) } : byBoard;
    const fit0 = paragraph ? { ...fitted, fontSize: t.size } : fitted;
    const alone = fit0.fontSize < floor ? { ...fit0, fontSize: floor } : fit0;
    // Repeated sections' lines: at the smallest size any of them is fitted to (a paragraph wraps at the board's size,
    // the same in each already -- a product row's title counts either way, so its rows' titles match).
    own.current = alone.fontSize;
    const least = group && (!paragraph || rowTitle) ? Math.max(floor, Math.min(alone.fontSize, ...(siblings!.sizes.get(group)?.values() ?? []))) : alone.fontSize;
    const fit = least < alone.fontSize ? { ...alone, fontSize: least } : alone;
    const look = textLook(l, fit.fontSize, nudge, box.width);
    if (floor) Object.assign(look, { whiteSpace: 'pre-wrap', maxWidth: room });
    if (label) Object.assign(look, { width: undefined, whiteSpace: 'pre' });
    // Figma's truncate: a box set to truncate keeps its lines and ends the last with "…" (a product tile's name), never
    // spilling out of it.
    if (t.resize === 'TRUNCATE') {
      const lines = Math.max(1, Math.round(l.h / (t.lineHeight || l.h)));
      Object.assign(look, lines === 1 ? { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: box.width }
        : { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflow: 'hidden' });
    }
    // A paragraph in the email's content (not its nav, footer or subject band) is its body copy, named so in the Copy panel.
    const kind = (band as { kind?: string } | null)?.kind;
    const body = paragraph && !['nav', 'footer', 'notes'].includes(kind ?? '');
    // Backcountry's copy style guide (Promo Email): body copy is centred unless it runs past 6 lines, then left-aligned.
    // (An email's section only -- a band with a kind; the export takes the alignment as drawn.)
    if (body && kind && t.align === 'CENTER' && pastSix) look.textAlign = 'left';
    // data-wraps: a text the board sets on more than one line, which grows down with longer words (check-grow holds flow to it).
    return <div ref={drawn} style={textBox(l, box)} {...nudgeOf(nudge)} data-role={body ? 'body' : contract.replace(/^lab\./, '')} data-wraps={paragraph ? '' : undefined}>
      {/* A paragraph is checked by its lines (the Copy panel's block measure: as many as the board's box has), not as one
          line -- measured as one, the board's own two-line sentence read "Too long, would shrink to 47%". */}
      {grained(l, layout, look, <Editable id={id} fit={paragraph ? undefined : fit.contract} style={{ ...look, pointerEvents: 'auto' }}>{text}</Editable>, live)}
    </div>;
  }
  const cuts = [...new Set([0, board.length, ...runs.flatMap(r => [r.from, r.to])])].sort((a, b) => a - b);
  const parts = cuts.slice(0, -1).map((from, i) => ({ from, text: board.slice(from, cuts[i + 1]),
    style: runs.find(r => r.from <= from && r.to > from)?.style ?? {} }));
  const fit = boardFit(parts.map((p, i) => textOf(edits, `${id}/${i}`, p.text)).join(''), contract, l), k = fit.fontSize / t.size;
  const look = textLook(l, fit.fontSize, nudge, box.width);
  const size = (p: typeof parts[number]) => ({ fontWeight: p.style.fontWeight as number,
    fontSize: p.style.fontSize ? (p.style.fontSize as number) * k : undefined });
  return <div style={textBox(l, box)} {...nudgeOf(nudge)} data-role={contract.replace(/^lab\./, '')}>
    {grained(l, layout, look, <div style={look}>
      {parts.map((p, i) => <Editable key={i} as="span" id={`${id}/${i}`} fit={fit.contract}
        style={{ ...size(p), color: p.style.fill as string, pointerEvents: 'auto' }}>{p.text}</Editable>)}
    </div>, parts.map((p, i) => <span key={i} style={size(p)}>{textOf(edits, `${id}/${i}`, p.text)}</span>))}
  </div>;
}

/** A board mark as the studio's own graphic (a library mark: recoloured,
 *  resized, swapped, exported as its vector path), at the layer's box --
 *  grown by `pad` (fractions of the box, each side) where the mark's art
 *  overhangs it, a stroke's half-width. The board's grain over it is kept:
 *  each image fill masked to the same shape. */
export function FigmaMark({ l, box, id, src, fill, pad = [0, 0], layout }: { l: FigmaLayer;
  box: CSSProperties & { width: number; height: number }; id: string; src: string; fill?: string;
  pad?: [number, number]; layout: FigmaLayout }) {
  const px = box.width * pad[0], py = box.height * pad[1];
  const at: CSSProperties = { position: 'absolute', left: (box.left as number) - px, top: (box.top as number) - py,
    width: box.width + 2 * px, height: box.height + 2 * py, transform: box.transform, opacity: box.opacity, filter: box.filter };
  const grain = (l.paints ?? []).filter((p): p is Extract<FigmaPaint, { type: 'IMAGE' }> => p.type === 'IMAGE');
  // Its texture follows the mark wherever it's moved, sized or turned (it stayed put, so the mark
  // seemed to come apart in layers).
  const { edits } = useEdits();
  const mv = moveOf(edits, id), sc = scaleOf(edits, id), rot = rotOf(edits, id);
  const follow: CSSProperties = mv.dx || mv.dy || sc !== 1 || rot ? {
    width: (at.width as number) * sc, height: (at.height as number) * sc,
    transform: [(mv.dx || mv.dy) && `translate(${mv.dx}px, ${mv.dy}px)`, at.transform, rot && `rotate(${rot}deg)`].filter(Boolean).join(' ') } : {};
  return <>
    <Media id={id} src={src} fill={fill} alt={l.name} style={at} />
    {/* Its blend and opacity on the masked box itself: a mask isolates what's
        inside it, so a blend in there had nothing under it to darken. */}
    {grain.map((p, i) => <div key={i} data-export="skip" style={{ ...at, ...follow, pointerEvents: 'none', WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`,
      WebkitMaskSize: '100% 100%', maskSize: '100% 100%', mixBlendMode: blendOf(p.blend), opacity: p.opacity }}>
      <Paint p={{ ...p, blend: undefined, opacity: undefined }} layout={layout} w={(at.width as number) * sc} h={(at.height as number) * sc} />
    </div>)}
  </>;
}

/** A layer's stroke alone, over whatever a slot draws in its place (a photo
 *  slot keeps its window's outline). */
export function FigmaStroke({ l, box }: { l: FigmaLayer; box: CSSProperties }) {
  const s = l.stroke;
  if (!s) return null;
  if (s.path) return <div style={{ ...box, pointerEvents: 'none' }}>
    <div style={{ position: 'absolute', inset: 0, background: s.color, clipPath: `path("${s.path}")` }} />
  </div>;
  return <div style={{ ...box, pointerEvents: 'none', borderRadius: l.radius,
    ...(s.align === 'INSIDE' ? { boxShadow: `inset 0 0 0 ${s.weight}px ${s.color}` }
      : { outline: `${s.weight}px solid ${s.color}`, outlineOffset: s.align === 'CENTER' ? -s.weight / 2 : 0 }) }} />;
}

function Layer({ id, layout, kids, slots, nudges, plain, bare, celled, root }: { id: string; layout: FigmaLayout; kids: Map<string | null, string[]>;
  slots: Record<string, Slot>; nudges: Record<string, Nudge>;
  /** Draw this layer as the board has it, whatever its slot. */
  plain?: boolean;
  /** Without its own fill and stroke: what's in it, over a slot that draws its shape (a pill). */
  bare?: boolean;
  /** Already in its flow cell (its slot's): drawn at the cell's corner, not in a cell of its own. */
  celled?: boolean;
  /** One of the frame's stacked sections (stackOf): its cell's room before it and its inset from the frame's left. */
  root?: CSSProperties }) {
  const flip = useContext(FlipCtx);
  const [grown, setGrown] = useState<number | undefined>(undefined);
  const [trim, setTrimState] = useState<[number, number]>([0, 0]);
  const setTrim = (top: number, bottom: number) => setTrimState(t => Math.abs(t[0] - top) < 0.5 && Math.abs(t[1] - bottom) < 0.5 ? t : [top, bottom]);
  const band = useBand();
  const [fit, setFit] = useState<Fit | undefined>(undefined);
  const l = layout.layers[id];
  // An auto-layout column that sits among siblings with no flow (a logo, a headline, a line and a button in a column beside
  // an absolutely placed photo card): what is in it can be drawn lower than the board has it -- the brief's words wrap to
  // more lines, a logo is sized up -- and what is placed outside the column doesn't know. Once settled, how far each of its
  // texts is drawn below where the board has it (against the column's top) opens room under it: what lies below that
  // text's middle moves down by it (less what the text above already opened), what spans it grows by it, the section
  // too (insertSpace) -- the room a sized-up logo opens. A text that is drawn where the board has it opens nothing. The
  // measure is the column's own drawing, which opening the room doesn't change (the column keeps its place and the
  // texts' order), so it can't run on. One step at a time: the text's own growth first, then -- the pictures below moved
  // by it -- what a picture still covers. A text drawn anew (other words, other lines: the brief's headline, then the one
  // fitted to the board) is measured from scratch, so the room is what the words drawn now need, whatever was drawn
  // before; at most six settings per drawing.
  const rooms = useContext(LogoRoom);
  const colAt = !!l.flow && l.visible && !!l.parent && !layout.layers[l.parent]?.flow && l.h > 40;
  useLayoutEffect(() => {
    if (!colAt || !rooms) return;
    const col = document.querySelector<HTMLElement>(`[data-layer="${id}"]`); if (!col) return;
    let live = true; pending(1);
    void settled(col).then(() => {
      if (!live || !col.isConnected) return;
      const under = (u: string) => { for (let k: string | null = layout.layers[u].parent; k; k = layout.layers[k]?.parent ?? null) if (k === id) return true; return false; };
      const texts = Object.entries(layout.layers).filter(([k, n]) => n.type === 'TEXT' && n.visible && !!n.text?.chars?.trim() && under(k)).sort((x, y) => x[1].y - y[1].y);
      const top = col.getBoundingClientRect().top, per = col.getBoundingClientRect().height / (col.offsetHeight || 1) || 1;
      // The pictures a text could go under: placed in the section after it (drawn over it), not a backdrop and not a logo.
      const frame = col.closest<HTMLElement>('[data-export-frame]'), fr = frame?.getBoundingClientRect();
      const cards = frame && fr ? [...frame.querySelectorAll<HTMLImageElement>('img')].filter(i => !/\/brand\/\d+$/.test(i.dataset.id ?? '')).map(i => ({ i, r: i.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 150 && r.height > 150 && r.width * r.height < fr.width * fr.height * 0.6) : [];
      let before = 0;
      for (const [k, n] of texts) {
        const el = document.querySelector<HTMLElement>(`[data-layer="${k}"]`); if (!el) continue;
        const drawn = (el.getBoundingClientRect().bottom - top) / per, delta = Math.max(0, Math.ceil(drawn - (n.y + n.h - l.y)));
        const flow = Math.min(1500, delta - before) > 12 ? Math.min(1500, delta - before) : 0; // (A few px of type metrics is not a wrap.)
        before = Math.max(before, delta);
        // What still goes under a picture after the room opened so far: the ink's foot to the picture's top, and a gap.
        const rg = document.createRange(); rg.selectNodeContents(el);
        const ink = [...rg.getClientRects()].filter(q => q.width > 1 && q.height > 1);
        const foot = ink.length ? Math.max(...ink.map(q => q.bottom)) : el.getBoundingClientRect().bottom, left = Math.min(...ink.map(q => q.left)), right = Math.max(...ink.map(q => q.right));
        const need = Math.max(0, ...cards.filter(({ i, r }) => el.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING && r.left < right && r.right > left && r.top < foot + 8 && r.bottom > foot - 40)
          .map(({ r }) => Math.ceil((foot + 8 - r.top) / per)));
        const words = `${el.textContent}|${new Set(ink.map(q => Math.round(q.top))).size}`, now = rooms.applied[k], fresh = !!now && now.words !== words;
        const tries = fresh ? 0 : now?.tries ?? 0, opens = fresh ? 0 : now?.opens ?? 0, extra = fresh ? 0 : now?.added ?? 0, last = fresh ? undefined : now?.last;
        if (tries >= 6) continue;
        // (From the text's middle: the board lets a card overlap the foot of its last line, which is not below it.)
        const at = { y0: n.y + n.h / 2, centre: n.y + n.h / 2, words };
        // Its own growth first, what it opened for a picture given back: what a picture covers is measured again after.
        if (fresh || flow !== (now?.by ?? 0) - (now?.added ?? 0)) { rooms.set(k, { ...at, by: flow, tries: tries + 1, opens: 0, added: 0 }); continue; }
        // (At most two openings for what a picture still covers; one that didn't reduce it is given back.)
        const more = need > 0 && opens < 2 && (last === undefined || need < last) ? need : 0, gave = need > 0 && last !== undefined && need >= last;
        const extraNow = gave ? 0 : extra + more, by = flow + extraNow;
        if ((now?.by ?? 0) === by) continue;
        rooms.set(k, { ...at, by, tries: tries + 1, opens: opens + (more ? 1 : 0), last: need || last, added: extraNow });
      }
    }).finally(() => pending(-1));
    return () => { live = false; };
  });
  if (!l.visible) return null;
  const parent = l.parent ? layout.layers[l.parent] : null;
  // In flow: in a cell of its parent's, or of the frame's stack -- or already in one (its slot's, drawing it from the board).
  const inFlow = !!root || !!celled || flows(l, parent);
  // The parent its cell sits in: the frame itself, for a stacked section.
  const holder = root || (celled && !parent) ? { ...l, x: 0, y: 0, w: layout.size[0], h: layout.size[1], flow: layout.frame.flow, turn: undefined, mirror: undefined, parent: null } as FigmaLayer : parent;
  // In flow: drawn in its cell, at the cell's corner -- turned inside its upright box when it's turned.
  const placed = (inFlow ? { ...placeIn(l, { ...l, turn: holder!.turn, mirror: holder!.mirror }), position: 'relative',
    // Turned: centred by its cell (cellStyle), not offset into it.
    ...(l.turn ? { left: undefined, top: undefined } : null) } : placeIn(l, parent)) as
    CSSProperties & { width: number; height: number };
  // Mirrored at this level: its place across its parent's width (the frame's at the top). A flowing layer is
  // mirrored by its parent's flow instead (flowBox).
  if (!inFlow && flip && (flip === 'frame' ? !l.parent : l.parent === flip) && typeof placed.left === 'number')
    placed.left = (parent ? parent.w : layout.size[0]) - placed.left - placed.width;
  // Its cell in its parent's flow: hugging what it holds where that can size it -- a text (its slot sets the board's
  // own words at the board's box, and lets new words grow) or an auto-layout frame drawn from the board; a slot that
  // draws a frame (a button's mover) keeps the board's size.
  // `fills`: a slot drawing its board layer straight into the cell (a backdrop: its photo, then the frame's words and
  // pictures over it) -- the cell takes the frame's height, and the slot's own photo and outline fill it (.fl-fill).
  const cell = (what: ReactNode, fills = false) => {
    if (!inFlow || celled) return what;
    const st: CSSProperties = { ...fitCell(cellStyle(l, holder!, l.type === 'TEXT' || (!!l.flow && (!(slots[id] && !plain) || fills))), fit),
      ...(holder && !root ? spacedCell(l, id, holder, (kids.get(holder === parent ? l.parent : null) ?? []).filter(k => layout.layers[k].visible && !layout.layers[k].item?.abs), flip === l.parent) : null),
      ...soleCell(layout, id, l, holder, grown), ...root };
    if (trim[0] || trim[1]) { st.marginTop = (Number(st.marginTop) || 0) - trim[0]; st.marginBottom = (Number(st.marginBottom) || 0) - trim[1]; }
    return <div data-layer={id} className={fills ? 'fl-cell fl-fill' : 'fl-cell'} style={st}>{soleButton(layout, id) ? <SoleGrow.Provider value={setGrown}>{what}</SoleGrow.Provider> : what}</div>;
  };
  const nudge = nudges[id] ?? {};
  const move = nudge.dx || nudge.dy ? ` translate(${nudge.dx ?? 0}px, ${nudge.dy ?? 0}px)` : '';
  const box = { ...placed, transform: `${placed.transform ?? ''}${move}` || undefined };
  const filter = [l.blur ? `blur(${l.blur / 2}px)` : '', shadowFilter(l) ?? ''].filter(Boolean).join(' ') || undefined;
  // A slot draws in the layer's place with the layer's own effects (a headline's shadow).
  if (slots[id] && !plain) {
    const drawn = slots[id](l, { ...box, opacity: l.opacity, mixBlendMode: blendOf(l.blend), filter }, nudge,
      how => <Layer id={id} layout={layout} kids={kids} slots={slots} nudges={nudges} plain bare={how?.bare} celled={inFlow} />);
    // A slot that draws nothing (a layer the template takes out: another product's colour swatches) gives up its
    // room in flow, as a hidden layer does in Figma's auto layout, so what follows closes up -- all but the room it kept
    // below what it holds, which was the spacing before what follows (the swatches' 75 px above the buttons).
    if (drawn !== null && drawn !== undefined && drawn !== false) {
      const parts = isValidElement(drawn) && drawn.type === Fragment ? Children.toArray((drawn.props as { children?: ReactNode }).children) : [drawn];
      // A slot the board places absolutely in a column, sized up past the room it was given: a spacer in the column
      // (at the slot's place in its order) so the words below it flow down, the column growing round it.
      const col = !inFlow && parent?.flow?.dir === 'V' && !parent.turn && l.item?.abs ? parent : null;
      const below = col ? Object.entries(layout.layers).filter(([k, n]) => n.parent === l.parent && n.visible && !n.item?.abs && k !== id && n.y >= l.y + l.h / 2
        && n.x < l.x + l.w && n.x + n.w > l.x).map(([, n]) => n.y - col.y) : [];
      const room = col && fit?.top !== undefined && below.length ? Math.max(0, fit.top + fit.h + 8 - Math.min(...below) - (col.flow!.gap ?? 0)) : 0;
      if (col) return <>{<SlotLayerId.Provider value={id}><CellFit.Provider value={setFit}>{drawn}</CellFit.Provider></SlotLayerId.Provider>}{room > 0 && <div data-fit-spacer="" style={{ height: room, width: 1, flexShrink: 0 }} />}</>;
      const trimmed = <TrimCell.Provider value={inFlow && !celled && band?.rhythm && !l.flow ? setTrim : null}>{drawn}</TrimCell.Provider>;
      return cell(<SlotLayerId.Provider value={id}>{inFlow && !celled ? <CellFit.Provider value={setFit}>{trimmed}</CellFit.Provider> : trimmed}</SlotLayerId.Provider>, !!l.flow && parts.some(c => isValidElement(c) && c.type === Layer));
    }
    if (!inFlow || celled || holder?.flow?.dir !== 'V') return null;
    const inside = (kids.get(id) ?? []).map(k => layout.layers[k]).filter(k => k.visible);
    const below = inside.length ? l.y + l.h - Math.max(...inside.map(k => k.y + k.h)) : 0;
    return below > 0.5 ? <div data-layer={id} data-taken-out="" style={{ height: below, flexShrink: 0, ...(root ?? spacedCell(l, id, holder, (kids.get(l.parent) ?? []).filter(k => layout.layers[k].visible && !layout.layers[k].item?.abs), flip === l.parent)) }} />
      // Nothing kept: a marker only, taking no room (the flow gate reads where a section closed up).
      : <i data-layer={id} data-taken-out="" hidden />;
  }

  const w = placed.width, h = placed.height;
  const style: CSSProperties = { ...box, opacity: l.opacity, mixBlendMode: blendOf(l.blend), filter,
    borderRadius: l.radius, overflow: l.clips ? 'hidden' : undefined, pointerEvents: 'none' };
  // An upright auto-layout frame lays its children out in flow, and hugs them where Figma has it hug (an empty one
  // keeps its size: there's nothing to hug).
  if (l.flow && !l.turn && !l.mirror && l.type !== 'TEXT') {
    const shown = (kids.get(id) ?? []).filter(k => layout.layers[k].visible);
    Object.assign(style, flowBox(l, flip === id, shown.filter(k => !layout.layers[k].item?.abs).length));
    if (shown.length) {
      if (l.item?.w === 'HUG') style.width = 'max-content';
      // A sole button: round its label (set off its left by its board margin), the board's width at least.
      const sole = soleButton(layout, id);
      if (sole) Object.assign(style, { width: 'max-content', minWidth: w, maxWidth: sole.max, paddingRight: sole.sides / 2 });
      // Its height: what it holds when it hugs; otherwise the board's, at least -- grown when longer words need more.
      if (l.item?.h === 'HUG' || (l.item?.h !== 'FILL' && l.flow?.exact && l.flow.dir === 'V')) style.height = undefined;
      else if (l.item?.h !== 'FILL' && l.flow?.grows) { style.minHeight = style.height; style.height = undefined; }
    } else style.padding = 0;  // nothing in it: it keeps its own size, padding or not (a 1 px divider with 8 px padding)
  }
  // A boolean operation's children are its operands: Figma draws only the
  // result, in its own fill (a white bolt made of two gold halves).
  const children = l.type === 'BOOLEAN_OPERATION' ? []
    : (kids.get(id) ?? []).map(k => <Layer key={k} id={k} layout={layout} kids={kids} slots={slots} nudges={nudges} />);
  const paints = bare ? [] : (l.paints ?? []).map((p, i) => <Paint key={i} p={p} layout={layout} w={w} h={h} />);

  if (l.type === 'TEXT' && l.text) {
    // A board text no template edits: set as the board sets it, runs and all.
    const t = l.text, chars = t.chars.replace(/\u2028/g, '\n'), k = 1 + (nudge.fs ?? 0);
    const cuts = t.runs?.length ? [...new Set([0, chars.length, ...t.runs.flatMap(r => [r.from, r.to])])].sort((a, b) => a - b) : null;
    const look = textLook(l, undefined, nudge, w);
    const letters = (coloured: boolean) => cuts ? cuts.slice(0, -1).map((from, i) => {
      const r = t.runs!.find(x => x.from <= from && x.to > from)?.style ?? {};
      return <span key={i} style={{ fontWeight: r.fontWeight as number, color: coloured ? r.fill as string : undefined,
        fontSize: r.fontSize ? (r.fontSize as number) * k : undefined }}>{chars.slice(from, cuts[i + 1])}</span>;
    }) : chars;
    return cell(<div data-layer={id} style={textBox(l, style)} {...nudgeOf(nudge)}>
      {grained(l, layout, look, <div style={look}>{letters(true)}</div>, letters(false))}
    </div>);
  }
  if (l.path || l.stroke?.path || l.regions) {
    // A vector: its fills cut to its outline; its stroke, its stroke outline
    // filled. A line has a stroke outline and no fill outline (no area to fill).
    return cell(<div data-layer={id} style={style}>
      {paints.length > 0 && l.path && <div style={{ position: 'absolute', inset: 0, clipPath: `path(${l.evenodd ? 'evenodd, ' : ''}"${l.path}")` }}>{paints}</div>}
      {l.regions?.map((r, i) => <div key={i} style={{ position: 'absolute', inset: 0, background: r.fill, clipPath: `path("${r.path}")` }} />)}
      {l.stroke?.path && <div style={{ position: 'absolute', inset: 0, background: l.stroke.color, clipPath: `path("${l.stroke.path}")` }} />}
      {children}
    </div>);
  }
  // A box: its fills, its stroke on the board's side of the edge, then what's in it.
  const s = bare ? undefined : l.stroke;
  const edge: CSSProperties = s ? s.align === 'INSIDE' ? { boxShadow: `inset 0 0 0 ${s.weight}px ${s.color}` }
    : { outline: `${s.weight}px solid ${s.color}`, outlineOffset: s.align === 'CENTER' ? -s.weight / 2 : 0 } : {};
  return cell(<div data-layer={id} style={{ ...style, ...edge }}>
    {paints.length > 0 && <div style={{ position: 'absolute', inset: 0, borderRadius: l.radius, overflow: 'hidden' }}>{paints}</div>}
    {children}
  </div>);
}

type LayersProps = Parameters<typeof FigmaLayersInner>[0];
/** A board drawn as layers -- patched first where its band asks (patchBand), the patched board shared with the slots'
 *  own text (BoardPatch). */
/** Room opened in a board: from each `y0` down, what lies below moves down by `by` and what spans it (a frame, a
 *  background) grows by it -- but never the logo's own layer, which is neither moved nor stretched. The board's boxes
 *  only; where the words are is read off the drawn page (BrandMark), once. */
function insertSpace(layout: FigmaLayout, rooms: Record<string, Room>): FigmaLayout {
  let L = layout.layers, changed = false;
  for (const [lid, room] of Object.entries(rooms)) {
    const { by } = room, me = layout.layers[lid];
    if (by <= 0 || !me) continue;
    const y0 = room.y0 + (me.y + me.h / 2 - room.centre);
    if (!changed) { L = { ...L }; changed = true; }
    for (const [id, n] of Object.entries(layout.layers)) {
      if (id === lid || !n.visible) continue;
      if (n.y >= y0 - 0.5) L[id] = { ...L[id], y: L[id].y + by };
      else if (n.y + n.h > y0 + 0.5) L[id] = { ...L[id], h: L[id].h + by };
    }
  }
  return changed ? { ...layout, layers: L } : layout;
}

export function FigmaLayers(props: Omit<LayersProps, 'patched'>) {
  const band = useBand(), type = useContext(BoardType), spacing = useContext(BoardSpacing);
  const typed = useMemo(() => {
    if (!type && !spacing) return props.layout;
    const L: FigmaLayout['layers'] = Object.fromEntries(Object.entries(props.layout.layers)
      .map(([k, l]) => [k, type?.[k] && l.text ? { ...l, text: { ...l.text, ...type[k] } } : l]));
    for (const [id, p] of Object.entries(spacing ?? {})) {
      const l = L[id]; if (!l) continue;
      L[id] = { ...l, ...(p.h !== undefined ? { h: p.h } : null),
        ...(l.flow && (p.pad || p.gaps || p.tail !== undefined) ? { flow: { ...l.flow, ...(p.pad ? { pad: p.pad } : null), ...(p.gaps ? { gaps: p.gaps, gap: 0 } : null),
          ...(p.tail !== undefined ? { tail: p.tail } : null) } } : null) };
      // (A move: the layer and everything in it -- the board's places are the frame's, not the parent's.)
      if (p.dx || p.dy) { const move = (k: string) => { L[k] = { ...L[k], x: L[k].x + (p.dx ?? 0), y: L[k].y + (p.dy ?? 0) }; for (const c of Object.keys(L)) if (L[c].parent === k) move(c); }; move(id); }
    }
    return { ...props.layout, layers: L };
  }, [props.layout, type, spacing]);
  const banded = band && (band.restyle || band.heroCta || band.drop?.length || band.hide?.length || band.grow?.length || band.tight) ? patchBand(typed, band) : undefined;
  const made = banded ?? (type || spacing ? { layout: typed, ids: new Set([...Object.keys(type ?? {}), ...Object.keys(spacing ?? {})]), less: 0 } : undefined);
  // (What the section's own blocks gave up, against the board as drawn from Figma -- the spacing set by hand counted
  // too: its room below them doesn't take it back.)
  // (A logo whose box reaches words beside it in a frame with no flow: the board opens room under it. The room is kept
  // by the section (RoomsProvider) where it has one, so the frame takes the height it needs; else here.)
  const above = useContext(LogoRoom);
  const [own, setOwn] = useState<Record<string, Room>>({});
  const logoRoom = useMemo(() => above ?? ({ applied: own, set: (layer: string, room: Room | undefined) => setOwn(m => {
    const had = m[layer]; if (had?.y0 === room?.y0 && had?.by === room?.by && had?.centre === room?.centre && had?.words === room?.words && had?.added === room?.added) return m; const n = { ...m }; if (room) n[layer] = room; else delete n[layer]; return n; }) }), [above, own]);
  const rooms = logoRoom.applied;
  const baseLayout = made?.layout ?? typed, opened = useMemo(() => insertSpace(baseLayout, rooms), [baseLayout, rooms]);
  const made2 = opened === baseLayout ? made : { layout: opened, ids: made?.ids ?? new Set<string>(), less: made?.less ?? 0 };
  // (What the patch gave up, before any room opened: the room is added to the section's height on its own (stackOf's
  // grown), so measured after it, a room would hide what the patch gave up.)
  const patched = made2 && band ? { ...made2, less: band.blocks.reduce((t, b) => t + Math.max(0, (props.layout.layers[b]?.h ?? 0) - (baseLayout.layers[b]?.h ?? 0)), 0) } : made2;
  const drawn = above ? <FigmaLayersInner {...props} patched={patched} /> : <LogoRoom.Provider value={logoRoom}><FigmaLayersInner {...props} patched={patched} /></LogoRoom.Provider>;
  return patched ? <BoardPatch.Provider value={{ board: props.layout, layout: patched.layout }}>{drawn}</BoardPatch.Provider> : drawn;
}

function FigmaLayersInner({ layout: board, slots = {}, nudges = {}, copy, patched }: { layout: FigmaLayout;
  patched?: ReturnType<typeof patchBand>;
  slots?: Record<string, Slot>; nudges?: Record<string, Nudge>;
  /** The copy's lockups (top-level layers), moved as one by smart placement
   *  round the photo (docs/smart-placement.md): drawn in a CopyBlock, in the
   *  place of the first of them. */
  copy?: { id: string; layers: string[] } }) {
  const live = useContext(NudgeOverride);
  const band = useBand();
  const flip = useContext(FlipCtx);
  const { edits } = useEdits();
  // (A product row in the house's row styles: drawn from the board so restyled, without the board type's nudges.)
  const row = patched, layout = row?.layout ?? board;
  // (The header's button: drawn as the boards' buttons are, moved as one, its words editable.)
  if (band?.heroCta && layout.layers['hero-cta']) {
    const cta = band.heroCta;
    slots = { ...slots,
      'hero-cta': (_l, _box, _n, draw) => <CdpMove id={`${cta.id}/hero-cta/button`}>{draw()}</CdpMove>,
      'hero-cta~label': (l, box, n) => <FigmaText l={l} box={box} nudge={n} id={`${cta.id}/hero-cta`} contract="lab.text" layout={layout} text={cta.words} /> };
  }
  // (Under a frame whose spacing is set by hand (spacing.ts), no layer is nudged down or up: the lab's corrections to a text's
  // place against Figma's render would put its words off the room above and below that the table sets.)
  const spacing = useContext(BoardSpacing);
  const held = new Set<string>();
  if (spacing) for (const k of Object.keys(layout.layers)) for (let u: string | null = k; u && !held.has(k); u = layout.layers[u]?.parent ?? null) if (spacing[u]) held.add(k);
  const all = Object.fromEntries(Object.entries(live ? { ...nudges, ...live } : nudges).filter(([k]) => !row?.ids.has(k))
    .map(([k, n]) => [k, held.has(k) && n.dy ? { ...n, dy: 0 } : n]));
  const kids = new Map<string | null, string[]>();
  for (const [id, l] of Object.entries(layout.layers)) kids.set(l.parent, [...(kids.get(l.parent) ?? []), id]);
  const [w, h] = layout.size;
  // (Drawn in the board's own order: one lying in the band that the cut gave another section stays behind or before
  // what it was behind or before.)
  const top = (kids.get(null) ?? []).filter(id => inBand(layout, band, id));
  // In flow, an email's or a page's sections stacked: a block that grows pushes the next down, and the sheet (or the
  // band) takes the height they take (useFrameHeight).
  // (The room opened under a logo (LogoRoom) is the section's to take: its height grows by it.)
  const stack = !copy ? stackOf(layout, band, Object.values(useContext(LogoRoom)?.applied ?? {}).reduce((t, r) => t + r.by, 0)) : null;
  if (stack) {
    const flipped = flip === 'frame';
    return <>
      {(layout.frame.paints ?? []).map((p, i) => <Paint key={i} p={p} layout={layout} w={w} h={band?.height ?? h} />)}
      {/* What the board stacks under the band's own blocks, in its place. */}
      {stack.under.length > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: -(band?.top ?? 0), height: h, pointerEvents: 'none' }}>
        {stack.under.map(id => <Layer key={id} id={id} layout={layout} kids={kids} slots={slots} nudges={all} />)}
      </div>}
      {/* The room before each block and after the last as margins, which (unlike padding) can be a fraction below zero. */}
      <div data-figma-layers style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', pointerEvents: 'none' }}>
        {stack.flowing.map((id, i) => { const l = layout.layers[id];
          return <Layer key={id} id={id} layout={layout} kids={kids} slots={slots} nudges={all}
            root={{ marginTop: stack.before[i], marginLeft: flipped ? w - l.x - l.w : l.x,
              ...(i === stack.flowing.length - 1 ? { marginBottom: stack.after - (row?.less ?? 0) } : null) }} />; })}
        {/* The blocks that keep their place, at the board's spot from the band's top. */}
        {stack.loose.length > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: -(band?.top ?? 0), height: h, pointerEvents: 'none' }}>
          {stack.loose.map(id => <Layer key={id} id={id} layout={layout} kids={kids} slots={slots} nudges={all} />)}
        </div>}
      </div>
    </>;
  }
  return <>
    {(layout.frame.paints ?? []).map((p, i) => <Paint key={i} p={p} layout={layout} w={w} h={band?.height ?? h} />)}
    {/* The layers, apart from the frame's own background: the lab hides
        these to capture that background (Figma's export leaves it out). */}
    <div data-figma-layers style={band ? { position: 'absolute', left: 0, right: 0, top: -band.top, height: h, pointerEvents: 'none' }
      : { position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {top.map(id => !copy?.layers.includes(id)
        ? <Layer key={id} id={id} layout={layout} kids={kids} slots={slots} nudges={all} />
        : id === top.find(t => copy.layers.includes(t))
        ? <CopyBlock key="copy" id={copy.id} edits={edits}>
            {copy.layers.map(c => <Layer key={c} id={c} layout={layout} kids={kids} slots={slots} nudges={all} />)}
          </CopyBlock>
        : null)}
    </div>
  </>;
}
