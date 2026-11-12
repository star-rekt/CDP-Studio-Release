/** A Figma frame drawn by Figma's own rules, from its node tree as Figma's REST API gives it
 *  (scripts/figma-capture.mjs) -- not a flattened copy. Auto layout is flow (copy that grows pushes
 *  what's after it), fills are a stack (a photo with a gradient over it stays two fills), text grows as
 *  its auto-resize says, constraints hold children to their frame's edges, vectors are Figma's SVGs.
 *  Every template drawn this way follows the designers' rules without being taught them one by one.
 *
 *  Scored against Figma's own render of the same frame (public/figma-model/<slug>/figma.png). */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { analysisFor, type Box } from '../../model/analysePhoto';
import { pending, cutOut } from '../../edit/cutout';

/* ---- The parts of Figma's node format this draws (REST API, files/:key/nodes?geometry=paths). ---- */
type Color = { r: number; g: number; b: number; a: number };
type Paint = { type: string; visible?: boolean; opacity?: number; blendMode?: string; color?: Color;
  scaleMode?: string; imageRef?: string; imageTransform?: number[][]; scalingFactor?: number;
  gradientHandlePositions?: { x: number; y: number }[]; gradientStops?: { color: Color; position: number }[];
  filters?: { exposure?: number; contrast?: number; saturation?: number } };
type Effect = { type: string; visible?: boolean; radius: number; color?: Color; offset?: { x: number; y: number }; spread?: number };
type TypeStyle = { fontFamily?: string; fontPostScriptName?: string; fontWeight?: number; fontSize?: number; italic?: boolean;
  textAlignHorizontal?: string; textAlignVertical?: string; letterSpacing?: number; lineHeightPx?: number; lineHeightPercentFontSize?: number;
  lineHeightUnit?: string; textCase?: string; textDecoration?: string; textAutoResize?: string; leadingTrim?: string; paragraphSpacing?: number;
  fills?: Paint[] };
export type FNode = {
  id: string; name: string; type: string; visible?: boolean; children?: FNode[];
  size?: { x: number; y: number }; relativeTransform?: number[][];
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number };
  absoluteRenderBounds?: { x: number; y: number; width: number; height: number } | null;
  fills?: Paint[]; strokes?: Paint[]; strokeWeight?: number; strokeAlign?: string; individualStrokeWeights?: { top: number; right: number; bottom: number; left: number };
  cornerRadius?: number; rectangleCornerRadii?: number[]; clipsContent?: boolean; opacity?: number; blendMode?: string; effects?: Effect[]; isMask?: boolean;
  layoutMode?: string; layoutWrap?: string; itemSpacing?: number; counterAxisSpacing?: number;
  paddingLeft?: number; paddingRight?: number; paddingTop?: number; paddingBottom?: number;
  primaryAxisAlignItems?: string; counterAxisAlignItems?: string; primaryAxisSizingMode?: string; counterAxisSizingMode?: string;
  layoutSizingHorizontal?: string; layoutSizingVertical?: string; layoutGrow?: number; layoutAlign?: string; layoutPositioning?: string;
  constraints?: { horizontal: string; vertical: string };
  characters?: string; style?: TypeStyle; characterStyleOverrides?: number[]; styleOverrideTable?: Record<string, TypeStyle>;
};
export type Captured = { slug: string; images: Record<string, string>; svgs: Record<string, string>; document: FNode };

const VECTOR = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'LINE', 'REGULAR_POLYGON']);
const rgba = (c?: Color, o = 1) => c ? `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${+(c.a * o).toFixed(4)})` : 'transparent';
const blend = (m?: string) => !m || m === 'PASS_THROUGH' || m === 'NORMAL' ? undefined : m === 'LINEAR_DODGE' ? 'plus-lighter' : m.toLowerCase().replace(/_/g, '-') as CSSProperties['mixBlendMode'];
const shown = (p: { visible?: boolean }) => p.visible !== false;
const sizeOf = (n: FNode) => ({ w: n.size?.x ?? n.absoluteBoundingBox?.width ?? 0, h: n.size?.y ?? n.absoluteBoundingBox?.height ?? 0 });

