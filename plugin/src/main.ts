/** CDP Studio Importer — build a campaign as native Figma frames.
 *
 *  The studio renders a campaign in a browser, measures what it drew, and
 *  exports it as one .figma.json. This builds that file. It decides nothing:
 *  the same reason the renderer, the PNG exporter and the review all read the
 *  sheet rather than each holding an opinion.
 *
 *  Two earlier routes each lost something. Dragging SVG in is an import --
 *  masks flatten, and a face Figma lacks is substituted and then squeezed to
 *  keep the original advance width, which reads as skewed type. Driving the
 *  Figma MCP builds properly but runs server-side, where Quiet Sans is not
 *  among its 1,949 families even though it is installed on the designer's
 *  machine.
 *
 *  A plugin runs inside the app, so the fonts are the ones the designer has.
 *  And it takes a FILE rather than fetching: no network permission, nothing
 *  to be running, nothing to keep in step.
 */
import type { Clip, Doc, Layer, MotionFrameTracks, Variant } from './brief';
import { repeatTracks, timelineLength } from './repeat';
import { linearPaint } from './gradient';

figma.showUI(__html__, { width: 400, height: 560, themeColors: true });
// The open file's name, so the panel can say when it isn't this campaign's.
figma.ui.postMessage({ type: 'file', name: figma.root.name });

/** Bumped by hand on every change to the font-matching logic below, purely so
 *  a "same error" report can say for certain whether Figma reloaded this
 *  build or is still running a cached one -- the error text itself is
 *  otherwise identical either way and that ambiguity already cost a round
 *  trip once. */
const BUILD = 'flip-1';

const rgb = (h: string) => ({
  r: parseInt(h.slice(1, 3), 16) / 255,
  g: parseInt(h.slice(3, 5), 16) / 255,
  b: parseInt(h.slice(5, 7), 16) / 255,
});

/** Figma writes a weight's style name several ways and a machine has only
 *  some of them. These are spellings of the SAME weight, not fallbacks to a
 *  lighter one -- a display line set 200 lighter than it was drawn is a
 *  different design, and the point of this plugin is that it is not. */
const SAME: Record<number, string[]> = {
  900: ['Black', 'Heavy'],
  800: ['ExtraBold', 'Extra Bold', 'Extrabold', 'Ultra Bold', 'UltraBold'],
  700: ['Bold'],
  600: ['SemiBold', 'Semi Bold', 'Semibold', 'Demi Bold', 'DemiBold'],
  500: ['Medium'],
  400: ['Regular', 'Book', 'Normal'],
  300: ['Light'],
};

/** This build's face names (doc.faces), for every text layer and run. */
let FACES: Record<string, string> = {};

function faceFor(family: string, weight: number, have: FontName[], named = FACES[`${family} ${weight}`]): FontName | null {
  // The face the studio draws it with, by its own name (Flama 550 is "Book", not a rounded 600's "SemiBold").
  const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '');
  if (named) {
    const f = have.find(x => x.family === family && norm(x.style) === norm(named));
    return f ?? null;
  }
  const want = Math.round(weight / 100) * 100;
  for (const style of SAME[want] ?? SAME[400])
    for (const f of have) if (f.family === family && f.style === style) return f;
  // "ExtraBold" is this plugin's own label for 800, not every family's --
  // confirmed live (JSON-dumped FontName, not a reconstructed string, after
  // an earlier guess misread a concatenated "family style" display as the
  // weight being its own separate family): a real install names this style
  // "Black" under the ordinary SAME family, same shape as every other
  // weight, Figma just calls it something this plugin didn't try. Still an
  // exact family match -- only the list of acceptable style names widens.
  if (want === 800)
    for (const style of SAME[900])
      for (const f of have) if (f.family === family && f.style === style) return f;
  return null;
}

/** Every face the document asks for, or a refusal naming the ones missing.
 *
 *  It stops rather than substituting. Substituting is how a campaign ends up
 *  looking wrong without anyone being told -- and it was told, in an earlier
 *  route, by the type coming out visibly squeezed. A designer who is missing
 *  Quiet Sans needs to install Quiet Sans, not receive an approximation of it. */
