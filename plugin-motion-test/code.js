// A dev test of Figma Motion from a plugin (Motion is in beta): can our export
// rebuild a GIF block as stacked frames plus keyframes, the way designers make
// them in Figma's timeline? Build makes three blocks (cut, fade, push) of two
// stacked images; Read dumps the Motion data of the selection.
const HOLD = 1.2, MOVE = 0.4, SIZE = 1080;

figma.showUI(__html__, { width: 380, height: 460 });

const f = value => ({ type: 'FLOAT', value });
const ease = type => ({ type });
// Keyframes for one property: [seconds, value] pairs, one easing throughout.
// Holding segments repeat the value, so whichever end of a segment Figma reads
// its easing from, a still stays still.
const track = (pairs, easing) => ({ baseValue: f(pairs[0][1]),
  keyframes: pairs.map(([t, v]) => ({ timelinePosition: t, value: f(v), easing: ease(easing) })) });

// Each transition: frame 1 under frame 2, the keyframes that take 1 to 2, the
// timeline's length. Back to frame 1 at the loop is a cut, as in the gif-lab.
const MOTIONS = {
  cut: { length: 2 * HOLD, tracks: [[2, 'OPACITY', [[0, 0], [HOLD, 1]], 'HOLD']] },
  fade: { length: 2 * HOLD + MOVE, tracks: [[2, 'OPACITY', [[0, 0], [HOLD, 0], [HOLD + MOVE, 1]], 'EASE_IN_AND_OUT']] },
  push: { length: 2 * HOLD + MOVE, tracks: [
    [1, 'TRANSLATION_X', [[0, 0], [HOLD, 0], [HOLD + MOVE, -SIZE]], 'EASE_IN_AND_OUT'],
    [2, 'TRANSLATION_X', [[0, SIZE], [HOLD, SIZE], [HOLD + MOVE, 0]], 'EASE_IN_AND_OUT']] },
};

// Fills for the two frames: the selected images, else two flat colours (the
// test is of the motion, not the pictures).
const COLOURS = [{ r: 0.91, g: 0.35, b: 0.18 }, { r: 0.18, g: 0.42, b: 0.91 }];

async function build(hashes) {
  const made = [];
  let x = 0;
  for (const [name, motion] of Object.entries(MOTIONS)) {
    // The top-level frame owns the timeline; Motion animates what's inside it.
    const top = figma.createFrame();
    top.name = `GIF motion test · ${name}`;
    top.resize(SIZE, SIZE); top.x = x; top.y = 0; top.clipsContent = true;
    x += SIZE + 120;
    const frames = [0, 1].map(i => hashes?.[i]).map((hash, i) => {
      const r = figma.createRectangle();
      r.name = `GIF frame ${i + 1}`;
      r.resize(SIZE, SIZE);
      r.fills = [hash ? { type: 'IMAGE', imageHash: hash, scaleMode: 'FILL' } : { type: 'SOLID', color: COLOURS[i] }];
      top.appendChild(r);
      return r;
    });
    for (const [n, prop, pairs, easing] of motion.tracks)
      frames[n - 1].applyManualKeyframeTrack({ type: 'PROPERTY', name: prop }, track(pairs, easing));
    // The containing top-level frame's timeline, as long as the loop.
    const [timeline] = frames[0].timelines;
    if (timeline) frames[0].setTimelineDuration(timeline.id, motion.length);
    made.push(top);
  }
  figma.currentPage.selection = made;
  figma.viewport.scrollAndZoomIntoView(made);
  return `Built ${made.length} blocks: ${Object.keys(MOTIONS).join(', ')}. Read one to check its keyframes.`;
}

// Video spike: can a video fill play on the Motion timeline, and when does it
// start? Clip A (8 s) fills the left half from 0; clip B (4 s) fills the right
// half and appears at 3 s. Each clip shows its own seconds as a counter, so
// playing the 8 s timeline shows: whether they play at all, whether B reads 0
// or 3 when it appears, what B does after its 4 s, and what both do at the loop.
async function buildVideo(a, b) {
  const top = figma.createFrame();
  top.name = 'Video motion test';
  top.resize(1080, 540); top.x = 0; top.y = 700; top.clipsContent = true;
  const clips = [];
  for (const [i, bytes] of [a, b].entries()) {
    const video = await figma.createVideoAsync(new Uint8Array(bytes));
    const r = figma.createRectangle();
    r.name = `Clip ${'AB'[i]}`; r.resize(540, 540); r.x = i * 540;
    r.fills = [{ type: 'VIDEO', videoHash: video.hash, scaleMode: 'FILL' }];
    top.appendChild(r); clips.push(r);
  }
  clips[1].applyManualKeyframeTrack({ type: 'PROPERTY', name: 'OPACITY' }, track([[0, 0], [3, 1]], 'HOLD'));
  clips[1].opacity = 0;
  const [timeline] = clips[0].timelines;
  if (timeline) clips[0].setTimelineDuration(timeline.id, 8);
  figma.currentPage.selection = [top];
  figma.viewport.scrollAndZoomIntoView([top]);
  return 'Built "Video motion test" (8 s timeline). Play it and watch the counters; then Read it.';
}

// The Motion data of the selection and everything inside it, where it has any.
function read() {
  const out = [];
  const walk = (node, depth) => {
    if (depth > 8) return;
    const tracks = node.manualKeyframeTracks ?? {}, styles = node.animationStyles ?? [];
    const animations = node.animations ?? {};
    if (Object.keys(tracks).length || styles.length || Object.keys(animations).length)
      out.push({ id: node.id, name: node.name, type: node.type,
        timelines: node.timelines, manualKeyframeTracks: tracks, animationStyles: styles, animations });
    if ('children' in node) for (const c of node.children) walk(c, depth + 1);
  };
  for (const n of figma.currentPage.selection) walk(n, 0);
  return out.length ? JSON.stringify(out, null, 1) : 'No Motion data in the selection (or inside it).';
}

// The first two images in the selection, inside frames and groups too.
function selectedImages() {
  const hashes = [];
  const look = node => {
    for (const p of 'fills' in node && Array.isArray(node.fills) ? node.fills : [])
      if (p.type === 'IMAGE' && p.imageHash && p.visible !== false && !hashes.includes(p.imageHash)) hashes.push(p.imageHash);
    if ('children' in node) for (const c of node.children) look(c);
  };
  for (const n of figma.currentPage.selection) look(n);
  return hashes.length >= 2 ? hashes.slice(0, 2) : null;
}

figma.ui.onmessage = async msg => {
  try {
    if (msg.type === 'build') {
      figma.ui.postMessage({ type: 'said', text: await build(selectedImages()) });
    } else if (msg.type === 'video') {
      figma.ui.postMessage({ type: 'said', text: await buildVideo(msg.a, msg.b) });
    } else if (msg.type === 'read') figma.ui.postMessage({ type: 'said', text: read() });
  } catch (e) {
    figma.ui.postMessage({ type: 'said', text: `Error: ${e && e.message || e}` });
  }
};