/** One fill as a layer of its own (its opacity and blend apply to it alone), the frame's shape. */
function FillLayer(props: { p: Paint; w: number; h: number; ctx: Captured; radius?: CSSProperties['borderRadius'] }) {
  const { p, radius } = props;
  // Linear burn (b + s - 1, which CSS lacks) = invert(invert(b) + invert(s)): invert what is behind, add the
  // inverted paint (any paint type, its opacity kept), invert back.
  if (p.blendMode === 'LINEAR_BURN') {
    const flip: CSSProperties = { position: 'absolute', inset: 0, borderRadius: radius, pointerEvents: 'none', backdropFilter: 'invert(1)' };
    return <><div style={flip} /><div style={{ position: 'absolute', inset: 0, borderRadius: radius, pointerEvents: 'none', filter: 'invert(1)', mixBlendMode: 'plus-lighter' }}>
      <FillLayerOne {...props} p={{ ...p, blendMode: undefined }} /></div><div style={flip} /></>;
  }
  return <FillLayerOne {...props} />;
}
function FillLayerOne({ p, w, h, ctx, radius }: { p: Paint; w: number; h: number; ctx: Captured; radius?: CSSProperties['borderRadius'] }) {
  // An image paint's own adjustments (Figma's Basic image filters), as CSS filters.
  const fl = p.filters, adj = fl ? [fl.exposure ? `brightness(${2 ** fl.exposure})` : '', fl.contrast ? `contrast(${1 + fl.contrast})` : '', fl.saturation ? `saturate(${1 + fl.saturation})` : ''].filter(Boolean).join(' ') : '';
  const base: CSSProperties = { position: 'absolute', inset: 0, borderRadius: radius, opacity: p.opacity ?? 1, mixBlendMode: blend(p.blendMode), pointerEvents: 'none', ...(adj ? { filter: adj } : {}) };
  if (p.type === 'SOLID') return <div style={{ ...base, opacity: 1, background: rgba(p.color, p.opacity ?? 1) }} />;
  if (p.type === 'GRADIENT_LINEAR' && p.gradientHandlePositions && p.gradientStops) {
    // The gradient line from handle 0 to handle 1, in the box's own px: CSS's angle and its stops along it.
    const [a, b] = p.gradientHandlePositions, dx = (b.x - a.x) * w, dy = (b.y - a.y) * h;
    const angle = Math.atan2(dx, -dy) * 180 / Math.PI;
    // CSS's gradient line runs corner to corner of the box at that angle; Figma's from handle to handle.
    const rad = angle * Math.PI / 180, L = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
    const ux = Math.sin(rad), uy = -Math.cos(rad), cx = w / 2, cy = h / 2;
    const at = (x: number, y: number) => ((x - cx) * ux + (y - cy) * uy) / L + 0.5;
    const s0 = at(a.x * w, a.y * h), s1 = at(b.x * w, b.y * h);
    const stops = p.gradientStops.map(s => `${rgba(s.color)} ${((s0 + (s1 - s0) * s.position) * 100).toFixed(2)}%`).join(', ');
    return <div style={{ ...base, background: `linear-gradient(${angle.toFixed(2)}deg, ${stops})` }} />;
  }
  if (p.type === 'GRADIENT_RADIAL' && p.gradientHandlePositions && p.gradientStops) {
    // The handles are the circle's centre and the ends of two axes -- an ellipse, turned or skewed as the handles lie.
    // A circle of N px drawn big enough to cover the box, mapped onto those axes (its last colour carries on past the rim).
    const [c, e1, e2] = p.gradientHandlePositions, N = 40;
    const ux = (e1.x - c.x) * w / N, uy = (e1.y - c.y) * h / N, vx = (e2.x - c.x) * w / N, vy = (e2.y - c.y) * h / N;
    const stops = p.gradientStops.map(s => `${rgba(s.color)} ${(s.position * 100).toFixed(2)}%`).join(', ');
    return <div style={{ ...base, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 2 * N, height: 2 * N, transformOrigin: '0 0',
        transform: `matrix(${ux}, ${uy}, ${vx}, ${vy}, ${c.x * w - N * (ux + vx)}, ${c.y * h - N * (uy + vy)})`,
        background: `radial-gradient(circle closest-side at 50% 50%, ${stops})` }} />
    </div>;
  }
  if (p.type === 'IMAGE' && p.imageRef) {
    // Through the server: from disk, or fetched from Figma the first time (server/figmaModelImages.ts).
    const src = ctx.images[p.imageRef] ? `/api/figma-model/img/${ctx.slug}/${p.imageRef}` : undefined;
    if (!src) return null;
    // FILL: cover; FIT: contain; TILE: repeat at its scale; CROP / STRETCH: the image transform's window onto the image.
    if (p.scaleMode === 'FIT') return <div style={{ ...base, background: `url("${src}") center / contain no-repeat` }} />;
    if (p.scaleMode === 'TILE') return <div style={{ ...base, background: `url("${src}") 0 0 / ${(p.scalingFactor ?? 1) * 100}% auto repeat` }} />;
    if ((p.scaleMode === 'CROP' || p.scaleMode === 'STRETCH') && p.imageTransform) {
      // The transform maps the box (0..1) into the image (0..1); its inverse places the whole image over the box.
      const [[a, b, tx], [c, d, ty]] = p.imageTransform, det = a * d - b * c;
      if (Math.abs(det) > 1e-9) {
        const ia = d / det, ib = -b / det, ic = -c / det, id = a / det, itx = -(ia * tx + ib * ty), ity = -(ic * tx + id * ty);
        return <div style={{ ...base, overflow: 'hidden' }}>
          <img src={src} alt="" draggable={false} style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, transformOrigin: '0 0',
            transform: `matrix(${ia}, ${ic * h / w}, ${ib * w / h}, ${id}, ${itx * w}, ${ity * h})` }} />
        </div>;
      }
    }
    return <div style={{ ...base, background: `url("${src}") center / cover no-repeat` }} />;
  }
  return null;
}