async function loadFaces(doc: Doc): Promise<FontName[]> {
  const have = await figma.listAvailableFontsAsync().then(f => f.map(x => x.fontName));
  const want = new Map<string, { family: string; weight: number }>();
  for (const v of doc.variants) for (const l of v.layers) if (l.type === 'text')
    want.set(l.font + '|' + l.weight, { family: l.font, weight: l.weight });

  const found: FontName[] = [];
  const missing: string[] = [];
  for (const w of want.values()) {
    const named = doc.faces?.[`${w.family} ${w.weight}`];
    const fn = faceFor(w.family, w.weight, have, named);
    if (fn) found.push(fn); else missing.push(named ? `${w.family} ${named}` : `${w.family} ${w.weight}`);
  }
  if (missing.length) {
    // Purely informational -- lists what IS installed under a similar name,
    // if anything, so a real mismatch can be fixed precisely instead of
    // guessed at. It does not change which face gets used: a wrong guess
    // here previously substituted a different font's metrics into the whole
    // layout, which is what corrupted an entire export (missing text, cropped
    // logos, overlap) the one time this fell back automatically instead of
    // just naming the mismatch and stopping.
    const clue = have.filter(f => missing.some(n =>
      f.family.toLowerCase().includes(n.toLowerCase().split(' ')[0])));
    // JSON.stringify, not a reconstructed "family style" string -- that
    // reconstruction already guessed wrong once (an empty or oddly-spaced
    // style field reads identically to a normal one once pasted back
    // together, so the real family/style split was never actually visible).
    throw Error(`[${BUILD}] Missing font${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.\n\n`
      + (clue.length ? `Figma does list something with a similar name:\n`
          + clue.map(f => JSON.stringify(f)).join('\n')
          + `\n\nIf that's meant to be it, tell Claude these exact names.\n\n`
        : '')
      + `In Figma web, install the licensed font files and Figma Font Installer, `
      + `or upload licensed TTF/OTF faces to your Figma account or organisation. `
      + `Reload Figma, then run this again. Nothing was built — `
      + `substituting a face would change the design without saying so.`);
  }

  await Promise.all(found.map(fn => figma.loadFontAsync(fn)));
  return found;
}

