/** The picture at time t, and nothing else.
 *
 *  `load(recipe)` builds the DOM once and waits for every image to decode;
 *  `draw(t)` then sets transforms and opacities from `stateAt` and resolves
 *  after two animation frames, so a screenshot taken when it resolves shows
 *  exactly that time. No CSS transition or animation is used anywhere: a
 *  screenshot of a half-finished CSS animation is not reproducible. */
import { stateAt, clipElapsed } from '../timeline.mjs';

const $ = (tag, css = {}, parent) => {
  const el = document.createElement(tag);
  Object.assign(el.style, css);
  parent?.append(el);
  return el;
};
const px = n => `${n}px`;
const seek = (v, to) => new Promise(res => {
  if (Math.abs(v.currentTime - to) < 0.001) return res();
  const done = () => { v.removeEventListener('seeked', done); clearTimeout(t); res(); };
  const t = setTimeout(done, 3000);          // a clip that never answers must not hang the export
  v.addEventListener('seeked', done); v.currentTime = to;
});
const frames2 = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

let R, cells = [], videos = [], dots = [], canvas;

/** Where an image sits inside its cell: the box it is drawn in. */
function boxOf(im, cellW, cellH, spec) {
  const nw = im.videoWidth || im.naturalWidth, nh = im.videoHeight || im.naturalHeight;
  const k = (spec.fit === 'cover' ? Math.max : Math.min)(cellW / nw, cellH / nh) * spec.scale;
  const w = nw * k, h = nh * k;
  return { x: (cellW - w) / 2 + spec.dx, y: (cellH - h) / 2 + spec.dy, w, h };
}

/** The product's own outline inside its image box: the bounding box of the
 *  pixels that are not transparent, so a shadow sits under the goggles and not
 *  under the empty margin of a square export. An opaque image has no outline
 *  to find, so its whole box stands in. */
function productBox(im, box) {
  if (!im.naturalWidth) return box;
  const S = 256, k = S / Math.max(im.naturalWidth, im.naturalHeight);
  const cw = Math.max(1, Math.round(im.naturalWidth * k)), ch = Math.max(1, Math.round(im.naturalHeight * k));
  const c = Object.assign(document.createElement('canvas'), { width: cw, height: ch });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, cw, ch);
  const d = g.getImageData(0, 0, cw, ch).data;
  let x0 = cw, y0 = ch, x1 = -1, y1 = -1, clear = 0;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    if (d[(y * cw + x) * 4 + 3] > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    else clear++;
  }
  if (x1 < 0 || clear < cw * ch * 0.02) return box;
  return { x: box.x + (x0 / cw) * box.w, y: box.y + (y0 / ch) * box.h,
    w: ((x1 - x0 + 1) / cw) * box.w, h: ((y1 - y0 + 1) / ch) * box.h };
}

function shadowFor(spec, box, cell) {
  const o = spec.shadowOpts;
  if (spec.shadow === 'contact') {
    // The flat ellipse the Figma slides carry under each product.
    const w = box.w * 0.9 * o.spread, h = Math.max(8, box.h * 0.07 * o.spread);
    $('div', { position: 'absolute', left: px(box.x + (box.w - w) / 2), top: px(box.y + box.h - h * 0.35), width: px(w), height: px(h),
      borderRadius: '50%', background: `rgba(0,0,0,${o.opacity})`, filter: `blur(${o.blur / 2}px)` }, cell);
  }
}