/** A node's own look: radius, clip, opacity, blend, shadow and blur. */
function look(n: FNode, isText: boolean): CSSProperties {
  const r = n.rectangleCornerRadii ? n.rectangleCornerRadii.map(v => `${v}px`).join(' ') : n.cornerRadius ? `${n.cornerRadius}px` : undefined;
  const fx = (n.effects ?? []).filter(shown);
  const shadows = fx.filter(e => e.type === 'DROP_SHADOW' || e.type === 'INNER_SHADOW')
    .map(e => `${e.type === 'INNER_SHADOW' ? 'inset ' : ''}${e.offset?.x ?? 0}px ${e.offset?.y ?? 0}px ${e.radius}px ${e.spread ?? 0}px ${rgba(e.color)}`);
  const blur = fx.find(e => e.type === 'LAYER_BLUR'), bg = fx.find(e => e.type === 'BACKGROUND_BLUR');
  // A drop shadow follows the shape the picture paints (a cut-out product casts its own outline), not its box.
  const cutout = !isText && !n.children?.length && (n.fills ?? []).some(p => shown(p) && p.type === 'IMAGE')
    && fx.some(e => e.type === 'DROP_SHADOW') && fx.every(e => e.type !== 'DROP_SHADOW' || !e.spread);
  if (cutout) {
    const fxs = [...fx.filter(e => e.type === 'DROP_SHADOW').map(e => `drop-shadow(${e.offset?.x ?? 0}px ${e.offset?.y ?? 0}px ${e.radius / 2}px ${rgba(e.color)})`), ...(blur ? [`blur(${blur.radius / 2}px)`] : [])];
    return { borderRadius: r, overflow: n.clipsContent ? 'hidden' : undefined, opacity: n.opacity ?? 1, mixBlendMode: blend(n.blendMode), filter: fxs.join(' '),
      ...(bg ? { backdropFilter: `blur(${bg.radius / 2}px)` } : {}) };
  }
  return { borderRadius: r, overflow: n.clipsContent ? 'hidden' : undefined, opacity: n.opacity ?? 1, mixBlendMode: blend(n.blendMode),
    ...(shadows.length && !isText ? { boxShadow: shadows.join(', ') } : {}),
    ...(shadows.length && isText ? { textShadow: fx.filter(e => e.type === 'DROP_SHADOW').map(e => `${e.offset?.x ?? 0}px ${e.offset?.y ?? 0}px ${e.radius}px ${rgba(e.color)}`).join(', ') } : {}),
    ...(blur ? { filter: `blur(${blur.radius / 2}px)` } : {}), ...(bg ? { backdropFilter: `blur(${bg.radius / 2}px)` } : {}) };
}

/** A node's strokes: drawn as a border inside, outside or on its edge. */
function Strokes({ n }: { n: FNode }) {
  const s = (n.strokes ?? []).filter(shown)[0];
  if (!s || !n.strokeWeight) return null;
  const w = n.strokeWeight, inset = n.strokeAlign === 'OUTSIDE' ? -w : n.strokeAlign === 'CENTER' ? -w / 2 : 0;
  const iw = n.individualStrokeWeights;
  return <div style={{ position: 'absolute', inset, pointerEvents: 'none', borderStyle: 'solid', borderColor: rgba(s.color, s.opacity ?? 1),
    borderWidth: iw ? `${iw.top}px ${iw.right}px ${iw.bottom}px ${iw.left}px` : w,
    borderRadius: n.cornerRadius ? n.cornerRadius - inset : undefined }} />;
}