function makeNode(l: Layer, images: Record<string, string>, vectors: Record<string, string>,
                  have: FontName[]): SceneNode {
  if (l.type === 'clip') {
    // A container that cuts what's put in it: its box (and rounded corners),
    // and where it isn't a rectangle, its outline as a mask in a group
    // ("shape"). A mask cuts the siblings above it only "until it reaches a
    // frame ... with clip content on" (Figma's Masks help) -- and every
    // picture is such a frame (it crops to its own box), so a photo placed
    // beside the mask was never cut. What's inside therefore goes into one
    // plain group ("content") above the mask: the mask cuts that group
    // whole, clipping frames and all. Group children are placed in the
    // frame's own px, so placement is unchanged.
    const f = figma.createFrame();
    f.resize(Math.max(1, l.width), Math.max(1, l.height));
    f.fills = [];
    f.clipsContent = true;
    // An email's slice (the studio's slices.ts): one image of the email team's, set to export as JPG at 1x -- a PLP
    // card's logo file as PNG.
    if (l.slice) f.exportSettings = [{ format: l.slice === 'PNG' ? 'PNG' : 'JPG', constraint: { type: 'SCALE', value: 1 } }];
    if (l.radius) f.cornerRadius = Math.min(l.radius, Math.min(l.width, l.height) / 2);
    if (l.path) {
      const mask = cutout(l.path, l.width, l.height, '#000000');
      mask.name = 'mask';
      f.appendChild(mask);
      figma.group([mask], f).name = 'shape';
      mask.isMask = true;
    }
    return f;
  }
  if (l.type === 'text') {
    const t = figma.createText();
    const fn = faceFor(l.font, l.weight, have);
    if (!fn) throw Error(`Font vanished between checking and building: ${l.font} ${l.weight}`);
    t.fontName = fn;
    t.characters = l.text;
    t.fontSize = Math.max(1, l.size);
    t.lineHeight = { unit: 'PIXELS', value: Math.max(1, l.lineHeight) };
    t.letterSpacing = { unit: 'PIXELS', value: l.letterSpacing };
    t.fills = [{ type: 'SOLID', color: rgb(l.colour) }];
    if (l.underline) t.textDecoration = 'UNDERLINE';
    for (const run of l.runs ?? []) {
      if (run.weight) {
        const face = faceFor(l.font, run.weight, have);
        if (face) t.setRangeFontName(run.from, run.to, face);
      }
      if (run.colour) t.setRangeFills(run.from, run.to, [{ type: 'SOLID', color: rgb(run.colour) }]);
    }
    // The frame hugs its type rather than being resized to the measured box.
    //
    //   A fixed-width frame is re-broken by Figma's own shaping, and a line
    //   the browser fitted by half a pixel comes back as two -- a tile reading
    //   'Men's / Tops' where the studio shows 'Men's Tops'. The browser's
    //   breaks are already in the string, so the frame only has to keep them.
    //   What it costs is the box: build() puts the hugged frame back inside
    //   the measured one by its alignment.
    t.textAutoResize = 'WIDTH_AND_HEIGHT';
    t.textAlignHorizontal = (l.align || 'left').toUpperCase() as TextNode['textAlignHorizontal'];
    // Its box the capitals, as the studio sets it: the studio measured that box.
    if (l.trim) t.leadingTrim = 'CAP_HEIGHT';
    return t;
  }

  if (l.type === 'motion') {
    // One clipped frame holding every picture, the first at the bottom: what a designer
    // builds by hand for a GIF. The keyframes go on once it is in the page (`animate`).
    const f = figma.createFrame();
    f.name = 'GIF';
    f.resize(Math.max(1, l.width), Math.max(1, l.height));
    f.fills = [];
    f.clipsContent = true;
    if (l.radius) f.cornerRadius = Math.min(l.radius, Math.min(l.width, l.height) / 2);
    l.frames.forEach((fr, i) => {
      const art = figma.createRectangle();
      art.name = `GIF frame ${i + 1}`;
      art.resize(fr.draw.width, fr.draw.height);
      art.x = fr.draw.x - l.x; art.y = fr.draw.y - l.y;
      const hash = images[fr.src];
      art.fills = hash ? [fr.video ? { type: 'VIDEO', videoHash: hash, scaleMode: 'FILL' } : { type: 'IMAGE', imageHash: hash, scaleMode: 'FILL' }]
        : [{ type: 'SOLID', color: { r: 0.85, g: 0.85, b: 0.85 } }];
      f.appendChild(art);
    });
    return f;
  }

  if (l.type === 'video') {
    // As a photograph is: a frame cut to the slot, the clip inside it where the studio draws it, a video fill that
    // plays in Figma (and can be swapped for another clip like any fill).
    const box = figma.createFrame();
    box.name = 'Video';
    box.resize(Math.max(1, l.width), Math.max(1, l.height));
    box.fills = [];
    box.clipsContent = true;
    if (l.radius) box.cornerRadius = Math.min(l.radius, Math.min(l.width, l.height) / 2);
    const art = figma.createRectangle();
    art.name = 'Replace this video';
    art.resize(Math.max(1, l.draw.width), Math.max(1, l.draw.height));
    art.x = l.draw.x - l.x; art.y = l.draw.y - l.y;
    const hash = images[l.src];
    art.fills = hash ? [{ type: 'VIDEO', videoHash: hash, scaleMode: 'FILL' }] : [{ type: 'SOLID', color: { r: 0.85, g: 0.85, b: 0.85 } }];
    box.appendChild(art);
    return box;
  }

  if (l.type === 'image') {
    // A clipping frame holding the picture, rather than a fill on a
    // rectangle. The inner node is then a thing a designer can select and
    // swap for a different shot without rebuilding the asset around it.
    const box = figma.createFrame();
    box.resize(l.width, l.height);
    box.fills = [];
    box.clipsContent = true;
    if (l.radius) box.cornerRadius = l.radius;

    const svg = vectors[l.src];
    if (svg) {
      const art = figma.createNodeFromSvg(svg);
      art.name = l.name;
      if (l.brightness !== undefined) dim(art, l.brightness);
      art.resize(l.draw.width, l.draw.height);
      art.x = l.draw.x - l.x; art.y = l.draw.y - l.y;
      box.appendChild(art);
      return box;
    }

    const art = figma.createRectangle();
    art.name = 'Replace this photograph';
    // The draw rectangle is where the picture has to sit to cover the box at
    // its own aspect. Asking Figma to FILL the box instead is what skewed
    // every photograph in the SVG route.
    art.resize(l.draw.width, l.draw.height);
    art.x = l.draw.x - l.x; art.y = l.draw.y - l.y;
    const hash = images[l.src];
    // A mirrored photo: the same picture, its fill flipped left for right.
    art.fills = hash
      ? [l.flip ? { type: 'IMAGE', imageHash: hash, scaleMode: 'CROP', imageTransform: [[-1, 0, 1], [0, 1, 0]] }
        : { type: 'IMAGE', imageHash: hash, scaleMode: 'FILL' }]
      : [{ type: 'SOLID', color: { r: 0.85, g: 0.85, b: 0.85 } }];
    box.appendChild(art);

    if (l.clip) {
      // A mask, not a rounded corner. Figma masks by the alpha of whichever
      // node carries isMask, so the staircase goes in as a path with the
      // photograph grouped above it -- otherwise the signature window lands
      // in Figma as a rectangular photograph and the shape is simply gone.
      //
      // The outline stays OUT of that group: a mask eats its siblings, and
      // tracing the mask's own edge from inside it loses half the stroke.
      const mask = cutout(l.clip, l.width, l.height, '#000000');
      mask.name = 'mask';
      box.insertChild(0, mask);
      figma.group([mask, art], box).name = 'window';
      mask.isMask = true;
      if (l.clip.stroke) {
        const line = cutout(l.clip, l.width, l.height, 'none',
                            l.clip.stroke, l.clip.strokeWidth);
        line.name = 'outline';
        box.appendChild(line);
      }
    }
    return box;
  }

  if (l.clip) {
    // A mark from the graphics library -- its own path, not the coloured
    // rectangle around it, the same tool as the photo's stepped window.
    const shape = cutout(l.clip, l.width, l.height, l.fill);
    shape.name = l.name;
    shape.opacity = l.opacity ?? 1;
    return shape;
  }

  const r = figma.createRectangle();
  r.resize(l.width, l.height);
  // Its colour, then its gradients over it -- Figma's last fill is the top one, CSS's first gradient is.
  r.fills = [...(l.fill ? [{ type: 'SOLID' as const, color: rgb(l.fill), opacity: l.opacity ?? 1 }] : []),
    ...(l.gradients ?? []).slice().reverse().map(g => linearPaint(g, l.width, l.height))];
  if (l.radius) r.cornerRadius = Math.min(l.radius, Math.min(l.width, l.height) / 2);
  return r;
}