export async function load(recipe) {
  R = recipe; cells = []; videos = []; dots = [];
  canvas = document.getElementById('canvas');
  canvas.replaceChildren();
  const { w, h, background } = R.canvas;
  Object.assign(canvas.style, { width: px(w), height: px(h),
    background: background.type === 'color' ? background.value : 'transparent' });
  // A canvas with no background must leave the page itself clear, or the screenshot is opaque.
  document.documentElement.style.background = background.type === 'none' ? 'transparent' : '';
  document.body.style.background = background.type === 'none' ? 'transparent' : '#000';
  if (background.type === 'image') {
    const bg = $('img', { left: 0, top: 0, width: px(w), height: px(h) }, canvas);
    bg.src = `/f?p=${encodeURIComponent(background.value)}`;
    await bg.decode();
  }

  // Static layers first: they sit under the slot, like the header around it.
  for (const s of R.static) {
    const css = { left: px(s.x ?? 0), top: px(s.y ?? 0) };
    if (s.type === 'image') {
      const el = $('img', { ...css, width: px(s.w), height: px(s.h) }, canvas);
      el.src = `/f?p=${encodeURIComponent(s.src)}`; await el.decode();
    } else if (s.type === 'text') {
      $('div', { ...css, width: px(s.w ?? w), color: s.color ?? '#fff', fontSize: px(s.fontSize ?? 32),
        fontWeight: s.weight ?? 700, textAlign: s.align ?? 'left', fontFamily: s.font ?? 'Helvetica, Arial, sans-serif',
        lineHeight: s.lineHeight ?? 1.15, whiteSpace: 'pre-wrap' }, canvas).textContent = s.text;
    } else if (s.type === 'html') {
      $('div', { ...css, width: px(s.w ?? w), height: s.h ? px(s.h) : 'auto' }, canvas).innerHTML = s.html;
    }
  }

  const { slot } = R;
  // A framed slot crops what slides past its edge; a header or a cutout on a
  // header is free to travel the whole canvas.
  const host = $('div', { left: px(slot.x), top: px(slot.y), width: px(slot.w), height: px(slot.h),
    overflow: R.form === 'frame' ? 'hidden' : 'visible' }, canvas);
  for (const spec of R.images) {
    const cell = $('div', { left: 0, top: 0, width: px(slot.w), height: px(slot.h), visibility: 'hidden' }, host);
    cell.className = 'cell';
    if (spec.background === 'color') cell.style.background = spec.bgColor;
    const video = spec.kind === 'video';
    const im = $(video ? 'video' : 'img', {}, cell);
    if (video) {
      Object.assign(im, { muted: true, playsInline: true, preload: 'auto' });
      im.src = `/f?p=${encodeURIComponent(spec.src)}`;
      await new Promise((ok, bad) => { im.onloadeddata = ok; im.onerror = () => bad(new Error(`cannot decode video ${spec.src}`)); });
    } else {
      im.src = `/f?p=${encodeURIComponent(spec.src)}`;
      await im.decode();
    }
    videos.push(video ? im : null);
    const box = boxOf(im, slot.w, slot.h, spec);
    Object.assign(im.style, { left: px(box.x), top: px(box.y), width: px(box.w), height: px(box.h) });
    if (spec.shadow === 'drop') {
      const o = spec.shadowOpts;
      im.style.filter = `drop-shadow(0 ${o.offsetY}px ${o.blur}px rgba(0,0,0,${o.opacity}))`;
    } else { shadowFor(spec, video ? box : productBox(im, box), cell); cell.append(im); }   // contact: an ellipse under the product, beneath the image
    cells.push(cell);
  }

  const ind = R.indicator;
  if (ind.type !== 'none') {
    const n = R.images.length, gap = 14, d = ind.type === 'dots' ? 10 : 22;
    const row = $('div', { left: px(slot.x), width: px(slot.w), display: 'flex', justifyContent: 'center', gap: px(gap),
      top: px(ind.position === 'above-slot' ? slot.y - 28 : slot.y + slot.h + 18) }, canvas);
    for (let i = 0; i < n; i++) {
      const dot = $('div', { position: 'static', width: px(d), height: px(d), borderRadius: '50%',
        background: ind.type === 'swatches' ? ind.colors[i] : '#fff', boxSizing: 'border-box' }, row);
      dots.push(dot);
    }
  }
  document.documentElement.dataset.ready = 'loaded';
}

/** Outgoing and incoming placement for a transition at eased progress p. */
function place(kind, dir, p, W, H) {
  const v = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
  const dx = v[0] * W, dy = v[1] * H;
  switch (kind) {
    // The incoming image slides in over a stationary outgoing one.
    case 'slide': return { out: { x: 0, y: 0, o: 1, s: 1 }, in: { x: -dx * (1 - p), y: -dy * (1 - p), o: 1, s: 1 } };
    // Both move as one strip -- the Figma carousel.
    case 'push': return { out: { x: dx * p, y: dy * p, o: 1, s: 1 }, in: { x: -dx * (1 - p), y: -dy * (1 - p), o: 1, s: 1 } };
    case 'fade': return { out: { x: 0, y: 0, o: 1 - p, s: 1 }, in: { x: 0, y: 0, o: p, s: 1 } };
    case 'zoom': return { out: { x: 0, y: 0, o: 1 - p, s: 1 + 0.15 * p }, in: { x: 0, y: 0, o: p, s: 0.85 + 0.15 * p } };
    default: return { out: { x: 0, y: 0, o: 1, s: 1 }, in: { x: 0, y: 0, o: 0, s: 1 } };
  }
}

const apply = (cell, p) => {
  cell.style.visibility = 'visible';
  cell.style.opacity = String(p.o);
  cell.style.transform = `translate(${p.x}px, ${p.y}px) scale(${p.s})`;
};

export async function draw(t) {
  const s = stateAt(R, t);
  cells.forEach(c => { c.style.visibility = 'hidden'; });
  // Park every clip at the instant this frame needs before it is drawn.
  const clips = [s.from, s.to].filter((i, k, a) => videos[i] && a.indexOf(i) === k);
  await Promise.all(clips.map(i => {
    const v = videos[i], spec = R.images[i], dur = v.duration || 1;
    const at = spec.start + clipElapsed(R, i, t);
    return seek(v, spec.loop ? at % dur : Math.min(at, dur - 0.05));
  }));
  if (s.from === s.to) apply(cells[s.from], { x: 0, y: 0, o: 1, s: 1 });
  else {
    const m = place(R.motion.transitions[s.from], R.motion.direction, s.progress, R.slot.w, R.slot.h);
    // The incoming image draws last, so it lands on top.
    apply(cells[s.from], m.out); apply(cells[s.to], m.in);
  }
  dots.forEach((d, i) => {
    const on = i === s.index;
    d.style.opacity = R.indicator.type === 'dots' ? (on ? '1' : '0.4') : (on ? '1' : '0.55');
    d.style.outline = R.indicator.type === 'swatches' && on ? '2px solid #fff' : 'none';
    d.style.outlineOffset = '2px';
  });
  await frames2();
  document.documentElement.dataset.drawn = String(t);
}

Object.assign(window, { load, draw });
document.documentElement.dataset.booted = '1';