/** A text run's style. */
function textStyle(t: TypeStyle): CSSProperties {
  const fill = (t.fills ?? []).filter(shown)[0];
  return { fontFamily: t.fontFamily ? `"${t.fontFamily}"` : undefined, fontWeight: t.fontWeight, fontStyle: t.italic ? 'italic' : undefined,
    fontSize: t.fontSize, letterSpacing: t.letterSpacing !== undefined ? `${t.letterSpacing}px` : undefined,
    // A line given as a percent of the font size is whole px as Figma sets it (115% of 50 is 57, 125% of 54 is 68: float arithmetic, then round);
    // the font's own line (INTRINSIC_%) likewise; a px line is kept as given.
    lineHeight: t.lineHeightUnit === 'INTRINSIC_%' && t.lineHeightPx ? `${Math.round(t.lineHeightPx)}px`
      : t.lineHeightUnit === 'PIXELS' && t.lineHeightPx ? `${t.lineHeightPx}px`
      : t.lineHeightUnit === 'FONT_SIZE_%' && t.lineHeightPercentFontSize && t.fontSize ? `${Math.round(t.lineHeightPercentFontSize / 100 * t.fontSize)}px` : undefined,
    textTransform: t.textCase === 'UPPER' ? 'uppercase' : t.textCase === 'LOWER' ? 'lowercase' : t.textCase === 'TITLE' ? 'capitalize' : undefined,
    textDecoration: t.textDecoration === 'UNDERLINE' ? 'underline' : t.textDecoration === 'STRIKETHROUGH' ? 'line-through' : undefined,
    color: fill?.type === 'SOLID' ? rgba(fill.color, fill.opacity ?? 1) : undefined };
}

/** A text node's characters, split into runs by their style overrides. */
function TextRuns({ n, text }: { n: FNode; text: string }) {
  const o = n.characterStyleOverrides ?? [], table = n.styleOverrideTable ?? {};
  // Figma's forced line break (U+2028) is a break in the text; CSS only breaks on \n.
  const nl = (v: string) => v.replace(/[\u2028\u2029]/g, '\n');
  if (!o.length || text !== n.characters) return <>{nl(text)}</>;
  const runs: ReactNode[] = [];
  let from = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || (o[i] ?? 0) !== (o[from] ?? 0)) {
      const t = table[String(o[from] ?? 0)];
      runs.push(<span key={from} style={t ? textStyle({ ...t, fills: t.fills ?? n.style?.fills ?? n.fills }) : undefined}>{nl(text.slice(from, i))}</span>);
      from = i;
    }
  }
  return <>{runs}</>;
}

/** What assembly changes: a text's words; a layer's picture -- its topmost image fill (its other fills,
 *  a gradient over it, stay), drawn to fill the layer (cover) or whole (contain) within a band of it;
 *  a layer hidden (out of its auto layout, which closes up). */
export type ImageOverride = { src: string; fit: 'cover' | 'contain'; band?: [number, number];
  /** The picture's own edit, inside its layer (which stays, and clips): its angle in degrees, its zoom (1 = fitted),
   *  its offset as a fraction of the layer. `upright`: the layer's own Figma turn is cancelled, its centre kept. */
  rotate?: number; zoom?: number; pan?: [number, number]; upright?: boolean;
  /** A product shot cut out of its background (on this machine) and laid on the layer with no ground of its own. */
  cut?: boolean };
/** A logo layer swapped: for the brief's logo file, or the brand's name set as a wordmark (dark or white). */
export type LogoOverride = { src?: string; wordmark?: string; dark?: boolean };
export type Overrides = { text?: Record<string, string>; image?: Record<string, ImageOverride>; hidden?: Record<string, boolean>; logo?: Record<string, LogoOverride> };