/** Put the Motion keyframes on a GIF frame's pictures. Keyframes need the node in the page,
 *  so this runs after the layers are placed. `tracks` is already repeated to the timeline's
 *  length (repeat.ts). Holds repeat their value in the track, so a still stays still whichever
 *  end of a segment Figma reads the easing from. */
function animate(gif: FrameNode, tracks: MotionFrameTracks[]): void {
  const pictures = gif.children.filter(c => c.type === 'RECTANGLE' && c.name.startsWith('GIF frame ')) as RectangleNode[];
  for (const { index, tracks: byField } of tracks) for (const { field, keyframes } of byField) {
    const value = (v: number | { x: number; y: number }): KeyframeValue =>
      typeof v === 'number' ? { type: 'FLOAT', value: v } : { type: 'VECTOR', value: v };
    pictures[index].applyManualKeyframeTrack({ type: 'PROPERTY', name: field }, {
      baseValue: value(keyframes[0].value),
      keyframes: keyframes.map(k => ({ timelinePosition: k.t, value: value(k.value), easing: { type: k.easing } })),
    });
    // At rest (the timeline not playing) Figma shows the layer's own opacity: make it the
    // track's at 0, so the canvas shows the GIF's first picture, as the studio does.
    if (field === 'OPACITY' && typeof keyframes[0].value === 'number') pictures[index].opacity = keyframes[0].value;
  }
}

/** CSS brightness() on vector artwork: every solid fill and stroke's colour
 *  scaled by it, so a white logo the studio shows charcoal arrives charcoal. */
function dim(node: SceneNode, k: number) {
  const scale = (paints: readonly Paint[]) => paints.map(p => p.type === 'SOLID'
    ? { ...p, color: { r: p.color.r * k, g: p.color.g * k, b: p.color.b * k } } : p);
  if ('fills' in node && Array.isArray(node.fills)) node.fills = scale(node.fills);
  if ('strokes' in node && Array.isArray(node.strokes)) node.strokes = scale(node.strokes);
  if ('children' in node) for (const kid of node.children) dim(kid, k);
}

