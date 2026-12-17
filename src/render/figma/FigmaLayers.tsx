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
import { Children, createContext, Fragment, isValidElement, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Editable } from '../../edit/Editable';
import { Media } from '../../edit/Media';
import { useEdits, textOf, moveOf, sizeOf as scaleOf, rotOf } from '../../edit/store';
import { CopyBlock } from '../../edit/autoPlace';
import { boardFit, measureAndFit } from '../../model/textContracts';
import { stack } from '../../fonts';
import { placeIn, typeOf, shadowFilter, type FigmaLayer, type FigmaLayout, type FigmaPaint } from './layout';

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
function stackOf(layout: FigmaLayout, band: Band | null) {
  const f = layout.frame.flow;
  if (!f || f.dir !== 'V' || f.wrap !== undefined) return null;
  const roots = Object.entries(layout.layers).filter(([, l]) => !l.parent).map(([id]) => id);
  const top = roots.filter(id => !band || band.blocks.includes(id));
  // (One lying in the band that the cut gave another section keeps its place, behind what flows.)
  const extra = band ? roots.filter(id => !top.includes(id) && inBand(layout, band, id)) : [];
  const flowing = top.filter(id => { const l = layout.layers[id]; return l.visible && !l.item?.abs && !l.turn; });
  if (!flowing.length) return null;
  const from = band?.top ?? 0, to = from + (band?.height ?? layout.size[1]);
  const before: number[] = [];
  let at = from;
  // Exact, a fraction below zero included: a band's top and height are whole pixels and its blocks aren't (a block at
  // 4507.2 in a band from 4507), so rounding these up would add a fraction a section and drift the page down.
  for (const id of flowing) { const l = layout.layers[id]; if (l.y < at - 1) return null; before.push(l.y - at); at = l.y + l.h; }
  // (Those the board stacks below the band's own blocks are drawn first, under them; the rest over them.)
  const first = Math.min(...flowing.map(id => roots.indexOf(id)));
  return { flowing, under: extra.filter(id => roots.indexOf(id) < first), loose: [...extra.filter(id => roots.indexOf(id) >= first), ...top.filter(id => !flowing.includes(id))], before, after: to - at };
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
  const band = useBand();
  return stackOf(layout, band) ? undefined : fixed;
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
  siblings?: string };
export const FigmaBand = createContext<Band | null>(null);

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
      <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, transformOrigin: '0 0',
        transform: `matrix(${m00}, ${m10 * h / w}, ${m01 * w / h}, ${m11}, ${w * m02}, ${h * m12})`,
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

export function FigmaText({ l, box, nudge, id, text, contract, layout }: { l: FigmaLayer; box: CSSProperties & { width: number };
  nudge: Nudge; id: string; text: string; contract: string; layout: FigmaLayout }) {
  const { edits } = useEdits();
  useFontsIn();
  const band = useBand(), siblings = useContext(SiblingFit), grow = useContext(SoleGrow);
  // (This line's place among its section's repeats, and the size it's fitted to on its own: reported after drawing.)
  const group = band?.siblings && siblings ? `${band.siblings}|${l.x}:${l.y}:${l.w}` : undefined, own = useRef<number | undefined>(undefined);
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
    if (box.position === 'relative' && live.trim() !== board.trim()) {
      if (t.resize === 'WIDTH_AND_HEIGHT') { box = { ...box, width: undefined as unknown as number, height: undefined as unknown as number }; room = hugRoom(layout, l); }
      else if (t.resize === 'HEIGHT') box = { ...box, height: undefined as unknown as number };
      else if (t.resize !== 'TRUNCATE') box = { ...box, height: undefined as unknown as number, minHeight: l.h };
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
    const alone = paragraph ? { ...fitted, fontSize: t.size } : fitted;
    // Repeated sections' lines: at the smallest size any of them is fitted to (a paragraph wraps at the board's size,
    // the same in each already).
    own.current = alone.fontSize;
    const least = group && !paragraph ? Math.min(alone.fontSize, ...(siblings!.sizes.get(group)?.values() ?? [])) : alone.fontSize;
    const fit = least < alone.fontSize ? { ...alone, fontSize: least } : alone;
    const look = textLook(l, fit.fontSize, nudge, box.width);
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
  const l = layout.layers[id];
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
  const cell = (what: ReactNode, fills = false) => inFlow && !celled
    ? <div data-layer={id} className={fills ? 'fl-cell fl-fill' : 'fl-cell'} style={{ ...cellStyle(l, holder!, l.type === 'TEXT' || (!!l.flow && (!(slots[id] && !plain) || fills))),
        ...(holder && !root ? spacedCell(l, id, holder, (kids.get(holder === parent ? l.parent : null) ?? []).filter(k => layout.layers[k].visible && !layout.layers[k].item?.abs), flip === l.parent) : null),
        ...soleCell(layout, id, l, holder, grown), ...root }}>{soleButton(layout, id) ? <SoleGrow.Provider value={setGrown}>{what}</SoleGrow.Provider> : what}</div>
    : what;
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
      return cell(drawn, !!l.flow && parts.some(c => isValidElement(c) && c.type === Layer));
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

export function FigmaLayers({ layout, slots = {}, nudges = {}, copy }: { layout: FigmaLayout;
  slots?: Record<string, Slot>; nudges?: Record<string, Nudge>;
  /** The copy's lockups (top-level layers), moved as one by smart placement
   *  round the photo (docs/smart-placement.md): drawn in a CopyBlock, in the
   *  place of the first of them. */
  copy?: { id: string; layers: string[] } }) {
  const live = useContext(NudgeOverride);
  const band = useBand();
  const flip = useContext(FlipCtx);
  const { edits } = useEdits();
  const all = live ? { ...nudges, ...live } : nudges;
  const kids = new Map<string | null, string[]>();
  for (const [id, l] of Object.entries(layout.layers)) kids.set(l.parent, [...(kids.get(l.parent) ?? []), id]);
  const [w, h] = layout.size;
  // (Drawn in the board's own order: one lying in the band that the cut gave another section stays behind or before
  // what it was behind or before.)
  const top = (kids.get(null) ?? []).filter(id => inBand(layout, band, id));
  // In flow, an email's or a page's sections stacked: a block that grows pushes the next down, and the sheet (or the
  // band) takes the height they take (useFrameHeight).
  const stack = !copy ? stackOf(layout, band) : null;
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
              ...(i === stack.flowing.length - 1 ? { marginBottom: stack.after } : null) }} />; })}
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
