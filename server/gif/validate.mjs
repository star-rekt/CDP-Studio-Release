/** A recipe in, a complete recipe out -- or a thrown error naming the field.
 *
 *  The recipe is the whole modular surface: image inputs, how each one's
 *  background is treated, its shadow, and how the set animates. Unknown fields
 *  are rejected rather than ignored, so a typo ("transtion") fails loudly
 *  instead of silently producing a default animation. Numbers are clamped to
 *  ranges that keep a GIF email-safe. */

export const FORMS = ['header', 'frame', 'cutout'];
export const BACKGROUNDS = ['retain', 'cutout', 'color'];
export const SHADOWS = ['none', 'contact', 'drop'];
import { TRANSITIONS } from './transitions.mjs';
export { TRANSITIONS };
export const DIRECTIONS = ['left', 'right', 'up', 'down'];
export const EASES = ['linear', 'easeInOut'];
export const INDICATORS = ['none', 'dots', 'swatches'];
export const FITS = ['contain', 'cover'];
export const VIDEO_EXT = /\.(mp4|m4v|mov|webm)$/i;
export const KINDS = ['image', 'video'];

export const LIMITS = { images: [1, 12], hold: [0.1, 10], move: [0, 2], fps: [5, 20],
  frames: 120, canvas: [50, 4096], shadowBlur: [0, 80], shadowOffset: [-100, 100] };

const HEX = /^#[0-9a-fA-F]{6}$/;
const fail = (path, why) => { throw new Error(`recipe.${path}: ${why}`); };
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

function only(obj, allowed, path) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) fail(path ? `${path}.${k}` : k, 'unknown field');
}
const pick = (v, list, dflt, path) => {
  if (v === undefined) return dflt;
  if (!list.includes(v)) fail(path, `must be one of ${list.join(' | ')} (got ${JSON.stringify(v)})`);
  return v;
};
const num = (v, [lo, hi], dflt, path) => {
  if (v === undefined) return dflt;
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, `must be a number (got ${JSON.stringify(v)})`);
  return Math.min(hi, Math.max(lo, v));
};
const hex = (v, dflt, path) => {
  if (v === undefined) return dflt;
  if (typeof v !== 'string' || !HEX.test(v)) fail(path, `must be a #rrggbb colour (got ${JSON.stringify(v)})`);
  return v.toLowerCase();
};

function image(raw, i) {
  const p = `images[${i}]`;
  if (!isObj(raw)) fail(p, 'must be an object');
  only(raw, ['src', 'kind', 'start', 'loop', 'background', 'bgColor', 'shadow', 'shadowOpts', 'fit', 'scale', 'dx', 'dy', 'focus', 'hold'], p);
  const focus = raw.focus ?? {};
  if (!isObj(focus)) fail(`${p}.focus`, 'must be an object');
  only(focus, ['x', 'y'], `${p}.focus`);
  if (typeof raw.src !== 'string' || !raw.src) fail(`${p}.src`, 'is required (a file path)');
  const so = raw.shadowOpts ?? {};
  if (!isObj(so)) fail(`${p}.shadowOpts`, 'must be an object');
  only(so, ['opacity', 'blur', 'offsetY', 'spread'], `${p}.shadowOpts`);
  // A clip is recognised by its extension unless the recipe says otherwise.
  const kind = pick(raw.kind, KINDS, VIDEO_EXT.test(raw.src) ? 'video' : 'image', `${p}.kind`);
  const background = pick(raw.background, BACKGROUNDS, 'retain', `${p}.background`);
  if (kind === 'video' && background === 'cutout')
    fail(`${p}.background`, "'cutout' on a video needs per-frame matting, which is not built yet; use 'retain' or 'color' (a WebM with alpha already counts as a cutout)");
  if (kind === 'image' && (raw.start !== undefined || raw.loop !== undefined))
    fail(`${p}.${raw.start !== undefined ? 'start' : 'loop'}`, 'only applies to a video');
  const shadow = pick(raw.shadow, SHADOWS, 'none', `${p}.shadow`);
  // A shadow follows the product's outline, which only exists once the
  // background is gone. On a retained photo it would be a box.
  if (shadow !== 'none' && background === 'retain')
    fail(`${p}.shadow`, `'${shadow}' needs background 'cutout' or 'color'; a retained photo has no outline to shadow`);
  // This cell's own hold; absent means the recipe's shared `motion.hold`.
  const hold = raw.hold === undefined ? {} : { hold: num(raw.hold, LIMITS.hold, undefined, `${p}.hold`) };
  return { ...hold, src: raw.src, kind, start: num(raw.start, [0, 3600], 0, `${p}.start`),
    loop: raw.loop === undefined ? true : (typeof raw.loop === 'boolean' ? raw.loop : fail(`${p}.loop`, 'must be true or false')),
    background, bgColor: hex(raw.bgColor, '#000000', `${p}.bgColor`), shadow,
    shadowOpts: { opacity: num(so.opacity, [0, 1], 0.45, `${p}.shadowOpts.opacity`),
      blur: num(so.blur, LIMITS.shadowBlur, 14, `${p}.shadowOpts.blur`),
      offsetY: num(so.offsetY, LIMITS.shadowOffset, 10, `${p}.shadowOpts.offsetY`),
      spread: num(so.spread, [0.2, 2], 1, `${p}.shadowOpts.spread`) },
    fit: pick(raw.fit, FITS, 'contain', `${p}.fit`),
    scale: num(raw.scale, [0.1, 3], 1, `${p}.scale`),
    dx: num(raw.dx, [-2000, 2000], 0, `${p}.dx`), dy: num(raw.dy, [-2000, 2000], 0, `${p}.dy`),
    // The point of the picture (0-1 across and down) a cover crop keeps in the middle, as near as its edges allow.
    focus: { x: num(focus.x, [0, 1], 0.5, `${p}.focus.x`), y: num(focus.y, [0, 1], 0.5, `${p}.focus.y`) } };
}