/** The clip's path as a node the size of the box it cuts. */
function cutout(c: Clip, w: number, h: number, fill: string,
                stroke?: string, weight?: number): FrameNode {
  const n = figma.createNodeFromSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" `
    + `viewBox="0 0 ${c.view[0]} ${c.view[1]}" preserveAspectRatio="none">`
    + `<path d="${c.path}" fill="${fill}"`
    + (stroke ? ` stroke="${stroke}" stroke-width="${weight ?? 7}"` : '')
    + `/></svg>`);
  n.x = 0; n.y = 0;
  return n;
}

/** Consecutive layers sharing a group name (and container) become a group,
 *  in place. Only consecutive ones, so the stacking order is never rearranged. */
/** Each button and brand logo as a component, where it was drawn: its outermost nodes grouped in place and made a
 *  component -- a button's label its editable Label property. A part whose pieces sit in different containers stays as
 *  drawn (grouping it would move them). */
function componentize(nodes: SceneNode[], layers: Layer[]) {
  const parts = new Map<string, { kind: 'button' | 'logo'; nodes: SceneNode[] }>();
  layers.forEach((l, i) => {
    if (!l.component || !nodes[i]) return;
    const p = parts.get(l.component.id) ?? { kind: l.component.kind, nodes: [] };
    p.nodes.push(nodes[i]); parts.set(l.component.id, p);
  });
  for (const p of parts.values()) {
    const all = new Set<BaseNode>(p.nodes);
    const inside = (n: BaseNode) => { for (let up = n.parent; up; up = up.parent) if (all.has(up)) return true; return false; };
    const top = p.nodes.filter(n => !n.removed && !inside(n));
    const parent = top[0]?.parent;
    if (!parent || !('children' in parent) || top.some(n => n.parent !== parent)) continue;
    // Figma keeps no component inside another: a logo drawn inside a button (a PLP card's logo + text + CTA) stays
    // part of the button's component.
    if (top.some(n => { for (let up = n.parent; up; up = up.parent) if (up.type === 'COMPONENT') return true; return false; })) continue;
    const holder = parent as BaseNode & ChildrenMixin;
    const index = Math.min(...top.map(n => holder.children.indexOf(n)));
    const comp = figma.createComponentFromNode(top.length === 1 ? top[0] : figma.group(top, holder, index));
    const label = p.kind === 'button' ? comp.findOne(n => n.type === 'TEXT') as TextNode | null : null;
    comp.name = p.kind === 'logo' ? 'Logo' : `Button${label?.characters ? ` · ${label.characters.trim()}` : ''}`;
    if (label) label.componentPropertyReferences = { characters: comp.addComponentProperty('Label', 'TEXT', label.characters) };
  }
}

function groupRuns(nodes: SceneNode[], layers: Layer[]) {
  const runs: SceneNode[][] = [];
  let run: SceneNode[] = [], name = '';
  for (let i = 0; i < layers.length; i++) {
    const g = layers[i].group || '';
    const same = run.length && nodes[i].parent === run[0].parent;
    if (g !== name || !same) { if (run.length > 1) runs.push(run); run = []; name = g; }
    if (g) run.push(nodes[i]);
  }
  if (run.length > 1) runs.push(run);
  for (const r of runs) {
    const into = r[0].parent as FrameNode;
    figma.group(r, into, into.children.indexOf(r[0])).name = layers[nodes.indexOf(r[0])].group!;
  }
}

/** The layer's opacity, blur and shadows, as Figma effects. */
function look(node: SceneNode, l: Layer) {
  if (l.fade !== undefined && 'opacity' in node) node.opacity = l.fade;
  const effects: Effect[] = [];
  for (const s of l.shadows ?? []) effects.push({ type: s.inner ? 'INNER_SHADOW' : 'DROP_SHADOW',
    color: { ...rgb(s.color), a: s.alpha }, offset: { x: s.x, y: s.y }, radius: s.blur, spread: s.spread ?? 0,
    visible: true, blendMode: 'NORMAL' });
  if (l.blur) effects.push({ type: 'LAYER_BLUR', blurType: 'NORMAL', radius: l.blur, visible: true });
  if (effects.length && 'effects' in node) node.effects = effects;
  // A shadow that multiplies over a photo, a texture that screens: Figma's
  // own name for the CSS one ('color-burn' -> 'COLOR_BURN').
  if (l.blend && 'blendMode' in node) node.blendMode = l.blend.toUpperCase().replace(/-/g, '_') as BlendMode;
}

/** A container's centre and turn in the frame's px, and its size; `into` is
 *  where its contents go -- the frame, or the masked group in it, where they
 *  are gathered in one `content` group (made with the first of them: a
 *  group can't be empty). */
