/** A Figma node's auto layout, read from Figma's REST node (the fields a pull and a capture both have), in the
 *  compiled layout's terms (layout.ts `flow`, `item`). Used by the pull (scripts/figma-pull.ts) and by
 *  scripts/figma-flow.mts, which adds it to frames compiled before the pull kept it. */
import type { FigmaFlow, FigmaLayer } from './layout';

export type FlowNode = {
  type: string; layoutMode?: string; layoutWrap?: string; itemSpacing?: number; counterAxisSpacing?: number;
  paddingLeft?: number; paddingRight?: number; paddingTop?: number; paddingBottom?: number;
  primaryAxisAlignItems?: string; counterAxisAlignItems?: string; primaryAxisSizingMode?: string; counterAxisSizingMode?: string;
  layoutSizingHorizontal?: string; layoutSizingVertical?: string; layoutGrow?: number; layoutAlign?: string; layoutPositioning?: string;
  style?: Record<string, unknown>;
};

const r2 = (v: number) => Math.round(v * 100) / 100;
const auto = (n: FlowNode) => n.layoutMode === 'HORIZONTAL' || n.layoutMode === 'VERTICAL';

/** Its own auto layout, or nothing. */
export function flowOf(n: FlowNode): FigmaFlow | undefined {
  if (!auto(n)) return undefined;
  const main = n.primaryAxisAlignItems, cross = n.counterAxisAlignItems;
  return { dir: n.layoutMode === 'HORIZONTAL' ? 'H' : 'V',
    pad: [r2(n.paddingTop ?? 0), r2(n.paddingRight ?? 0), r2(n.paddingBottom ?? 0), r2(n.paddingLeft ?? 0)], gap: r2(n.itemSpacing ?? 0),
    ...(n.layoutWrap === 'WRAP' ? { wrap: r2(n.counterAxisSpacing ?? 0) } : null),
    ...(main === 'CENTER' || main === 'MAX' || main === 'SPACE_BETWEEN' ? { main } : null),
    ...(cross === 'CENTER' || cross === 'MAX' || cross === 'BASELINE' ? { cross } : null) };
}

/** How it sizes in each axis, and how it sits in its parent's auto layout (only what differs from fixed). */
export function itemOf(n: FlowNode, parent: FlowNode | null): FigmaLayer['item'] {
  // Its sizing: Figma's own word for it when the file has it; otherwise read off the older fields -- an auto-layout
  // frame's AUTO axis hugs, a text's auto-resize hugs the axes it grows in.
  let w = n.layoutSizingHorizontal, h = n.layoutSizingVertical;
  if (!w || !h) {
    if (auto(n)) {
      const row = n.layoutMode === 'HORIZONTAL';
      const [along, across] = [n.primaryAxisSizingMode === 'AUTO' ? 'HUG' : 'FIXED', n.counterAxisSizingMode === 'AUTO' ? 'HUG' : 'FIXED'];
      w ??= row ? along : across; h ??= row ? across : along;
    } else if (n.type === 'TEXT') {
      const grow = n.style?.textAutoResize;
      w ??= grow === 'WIDTH_AND_HEIGHT' ? 'HUG' : 'FIXED'; h ??= grow === 'WIDTH_AND_HEIGHT' || grow === 'HEIGHT' ? 'HUG' : 'FIXED';
    }
  }
  const inFlow = !!parent && auto(parent);
  const it: NonNullable<FigmaLayer['item']> = {
    ...(w === 'HUG' || w === 'FILL' ? { w } : null), ...(h === 'HUG' || h === 'FILL' ? { h } : null),
    ...(inFlow && n.layoutPositioning === 'ABSOLUTE' ? { abs: true } : null),
    ...(inFlow && n.layoutGrow === 1 ? { grow: true } : null),
    ...(inFlow && n.layoutAlign === 'STRETCH' ? { stretch: true } : null),
  };
  return Object.keys(it).length ? it : undefined;
}