export function validate(raw) {
  if (!isObj(raw)) fail('', 'must be an object');
  only(raw, ['name', 'dither', 'canvas', 'form', 'slot', 'images', 'motion', 'indicator', 'static'], '');

  const c = raw.canvas ?? fail('canvas', 'is required');
  only(c, ['w', 'h', 'background'], 'canvas');
  const bg = c.background ?? {};
  only(bg, ['type', 'value'], 'canvas.background');
  const bgType = pick(bg.type, ['color', 'image', 'none'], 'color', 'canvas.background.type');
  if (bgType === 'image' && typeof bg.value !== 'string') fail('canvas.background.value', 'must be an image path');
  const w = Math.round(num(c.w, LIMITS.canvas, undefined, 'canvas.w') ?? fail('canvas.w', 'is required'));
  const h = Math.round(num(c.h, LIMITS.canvas, undefined, 'canvas.h') ?? fail('canvas.h', 'is required'));

  const s = raw.slot ?? {};
  only(s, ['x', 'y', 'w', 'h'], 'slot');
  const slot = { x: Math.round(num(s.x, [0, w], 0, 'slot.x')), y: Math.round(num(s.y, [0, h], 0, 'slot.y')),
    w: Math.round(num(s.w, [1, w], w, 'slot.w')), h: Math.round(num(s.h, [1, h], h, 'slot.h')) };
  if (slot.x + slot.w > w || slot.y + slot.h > h) fail('slot', `${slot.w}x${slot.h} at ${slot.x},${slot.y} does not fit the ${w}x${h} canvas`);

  if (!Array.isArray(raw.images)) fail('images', 'must be a list');
  if (raw.images.length < LIMITS.images[0] || raw.images.length > LIMITS.images[1])
    fail('images', `needs ${LIMITS.images[0]}-${LIMITS.images[1]} images (got ${raw.images.length})`);

  const m = raw.motion ?? {};
  only(m, ['transition', 'transitions', 'direction', 'ease', 'hold', 'move', 'loop', 'fps'], 'motion');
  const transition = pick(m.transition, TRANSITIONS, 'slide', 'motion.transition');
  const motion = { transition, direction: pick(m.direction, DIRECTIONS, 'left', 'motion.direction'),
    ease: pick(m.ease, EASES, 'linear', 'motion.ease'),
    hold: num(m.hold, LIMITS.hold, 1.15, 'motion.hold'),
    // A cut has no travel time, whatever the recipe says.
    move: transition === 'cut' ? 0 : num(m.move, LIMITS.move, 0.3, 'motion.move'),
    loop: m.loop === undefined ? true : (typeof m.loop === 'boolean' ? m.loop : fail('motion.loop', 'must be true or false')),
    fps: num(m.fps, LIMITS.fps, 12.5, 'motion.fps') };
  // One transition per gap between clips; unnamed gaps use the general one.
  const gaps = raw.images.length - 1, named = m.transitions ?? [];
  if (!Array.isArray(named)) fail('motion.transitions', 'must be a list');
  if (named.length && named.length !== gaps) fail('motion.transitions', `needs one per gap between clips (${gaps}), got ${named.length}`);
  motion.transitions = Array.from({ length: gaps }, (_, i) => pick(named[i], TRANSITIONS, transition, `motion.transitions[${i}]`));

  const ind = raw.indicator ?? {};
  only(ind, ['type', 'colors', 'position'], 'indicator');
  const colors = ind.colors ?? [];
  if (!Array.isArray(colors)) fail('indicator.colors', 'must be a list');
  const indicator = { type: pick(ind.type, INDICATORS, 'none', 'indicator.type'),
    colors: colors.map((x, i) => hex(x, undefined, `indicator.colors[${i}]`)),
    position: pick(ind.position, ['below-slot', 'above-slot'], 'below-slot', 'indicator.position') };
  if (indicator.type === 'swatches' && indicator.colors.length !== raw.images.length)
    fail('indicator.colors', `swatches need one colour per image (${raw.images.length}), got ${indicator.colors.length}`);

  if (raw.static !== undefined && !Array.isArray(raw.static)) fail('static', 'must be a list');
  if (raw.dither !== undefined && typeof raw.dither !== 'boolean') fail('dither', 'must be true or false');
  const out = { name: typeof raw.name === 'string' ? raw.name : 'untitled', dither: raw.dither ?? false,
    canvas: { w, h, background: { type: bgType, value: bg.value ?? '#000000' } },
    form: pick(raw.form, FORMS, 'frame', 'form'), slot,
    images: raw.images.map(image), motion, indicator, static: raw.static ?? [] };

  // Past this the GIF is not an email asset any more; refuse instead of
  // quietly rendering a minute of video.
  const frames = framesFor(out);
  if (frames > LIMITS.frames) fail('motion', `would render ${frames} frames (limit ${LIMITS.frames}); shorten move or lower fps`);
  return out;
}

/** The frame count a recipe produces; kept here so validate needs no import cycle. */
export function framesFor(r) {
  const n = r.images.length, { move, fps, hold } = r.motion;
  const holds = r.images.reduce((a, i) => a + (i.hold ?? hold), 0);
  // A video moves during its hold, so every instant of the loop is sampled.
  if (r.images.some(i => i.kind === 'video')) return Math.round((holds + (n - 1) * move) * fps);
  const steps = move === 0 ? 0 : Math.max(1, Math.round(move * fps));
  return n + (n - 1) * Math.max(0, steps - 1);
}