type Holder = { node: FrameNode; into: FrameNode | GroupNode; content?: GroupNode;
  cx: number; cy: number; rot: number; w: number; h: number };

/** Where a clip container's contents go: its masked group when it has one. */
const contentOf = (f: FrameNode): FrameNode | GroupNode =>
  f.children.find((c): c is GroupNode => c.type === 'GROUP' && c.name === 'shape') ?? f;

/** Puts a node of size w x h with its centre at `at` (frame px), turned
 *  `at.rot` degrees, into its container's own px: the centre moved into the
 *  container (un-turned by its turn), the turn made relative to it. The
 *  angle is CSS's, NOT negated: this matrix is CSS's own rotate() in the
 *  same y-down space. A text node hugs its type, so it turns about its own
 *  centre, which keeps a centred or right-aligned run where it was. */
function place(node: SceneNode, at: { cx: number; cy: number; rot: number }, w: number, h: number, holder?: Holder) {
  let x = at.cx, y = at.cy, rot = at.rot;
  if (holder) {
    const a = -holder.rot * Math.PI / 180, dx = at.cx - holder.cx, dy = at.cy - holder.cy;
    x = dx * Math.cos(a) - dy * Math.sin(a) + holder.w / 2;
    y = dx * Math.sin(a) + dy * Math.cos(a) + holder.h / 2;
    rot = at.rot - holder.rot;
  }
  const r = rot * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
  node.relativeTransform = [[c, -sn, x - c * w / 2 + sn * h / 2], [sn, c, y - sn * w / 2 - c * h / 2]];
}

