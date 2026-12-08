/** Adds Figma's auto layout to frames compiled before the pull kept it (scripts/figma-pull.ts now writes it):
 *  each frame's layout.json gets its layers' `flow` and `item` from the frame's captured node tree
 *  (src/render/figma-model/data, scripts/figma-capture.mjs) -- the same REST fields, matched by node id.
 *  Nothing else in layout.json changes. Re-runnable.
 *
 *    node scripts/figma-flow.mts            (every frame)
 *    node scripts/figma-flow.mts --check    (exit 1 when a frame's layout.json is missing what the capture has) */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flowOf, itemOf, type FlowNode } from '../src/render/figma/flowOf.ts';
import type { FigmaFlow, FigmaLayout } from '../src/render/figma/layout.ts';

type N = FlowNode & { id: string; children?: N[] };
const FRAMES = join(process.cwd(), 'src/render/templates/cdp-campaigns/frames');
const DATA = join(process.cwd(), 'src/render/figma-model/data');
const check = process.argv.includes('--check');

// Every captured node, by its Figma file and id (an id is only unique inside its own file: two boards from two files
// can both have a "1:10128"), with its parent node.
const captured = new Map<string, { n: N; up: N | null }>();
for (const f of readdirSync(DATA).filter(x => x.endsWith('.json'))) {
  const cap = JSON.parse(readFileSync(join(DATA, f), 'utf8')) as { fileKey: string; document: N };
  const walk = (n: N, up: N | null) => { const k = `${cap.fileKey}|${n.id}`; if (!captured.has(k)) captured.set(k, { n, up }); for (const c of n.children ?? []) walk(c, n); };
  walk(cap.document, null);
}