/** A node, placed by its parent: in an auto-layout parent, as a flex item; otherwise by its transform. */
function Node({ n, ctx, parent, over, depth = 0 }: { n: FNode; ctx: Captured; parent: FNode | null; over: Overrides; depth?: number }): ReactNode {
  if (n.visible === false || over.hidden?.[n.id]) return null;
  if (n.isMask) return null;
  const { w, h } = sizeOf(n);
  const inFlow = !!parent?.layoutMode && parent.layoutMode !== 'NONE' && n.layoutPositioning !== 'ABSOLUTE';
  const isText = n.type === 'TEXT';
  const logo = over.logo?.[n.id];
  // A turned layer in auto layout takes the room of its turned bounds (not its own w x h); it is drawn turned inside that room.
  if (inFlow && n.relativeTransform && Math.abs(n.relativeTransform[0][1]) > 1e-6 && !over.image?.[n.id]?.upright) {
    const [[a, b], [c, d]] = n.relativeTransform, bw = Math.abs(a) * w + Math.abs(b) * h, bh = Math.abs(c) * w + Math.abs(d) * h;
    const minx = Math.min(0, a * w, b * h, a * w + b * h), miny = Math.min(0, c * w, d * h, c * w + d * h);
    return <div style={{ position: 'relative', flexShrink: 0, width: bw, height: bh }}>
      <Node n={{ ...n, layoutPositioning: 'ABSOLUTE', relativeTransform: [[a, b, -minx], [c, d, -miny]] }} ctx={ctx} parent={parent} over={over} depth={depth} />
    </div>;
  }
  const style: CSSProperties = { position: inFlow || !parent ? 'relative' : 'absolute', boxSizing: 'border-box', flexShrink: 0, ...look(n, isText) };

  // Where it sits.
  if (!inFlow && parent) {
    const [[a, b, tx], [c, d, ty]] = n.relativeTransform ?? [[1, 0, 0], [0, 1, 0]];
    const pw = sizeOf(parent).w, ph = sizeOf(parent).h, plain = Math.abs(b) < 1e-6 && Math.abs(c) < 1e-6 && a > 0 && d > 0;
    if (plain && parent.type !== 'GROUP' && parent.type !== 'BOOLEAN_OPERATION' && n.constraints) {
      // Held to its frame by its constraints (a frame grown by auto layout takes it along).
      const H = n.constraints.horizontal, V = n.constraints.vertical;
      if (H === 'RIGHT') style.right = pw - tx - w; else if (H === 'CENTER') style.left = `calc(50% + ${tx + w / 2 - pw / 2}px)`, style.marginLeft = -w / 2;
      else if (H === 'LEFT_RIGHT') { style.left = tx; style.right = pw - tx - w; } else if (H === 'SCALE') { style.left = `${tx / pw * 100}%`; style.width = `${w / pw * 100}%`; }
      else style.left = tx;
      if (V === 'BOTTOM') style.bottom = ph - ty - h; else if (V === 'CENTER') style.top = `calc(50% + ${ty + h / 2 - ph / 2}px)`, style.marginTop = -h / 2;
      else if (V === 'TOP_BOTTOM') { style.top = ty; style.bottom = ph - ty - h; } else if (V === 'SCALE') { style.top = `${ty / ph * 100}%`; style.height = `${h / ph * 100}%`; }
      else style.top = ty;
      if (H !== 'LEFT_RIGHT' && H !== 'SCALE') style.width = w;
      if (V !== 'TOP_BOTTOM' && V !== 'SCALE') style.height = h;
    } else {
      if (VECTOR.has(n.type) && !plain) {
        // Figma's SVG of a turned or flipped vector is already drawn in its rendered orientation: place its upright bounds, don't turn it again.
        const bw = Math.abs(a) * w + Math.abs(b) * h, bh = Math.abs(c) * w + Math.abs(d) * h;
        Object.assign(style, { left: tx + (a * w + b * h) / 2 - bw / 2, top: ty + (c * w + d * h) / 2 - bh / 2, width: bw, height: bh, transform: 'none' });
      } else if (over.image?.[n.id]?.upright) Object.assign(style, { left: tx + (a * w + b * h) / 2 - w / 2, top: ty + (c * w + d * h) / 2 - h / 2, width: w, height: h, transform: 'none' });
      else Object.assign(style, { left: 0, top: 0, width: w, height: h, transformOrigin: '0 0', transform: `matrix(${a}, ${c}, ${b}, ${d}, ${tx}, ${ty})` });
    }
  } else if (inFlow && parent) {
    // As a flex item: fixed, hug (its own content) or fill (the parent's room).
    const row = parent.layoutMode === 'HORIZONTAL';
    const sh = n.layoutSizingHorizontal ?? 'FIXED', sv = n.layoutSizingVertical ?? 'FIXED';
    const along = row ? sh : sv, across = row ? sv : sh;
    if (along === 'FILL' || n.layoutGrow === 1) style.flex = '1 1 0', style[row ? 'minWidth' : 'minHeight'] = 0;
    else if (along === 'FIXED') style[row ? 'width' : 'height'] = row ? w : h;
    if (across === 'FILL' || n.layoutAlign === 'STRETCH') style.alignSelf = 'stretch';
    else if (across === 'FIXED') style[row ? 'height' : 'width'] = row ? h : w;
    // A flip (mirrored layer) is kept in flow too: the box takes its place in the flow, its content mirrored about its centre.
    const [[fa, fb], [fc, fd]] = n.relativeTransform ?? [[1, 0], [0, 1]];
    if (Math.abs(fb) < 1e-6 && Math.abs(fc) < 1e-6 && (fa < 0 || fd < 0)) style.transform = `scale(${fa < 0 ? -1 : 1}, ${fd < 0 ? -1 : 1})`;
    // A text that hugs in an axis sizes to its words there.
    if (isText && sh === 'FIXED') style.width = w;
    // A text never shrinks below its own lines, even in a fixed-height row (it overflows, as in Figma).
    if (isText && row && n.style?.textAutoResize !== 'NONE') style.minHeight = 'max-content';
  } else {
    style.width = w; // the frame itself
    if (!n.layoutMode || n.layoutMode === 'NONE') style.height = h; // without auto layout a frame keeps its size
  }

  // Its own layout: an auto-layout frame lays its children out in flow.
  const al = n.layoutMode && n.layoutMode !== 'NONE';
  const box: CSSProperties = al ? {
    display: 'flex', flexDirection: n.layoutMode === 'HORIZONTAL' ? 'row' : 'column', flexWrap: n.layoutWrap === 'WRAP' ? 'wrap' : 'nowrap',
    gap: n.layoutWrap === 'WRAP' ? `${n.counterAxisSpacing ?? 0}px ${n.itemSpacing ?? 0}px` : n.itemSpacing,
    padding: `${n.paddingTop ?? 0}px ${n.paddingRight ?? 0}px ${n.paddingBottom ?? 0}px ${n.paddingLeft ?? 0}px`,
    justifyContent: ({ MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end', SPACE_BETWEEN: 'space-between' } as Record<string, string>)[n.primaryAxisAlignItems ?? 'MIN'],
    alignItems: ({ MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end', BASELINE: 'baseline' } as Record<string, string>)[n.counterAxisAlignItems ?? 'MIN'],
  } : {};
  // A hugging auto-layout frame sizes to its content in that axis; a fixed one keeps its size.
  if (al) {
    const row = n.layoutMode === 'HORIZONTAL';
    const hugW = (n.layoutSizingHorizontal ?? (row ? (n.primaryAxisSizingMode === 'AUTO' ? 'HUG' : 'FIXED') : (n.counterAxisSizingMode === 'AUTO' ? 'HUG' : 'FIXED'))) === 'HUG';
    const hugH = (n.layoutSizingVertical ?? (row ? (n.counterAxisSizingMode === 'AUTO' ? 'HUG' : 'FIXED') : (n.primaryAxisSizingMode === 'AUTO' ? 'HUG' : 'FIXED'))) === 'HUG';
    if (hugW && !inFlow) style.width = 'max-content';
    if (hugW && inFlow) delete style.width;
    if (hugH) { delete style.height; if (!inFlow && style.transform) style.height = undefined; }
    // An empty hugging frame has nothing to hug: it keeps its size.
    if ((hugW || hugH) && !(n.children ?? []).some(c => shown(c) && !over.hidden?.[c.id])) { if (hugH) style.height = h; if (hugW) style.width = w; box.padding = 0; }
  }

  const fills = (n.fills ?? []).filter(shown);
  if (logo) {
    // A logo swapped in its layer's box: the file fitted, or the name set to fill the box.
    return <div data-figma={n.id} data-logo="" style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {logo.src ? <img src={logo.src} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
        : <span style={{ fontFamily: '"Flama", "Helvetica Neue", sans-serif', fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase',
            color: logo.dark ? '#121212' : '#ffffff', fontSize: Math.min(h * 0.8, (w / Math.max(3, (logo.wordmark ?? '').length)) * 1.5), lineHeight: 1, whiteSpace: 'nowrap' }}>{logo.wordmark}</span>}
    </div>;
  }
  if (isText) {
    const t = n.style ?? {}, words = over.text?.[n.id] ?? n.characters ?? '';
    const auto = t.textAutoResize ?? 'NONE';
    const trim = t.leadingTrim === 'CAP_HEIGHT' ? { textBox: 'trim-both cap alphabetic' } as CSSProperties : {};
    const valign = ({ TOP: 'flex-start', CENTER: 'center', BOTTOM: 'flex-end' } as Record<string, string>)[t.textAlignVertical ?? 'TOP'];
    if (auto === 'WIDTH_AND_HEIGHT') { delete style.width; delete style.height; if (!inFlow && style.transform) { style.width = 'max-content'; } }
    if (auto === 'HEIGHT') delete style.height;
    return <div data-figma={n.id} data-figma-text={auto} style={{ ...style, ...textStyle({ ...t, fills: t.fills ?? n.fills }), display: 'flex', flexDirection: 'column', justifyContent: valign,
      whiteSpace: auto === 'WIDTH_AND_HEIGHT' ? 'pre' : 'pre-wrap', textAlign: ({ LEFT: 'left', CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'justify' } as Record<string, CSSProperties['textAlign']>)[t.textAlignHorizontal ?? 'LEFT'] }}>
      <span style={trim}><TextRuns n={n} text={words} /></span>
    </div>;
  }
  if (VECTOR.has(n.type)) {
    // Figma's own drawing of the shape, at its render bounds (strokes included).
    const src = ctx.svgs[n.id], bb = n.absoluteBoundingBox, rb = n.absoluteRenderBounds;
    const dx = bb && rb ? rb.x - bb.x : 0, dy = bb && rb ? rb.y - bb.y : 0;
    return <div data-figma={n.id} style={{ ...style, overflow: 'visible' }}>
      {src && rb && <img src={src} alt="" draggable={false} style={{ position: 'absolute', left: dx, top: dy, width: rb.width, height: rb.height, maxWidth: 'none' }} />}
    </div>;
  }
  const image = over.image?.[n.id];
  const top = image ? fills.map(p => p.type).lastIndexOf('IMAGE') : -1;
  return <div data-figma={n.id} {...(depth === 1 ? { 'data-figma-row': '' } : {})} style={{ ...style, ...box }}>
    {fills.map((p, i) => i === top && image ? <Replaced key={i} id={n.id} image={image} radius={style.borderRadius} />
      : <FillLayer key={i} p={p} w={w} h={h} ctx={ctx} radius={style.borderRadius} />)}
    {image && top < 0 && <Replaced id={n.id} image={image} radius={style.borderRadius} />}
    {(n.children ?? []).map(c => <Node key={c.id} n={c} ctx={ctx} parent={n} over={over} depth={depth + 1} />)}
    <Strokes n={n} />
  </div>;
}

/** A layer's picture, replaced. It covers the whole layer as the board's picture did (so the fills under it
 *  stay hidden): a photo fills it; a product is shown whole over a ground of its own edge colour, in the room
 *  its row leaves under the copy laid over it and above its button -- measured on the page, as laid out. */
/** A cover photo's framing that keeps its subject (each person or piece of gear) whole and clear of the
 *  words and buttons laid over its layer: every offset and a few zooms tried, the least covered kept.
 *  W x H the layer, iw x ih the photo, keep the subject's boxes (0-1 of the photo), avoid rects in the layer. */
function frameAround(W: number, H: number, iw: number, ih: number, keep: Box[], avoid: [number, number, number, number][], heads: Box[] = []) {
  let best = { cost: Infinity, dw: 0, dh: 0, ox: 0, oy: 0 };
  for (const z of [1, 1.1, 1.2, 1.35, 1.5]) {
    const s = Math.max(W / iw, H / ih) * z, dw = iw * s, dh = ih * s;
    for (let fx = 0; fx <= 10; fx++) for (let fy = 0; fy <= 10; fy++) {
      const ox = (W - dw) * fx / 10, oy = (H - dh) * fy / 10;
      let cost = (z - 1) + 0.2 * (Math.abs(fx - 5) + Math.abs(fy - 5)) / 10;
      // A head: wholly in frame and clear of the words, far above anything else.
      for (const [x, y, w, h] of heads) {
        const r = [ox + x * dw, oy + y * dh, w * dw, h * dh], area = r[2] * r[3] || 1;
        const inside = Math.max(0, Math.min(r[0] + r[2], W) - Math.max(r[0], 0)) * Math.max(0, Math.min(r[1] + r[3], H) - Math.max(r[1], 0));
        cost += 40 * (1 - inside / area);
        for (const a of avoid) cost += 40 * Math.max(0, Math.min(r[0] + r[2], a[0] + a[2]) - Math.max(r[0], a[0])) * Math.max(0, Math.min(r[1] + r[3], a[1] + a[3]) - Math.max(r[1], a[1])) / area;
      }
      for (const [x, y, w, h] of keep) {
        const r = [ox + x * dw, oy + y * dh, w * dw, h * dh], area = r[2] * r[3] || 1;
        const inside = Math.max(0, Math.min(r[0] + r[2], W) - Math.max(r[0], 0)) * Math.max(0, Math.min(r[1] + r[3], H) - Math.max(r[1], 0));
        cost += 5 * (1 - inside / area);
        for (const a of avoid) cost += 10 * Math.max(0, Math.min(r[0] + r[2], a[0] + a[2]) - Math.max(r[0], a[0])) * Math.max(0, Math.min(r[1] + r[3], a[1] + a[3]) - Math.max(r[1], a[1])) / area;
      }
      if (cost < best.cost) best = { cost, dw, dh, ox, oy };
    }
  }
  return best;
}

function Replaced({ id, image, radius }: { id: string; image: ImageOverride; radius?: CSSProperties['borderRadius'] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ground, setGround] = useState<string>('transparent');
  const [band, setBand] = useState<[number, number]>(image.band ?? [0, 1]);
  // A cut product: its cut-out (made once, on this machine), laid on the layer's own fills.
  const [src, setSrc] = useState(image.cut ? '' : image.src);
  useEffect(() => { if (!image.cut) { setSrc(image.src); return; } let live = true; void cutOut(image.src).then(c => { if (live) setSrc(c); }); return () => { live = false; }; }, [image.src, image.cut]);
  useEffect(() => {
    if (image.fit !== 'contain' || image.cut) return;
    // The ground: the picture's own corner colour (a packshot's studio white or grey).
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => { try { const c = document.createElement('canvas'); c.width = 8; c.height = 8; const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 1, 1).data; setGround(`rgb(${d[0]}, ${d[1]}, ${d[2]})`); } catch { /* keep transparent */ } };
    img.src = image.src;
    // The room: below the words over this layer's upper half, above a button over its lower half.
    const measure = () => {
      const el = ref.current?.parentElement, row = el?.closest('[data-figma-row]'); if (!el || !row) return;
      const r = el.getBoundingClientRect(), mid = r.top + r.height / 2;
      const over = [...row.querySelectorAll<HTMLElement>('[data-figma-text]')].map(t => ({ t, b: (t.firstElementChild ?? t).getBoundingClientRect() }))
        .filter(({ b }) => b.width > 0 && Math.min(b.right, r.right) - Math.max(b.left, r.left) > b.width * 0.25 && b.bottom > r.top && b.top < r.bottom);
      const top = Math.max(r.top, ...over.filter(({ b }) => (b.top + b.bottom) / 2 < mid).map(({ b }) => b.bottom + 16));
      const bottom = Math.min(r.bottom, ...over.filter(({ b }) => (b.top + b.bottom) / 2 >= mid).map(({ b }) => b.top - 16));
      if (bottom - top > r.height * 0.15) setBand([(top - r.top) / r.height, (bottom - r.top) / r.height]);
    };
    const f = requestAnimationFrame(measure); void document.fonts?.ready.then(() => requestAnimationFrame(measure));
    return () => cancelAnimationFrame(f);
  }, [image.src, image.fit]);
  // A cover photo framed around its subject, clear of the row's words and buttons -- unless the user has
  // framed it (zoom or pan set), then theirs stands.
  const [crop, setCrop] = useState<string | null>(null);
  useEffect(() => {
    setCrop(null);
    if (image.fit !== 'cover' || image.zoom != null || image.pan != null) return;
    let live = true; pending(1);
    void (async () => {
      const [a, img] = await Promise.all([analysisFor(image.src), (async () => { const i = new Image(); i.src = image.src; await i.decode(); return i; })().catch(() => null)]);
      await document.fonts?.ready;
      const el = ref.current, row = el?.closest('[data-figma-row]');
      if (!live || !a || !img?.naturalWidth || !el || !row || !el.offsetWidth) return;
      const r = el.getBoundingClientRect(), k = el.offsetWidth / r.width, PAD = 16;
      const avoid = [...row.querySelectorAll<HTMLElement>('[data-figma-text]')].map(t => (t.firstElementChild ?? t).getBoundingClientRect())
        .filter(b => b.width > 0 && b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom)
        .map(b => [(b.left - r.left) * k - PAD, (b.top - r.top) * k - PAD, b.width * k + 2 * PAD, b.height * k + 2 * PAD] as [number, number, number, number]);
      const keep = a.parts.length ? a.parts : [a.subject];
      const f = frameAround(el.offsetWidth, el.offsetHeight, img.naturalWidth, img.naturalHeight, keep, avoid, a.regions.filter(g => g.kind === 'head').map(g => g.box));
      setCrop(`${f.ox}px ${f.oy}px / ${f.dw}px ${f.dh}px`);
    })().finally(() => pending(-1));
    return () => { live = false; };
  }, [image.src, image.fit, image.zoom, image.pan]);
  // The picture's own pan, turn and zoom, about the layer's centre; the layer clips it.
  const [zm, rot, pan] = [image.zoom ?? 1, image.rotate ?? 0, image.pan ?? [0, 0]];
  const edited = zm !== 1 || rot !== 0 || pan[0] !== 0 || pan[1] !== 0;
  return <div ref={ref} data-override-image={id} data-fit={image.fit} style={{ position: 'absolute', inset: 0, borderRadius: radius, pointerEvents: 'none', background: image.fit === 'contain' && !image.cut ? ground : undefined, overflow: edited ? 'hidden' : undefined }}>
    <div style={{ position: 'absolute', inset: 0, ...(edited ? { transform: `translate(${pan[0] * 100}%, ${pan[1] * 100}%) rotate(${rot}deg) scale(${zm})` } : {}) }}>
    <div data-picture style={{ position: 'absolute', left: '4%', right: '4%', top: `${band[0] * 100}%`, bottom: `${(1 - band[1]) * 100}%`,
      background: src ? `url("${src}") ${crop ?? `center / ${image.fit}`} no-repeat` : undefined, ...(image.fit === 'cover' ? { left: 0, right: 0, top: 0, bottom: 0 } : {}) }} />
    </div>
  </div>;
}

/** A captured frame, drawn. `over`: what assembly changes -- a text's words, an image fill's picture, a layer hidden. */
export function FigmaModel({ data, over = {} }: { data: Captured; over?: Overrides }) {
  const { w } = sizeOf(data.document);
  return <div data-figma-model={data.slug} style={{ position: 'relative', width: w, background: '#fff' }}>
    <Node n={data.document} ctx={data} parent={null} over={over} />
  </div>;
}