async function build(doc: Doc, clips: Record<string, Uint8Array> = {}): Promise<{ frames: number; page: string }> {
  if (!doc || doc.schema !== 'sac-studio/1' || !Array.isArray(doc.variants) || !doc.variants.length)
    throw Error('That is not a CDP Studio export: choose the Figma zip CDP Studio exported.');
  for (const v of doc.variants) {
    if (!Array.isArray(v.layers)) throw Error(`${v.name}: no layers.`);
    // A sanity bound, not Figma's: a long email grows past 8192 (Bump 2's
    // brand tiles add a row for every two brands the brief names).
    if (!(v.width > 0 && v.height > 0 && v.width <= 32768 && v.height <= 32768))
      throw Error(`${v.name}: ${v.width}x${v.height} is not a frame size.`);
  }

  const missingMedia = new Set<string>();
  for (const v of doc.variants) for (const l of v.layers) {
    if (l.type === 'image' && !(l.src in (doc.assets || {}))
      && !(l.src in (doc.vectors || {}))) missingMedia.add(l.src);
    if (l.type === 'motion') for (const fr of l.frames) if (!(fr.src in (doc.assets || {}))) missingMedia.add(fr.src);
  }
  if (missingMedia.size)
    throw Error(`${missingMedia.size} images are missing from this export. `
      + `Export the campaign from CDP Studio again. First missing: ${missingMedia.values().next().value}`);

  FACES = doc.faces ?? {};
  const have = await loadFaces(doc);

  const images: Record<string, string> = {};
  for (const src of Object.keys(doc.assets || {}))
    images[src] = figma.createImage(figma.base64Decode(doc.assets[src])).hash;
  // The zip's video clips, made Figma videos (a paid plan's video fill), kept by their names beside the images'.
  for (const name of doc.videos ?? []) {
    const bytes = clips[name];
    if (!bytes) throw Error(`The zip is missing a video: ${name}. Download the Figma zip again.`);
    images[name] = (await figma.createVideoAsync(bytes)).hash;
  }

  const from = figma.currentPage;
  const page = figma.createPage();
  // A new page each import; the same version imported again is numbered, never a second page of the same name.
  const base = `${doc.project.name} · #${doc.project.revision}`;
  const taken = new Set(figma.root.children.map(p => p.name));
  let pageName = base;
  for (let k = 2; taken.has(pageName); k++) pageName = `${base} (${k})`;
  page.name = pageName;
  await figma.setCurrentPageAsync(page);

  const made: FrameNode[] = [];
  try {
    let x = 0, y = 0, rowTall = 0;
    for (let i = 0; i < doc.variants.length; i++) {
      const v: Variant = doc.variants[i];
      const frame = figma.createFrame();
      made.push(frame);
      frame.name = v.name;
      frame.resize(v.width, v.height);
      frame.clipsContent = true;
      frame.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
      // Identity in the file, so a board can say which campaign and which
      // version of it this came from without anyone keeping a note.
      frame.setPluginData('sac-email-studio', JSON.stringify({
        project: doc.project.id, variant: v.id, revision: doc.project.revision,
      }));

      // Every layer's box is in the frame's px; a clip is a container, and
      // what's inside it is placed in that container's own px (and turn).
      const clips = new Map<number, Holder>();
      const nodes: SceneNode[] = [];
      const gifs: { node: FrameNode; l: Extract<Layer, { type: 'motion' }> }[] = [];
      for (const l of v.layers) {
        const node = makeNode(l, images, doc.vectors || {}, have);
        const holder = l.parent !== undefined ? clips.get(l.parent) : undefined;
        (holder?.content ?? holder?.into ?? frame).appendChild(node);
        node.name = l.name;
        const w = node.width, h = node.height;
        let left = l.x, top = l.y;
        if (l.type === 'text') {
          // It hugs, so it is put back where the studio had it rather than
          // against the corner of the box that was measured around it.
          if (l.align === 'center') left = l.x + (l.width - w) / 2;
          else if (l.align === 'right') left = l.x + l.width - w;
          top = l.y + (l.height - h) / 2;
        }
        const at = { cx: left + w / 2, cy: top + h / 2, rot: l.rotation ?? 0 };
        place(node, at, w, h, holder);
        if (holder && !holder.content && holder.into.type === 'GROUP') {
          holder.content = figma.group([node], holder.into);
          holder.content.name = 'content';
        }
        if (l.type === 'clip' && node.type === 'FRAME') {
          clips.set(l.n, { node, into: contentOf(node), ...at, w, h });
          // The outline goes beside the container, not in it: its mask would
          // cut away the outer half of the stroke.
          if (l.stroke && l.path) {
            const line = cutout(l.path, w, h, 'none', l.stroke, l.strokeWidth);
            line.name = 'outline';
            const into = node.parent as FrameNode | GroupNode;
            into.insertChild(into.children.indexOf(node) + 1, line);
            line.relativeTransform = node.relativeTransform;
          }
        }
        look(node, l);
        node.setPluginData('sac-layer', String(l.n));
        nodes.push(node);
        if (l.type === 'motion' && node.type === 'FRAME') gifs.push({ node, l });
      }
      groupRuns(nodes, v.layers);
      componentize(nodes, v.layers);

      // Keyframes last: the nodes are where they stay. The frame has one timeline, as long as the
      // loops' common multiple, and each GIF repeats inside it, so two GIFs each loop on their own.
      const { seconds } = timelineLength(gifs.map(g => g.l));
      for (const { node, l } of gifs) animate(node, l.frames.length > 1 ? repeatTracks(l.tracks, l.duration, seconds) : l.tracks);
      if (seconds > 0) {
        const first = gifs[0].node.children[0] as RectangleNode;
        const [timeline] = first.timelines;
        if (timeline) first.setTimelineDuration(timeline.id, seconds);
      }

      if (i % 4 === 0 && i) { x = 0; y += rowTall + 160; rowTall = 0; }
      frame.x = x; frame.y = y;
      x += v.width + 160;
      rowTall = Math.max(rowTall, v.height);
      page.appendChild(frame);
    }
  } catch (e) {
    // All or nothing. A half-built page is worse than none: it looks finished. The open page can't be removed, so
    // the one the import started on is opened first -- and the build's own error is the one reported.
    try {
      await figma.setCurrentPageAsync(from);
      for (const f of made) if (!f.removed) f.remove();
      page.remove();
    } catch { /* left for the designer to delete */ }
    throw e;
  }

  figma.currentPage.selection = made;
  figma.viewport.scrollAndZoomIntoView(made);
  return { frames: made.length, page: page.name };
}

figma.ui.onmessage = async (msg: { type: string; document?: Doc; videos?: Record<string, Uint8Array> }) => {
  if (msg.type !== 'build' || !msg.document) return;
  try {
    const out = await build(msg.document, msg.videos ?? {});
    figma.ui.postMessage({ ok: true,
      message: `${out.frames} frames built on the new page “${out.page}”. Text is text, photos and videos can be `
             + `swapped, and buttons and logos are components (a button's label is its Label property).` });
  } catch (e) {
    figma.ui.postMessage({ ok: false, message: e instanceof Error ? e.message : String(e) });
  }
};