let stale = 0;
for (const dir of readdirSync(FRAMES)) {
  const file = join(FRAMES, dir, 'layout.json');
  const raw = readFileSync(file, 'utf8'), layout = JSON.parse(raw) as FigmaLayout;
  // This frame's own file's nodes.
  const nodes = { get: (id: string) => captured.get(`${layout.source.file}|${id}`), has: (id: string) => captured.has(`${layout.source.file}|${id}`) };
  if (!nodes.has(layout.source.node)) { console.log(`${dir}: no capture of ${layout.source.node} -- skipped`); continue; }
  // A capture's auto layout is only trusted where it reproduces the template: laid out by its padding, gap and
  // alignment, each of the template's own children (their sizes as the template has them) must land where the
  // template draws it, within 1 px. A board edited in Figma after the template was compiled (a block grown, a
  // spacing changed) fails this and keeps its fixed places.
  const kids = new Map<string, string[]>();
  for (const [id, l] of Object.entries(layout.layers)) if (l.parent && l.visible) kids.set(l.parent, [...(kids.get(l.parent) ?? []), id]);
  const absolute = (id: string) => { const hit = nodes.get(id); return !!hit && hit.n.layoutPositioning === 'ABSOLUTE'; };
  const reproduces = (id: string, f: FigmaFlow) => {
    const l = layout.layers[id];
    if (!l.visible || l.turn) return true;            // not drawn, or not laid out in flow (a turned frame keeps its children)
    const flowing = (kids.get(id) ?? []).map(k => layout.layers[k]).filter((k, i) => !absolute((kids.get(id) ?? [])[i]));
    if (!flowing.length) return true;
    // A wrapping row is checked like any other when the template has it on one line (it doesn't wrap there);
    // one the template shows wrapped onto more lines is kept fixed.
    if (f.wrap !== undefined && flowing.some(k => Math.abs((f.dir === 'H' ? k.y : k.x) - (f.dir === 'H' ? flowing[0].y : flowing[0].x)) > 1)) return false;
    const row = f.dir === 'H', [pt, pr, pb, pl] = f.pad;
    const along = (k: { w: number; h: number }) => row ? k.w : k.h, across = (k: { w: number; h: number }) => row ? k.h : k.w;
    const at = (k: { x: number; y: number }) => row ? [k.x - l.x, k.y - l.y] : [k.y - l.y, k.x - l.x];
    const [s0, s1, c0, c1] = row ? [pl, pr, pt, pb] : [pt, pb, pl, pr];
    const inner = along(l) - s0 - s1, sum = flowing.reduce((t, k) => t + along(k), 0);
    const lone = flowing.length === 1 && f.main === 'SPACE_BETWEEN';
    let gap = f.gap, pos = s0;
    if (f.main === 'SPACE_BETWEEN' && !lone) gap = (inner - sum) / (flowing.length - 1);
    const total = sum + gap * (flowing.length - 1);
    if (f.main === 'CENTER' || lone) pos += (inner - total) / 2; else if (f.main === 'MAX') pos += inner - total;
    return flowing.every(k => {
      const [m, c] = at(k), room = across(l) - c0 - c1;
      const want = f.cross === 'CENTER' ? c0 + (room - across(k)) / 2 : f.cross === 'MAX' ? c0 + room - across(k) : c0;
      const ok = Math.abs(m - pos) <= 1 && (f.cross === 'BASELINE' || Math.abs(c - want) <= 1 || Math.abs(across(k) - room) <= 1);
      pos += along(k) + gap;
      return ok;
    });
  };
  // A column whose auto layout doesn't reproduce the template (the board edited since): laid out by the template's own
  // spacing instead -- each child's room before it, and what's left after the last, as the template draws them -- so
  // its words can still grow and push what follows, in the designer's spacing. Only a column whose children follow one
  // another down it; anything else keeps its fixed places.
  const measured = (id: string, f: FigmaFlow): FigmaFlow | undefined => {
    const l = layout.layers[id];
    if (f.dir !== 'V' || f.wrap !== undefined || l.turn || !l.visible) return undefined;
    const flowing = (kids.get(id) ?? []).filter(k => !absolute(k)).map(k => layout.layers[k]);
    if (!flowing.length || flowing.some(k => k.turn)) return undefined;
    const gaps: number[] = [];
    let at = l.y;
    for (const k of flowing) { if (k.y < at - 1) return undefined; gaps.push(Math.round((k.y - at) * 100) / 100); at = k.y + k.h; }
    return { dir: 'V', pad: [0, 0, 0, 0], gap: 0, gaps, tail: Math.round((l.y + l.h - at) * 100) / 100 };
  };
  // A frame without auto layout whose children the designer set one under another (a product block: its words, then
  // its photo, then its button) is a column all the same: laid out by its own spacing, so longer words push the photo
  // down instead of running under it. Only where every child starts below the one before it (in layer order) and
  // overlaps it across -- children set side by side, staggered or over one another keep their places.
  const column = (id: string): FigmaFlow | undefined => {
    const l = layout.layers[id];
    if (!l.visible || l.turn || l.type === 'TEXT' || l.type === 'BOOLEAN_OPERATION' || !['FRAME', 'GROUP', 'INSTANCE', 'COMPONENT'].includes(l.type)) return undefined;
    const ks = (kids.get(id) ?? []).map(k => layout.layers[k]);
    if (!ks.length || ks.some(k => k.turn)) return undefined;
    const gaps: number[] = [];
    let at = l.y, prev: typeof ks[number] | null = null;
    for (const k of ks) {
      if (k.y < at - 1) return undefined;
      if (prev && Math.min(prev.x + prev.w, k.x + k.w) - Math.max(prev.x, k.x) <= 0) return undefined;
      gaps.push(Math.round((k.y - at) * 100) / 100); at = k.y + k.h; prev = k;
    }
    return { dir: 'V', pad: [0, 0, 0, 0], gap: 0, gaps, tail: Math.round((l.y + l.h - at) * 100) / 100 };
  };
  // Whether a frame's board content fits its height: what it holds, laid out, no taller than the frame (within 1 px).
  const fits = (id: string, f: FigmaFlow) => {
    const l = layout.layers[id];
    if (f.gaps) return 'exact';                       // its own spacing: fits exactly, by construction
    const ks = (kids.get(id) ?? []).filter(k => !absolute(k)).map(k => layout.layers[k]);
    if (!ks.length) return false;
    const need = f.dir === 'V' ? f.pad[0] + f.pad[2] + ks.reduce((t, k) => t + k.h, 0) + f.gap * (ks.length - 1)
      : f.pad[0] + f.pad[2] + Math.max(...ks.map(k => k.h));
    return need <= l.h + 1 ? (need >= l.h - 1 ? 'exact' : 'room') : false;
  };
  const sized = (id: string, f: FigmaFlow): FigmaFlow => { const how = fits(id, f); return { ...f, ...(how ? { grows: true } : null), ...(how === 'exact' ? { exact: true } : null) }; };
  // The frame's own auto layout: its sections stacked (drawn in flow by their measured gaps, so only the direction counts).
  delete layout.frame.flow;
  const root = nodes.get(layout.source.node)?.n, rootFlow = root && flowOf(root);
  if (rootFlow) layout.frame.flow = rootFlow;
  let matched = 0, withFlow = 0, inferred = 0;
  const differs: string[] = [], byTemplate: string[] = [];
  for (const [id, l] of Object.entries(layout.layers)) {
    delete l.flow; delete l.item;
    const hit = nodes.get(id); if (!hit) continue;
    matched++;
    const flow = flowOf(hit.n), item = itemOf(hit.n, hit.up);
    if (item) l.item = item;
    if (!flow) {
      // (A top-level block too: the frame's own stack places the block, this lays out what's in it.)
      const col = column(id);
      if (col) { l.flow = sized(id, col); inferred++; }
      continue;
    }
    if (reproduces(id, flow)) { l.flow = sized(id, flow); withFlow++; continue; }
    const spaced = measured(id, flow);
    if (spaced) { l.flow = sized(id, spaced); byTemplate.push(`${id} "${l.name.slice(0, 30)}"`); }
    else differs.push(`${id} "${l.name.slice(0, 30)}"`);
  }
  const indent = /^\{\n( +)"/.exec(raw)?.[1].length ?? 1;
  const text = `${JSON.stringify(layout, null, indent)}\n`;
  if (text !== raw) {
    if (check) { stale++; console.log(`${dir}: out of date`); }
    else writeFileSync(file, text);
  }
  console.log(`${dir}: ${matched}/${Object.keys(layout.layers).length} layers matched, ${withFlow} with auto layout, ${inferred} columns set by hand`
    + (byTemplate.length ? `; ${byTemplate.length} by the template's own spacing (its auto layout doesn't reproduce it): ${byTemplate.slice(0, 4).join(', ')}${byTemplate.length > 4 ? ', …' : ''}` : '')
    + (differs.length ? `; ${differs.length} kept fixed: ${differs.slice(0, 4).join(', ')}${differs.length > 4 ? ', …' : ''}` : ''));
}
if (check && stale) process.exit(1);
