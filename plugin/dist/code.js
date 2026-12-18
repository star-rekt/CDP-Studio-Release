"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));

  // ../server/gif/loop.mjs
  var CAP = 30;
  var gcd = (a, b) => b ? gcd(b, a % b) : a;
  function loopLength(durations) {
    const cs = durations.map((d) => Math.max(1, Math.round(d * 100)));
    if (!cs.length) return { seconds: 0, capped: false };
    if (cs.every((c) => c === cs[0])) return { seconds: cs[0] / 100, capped: false };
    const multiple = cs.reduce((a, c) => a / gcd(a, c) * c);
    if (multiple <= CAP * 100) return { seconds: multiple / 100, capped: false };
    return { seconds: Math.max(...cs) * 2 / 100, capped: true };
  }
  var cycles = (duration, length) => Math.max(1, Math.ceil(length / duration - 1e-9));

  // src/repeat.ts
  var timelineLength = (gifs) => loopLength(gifs.filter((g) => g.frames.length > 1).map((g) => g.duration));
  var to4 = (t) => Math.round(t * 1e4) / 1e4;
  var LEAD = 0.01;
  function repeatTracks(frames, duration, length) {
    const n = cycles(duration, length);
    if (n === 1) return frames;
    return frames.map(({ index, tracks }) => ({ index, tracks: tracks.map(({ field, keyframes }) => {
      const out = [];
      for (let k = 0; k < n; k++) {
        const start = to4(k * duration);
        if (k > 0) {
          const last = out[out.length - 1];
          const lead = Math.min(LEAD, (start - last.t) / 2);
          if (lead > 0) out.push({ t: to4(start - lead), value: typeof last.value === "number" ? last.value : __spreadValues({}, last.value), easing: "HOLD" });
        }
        keyframes.forEach((kf, i) => out.push(__spreadProps(__spreadValues({}, kf), { t: to4(start + kf.t), easing: k > 0 && i === 0 ? "HOLD" : kf.easing })));
      }
      return { field, keyframes: out.filter((kf) => kf.t <= length) };
    }) }));
  }

  // src/gradient.ts
  var rgbOf = (h) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 });
  function linearPaint(g, w, h) {
    const a = g.angle * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a);
    const L = Math.abs(w * dx) + Math.abs(h * dy) || 1;
    const gx = [w * dx / L, h * dy / L, 0.5 - (w / 2 * dx + h / 2 * dy) / L];
    const gy = [-w * dy / L, h * dx / L, 0.5 - (-w / 2 * dy + h / 2 * dx) / L];
    return {
      type: "GRADIENT_LINEAR",
      gradientTransform: [gx, gy],
      gradientStops: g.stops.map((s) => ({ position: Math.min(1, Math.max(0, s.at)), color: __spreadProps(__spreadValues({}, rgbOf(s.color)), { a: s.alpha }) }))
    };
  }

  // src/main.ts
  figma.showUI(__html__, { width: 400, height: 560, themeColors: true });
  figma.ui.postMessage({ type: "file", name: figma.root.name });
  var BUILD = "flip-1";
  var rgb = (h) => ({
    r: parseInt(h.slice(1, 3), 16) / 255,
    g: parseInt(h.slice(3, 5), 16) / 255,
    b: parseInt(h.slice(5, 7), 16) / 255
  });
  var SAME = {
    900: ["Black", "Heavy"],
    800: ["ExtraBold", "Extra Bold", "Extrabold", "Ultra Bold", "UltraBold"],
    700: ["Bold"],
    600: ["SemiBold", "Semi Bold", "Semibold", "Demi Bold", "DemiBold"],
    500: ["Medium"],
    400: ["Regular", "Book", "Normal"],
    300: ["Light"]
  };
  var FACES = {};
  function faceFor(family, weight, have, named = FACES[`${family} ${weight}`]) {
    var _a;
    const norm = (s) => s.toLowerCase().replace(/[\s_-]+/g, "");
    if (named) {
      const f = have.find((x) => x.family === family && norm(x.style) === norm(named));
      return f != null ? f : null;
    }
    const want = Math.round(weight / 100) * 100;
    for (const style of (_a = SAME[want]) != null ? _a : SAME[400])
      for (const f of have) if (f.family === family && f.style === style) return f;
    if (want === 800) {
      for (const style of SAME[900])
        for (const f of have) if (f.family === family && f.style === style) return f;
    }
    return null;
  }
  async function loadFaces(doc) {
    var _a;
    const have = await figma.listAvailableFontsAsync().then((f) => f.map((x) => x.fontName));
    const want = /* @__PURE__ */ new Map();
    for (const v of doc.variants) for (const l of v.layers) if (l.type === "text")
      want.set(l.font + "|" + l.weight, { family: l.font, weight: l.weight });
    const found = [];
    const missing = [];
    for (const w of want.values()) {
      const named = (_a = doc.faces) == null ? void 0 : _a[`${w.family} ${w.weight}`];
      const fn = faceFor(w.family, w.weight, have, named);
      if (fn) found.push(fn);
      else missing.push(named ? `${w.family} ${named}` : `${w.family} ${w.weight}`);
    }
    if (missing.length) {
      const clue = have.filter((f) => missing.some((n) => f.family.toLowerCase().includes(n.toLowerCase().split(" ")[0])));
      throw Error(`[${BUILD}] Missing font${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.

` + (clue.length ? `Figma does list something with a similar name:
` + clue.map((f) => JSON.stringify(f)).join("\n") + `

If that's meant to be it, tell Claude these exact names.

` : "") + `In Figma web, install the licensed font files and Figma Font Installer, or upload licensed TTF/OTF faces to your Figma account or organisation. Reload Figma, then run this again. Nothing was built \u2014 substituting a face would change the design without saying so.`);
    }
    await Promise.all(found.map((fn) => figma.loadFontAsync(fn)));
    return found;
  }
  function makeNode(l, images, vectors, have) {
    var _a, _b, _c, _d;
    if (l.type === "clip") {
      const f = figma.createFrame();
      f.resize(Math.max(1, l.width), Math.max(1, l.height));
      f.fills = [];
      f.clipsContent = true;
      if (l.slice) f.exportSettings = [{ format: l.slice === "PNG" ? "PNG" : "JPG", constraint: { type: "SCALE", value: 1 } }];
      if (l.radius) f.cornerRadius = Math.min(l.radius, Math.min(l.width, l.height) / 2);
      if (l.path) {
        const mask = cutout(l.path, l.width, l.height, "#000000");
        mask.name = "mask";
        f.appendChild(mask);
        figma.group([mask], f).name = "shape";
        mask.isMask = true;
      }
      return f;
    }
    if (l.type === "text") {
      const t = figma.createText();
      const fn = faceFor(l.font, l.weight, have);
      if (!fn) throw Error(`Font vanished between checking and building: ${l.font} ${l.weight}`);
      t.fontName = fn;
      t.characters = l.text;
      t.fontSize = Math.max(1, l.size);
      t.lineHeight = { unit: "PIXELS", value: Math.max(1, l.lineHeight) };
      t.letterSpacing = { unit: "PIXELS", value: l.letterSpacing };
      t.fills = [{ type: "SOLID", color: rgb(l.colour) }];
      if (l.underline) t.textDecoration = "UNDERLINE";
      for (const run of (_a = l.runs) != null ? _a : []) {
        if (run.weight) {
          const face = faceFor(l.font, run.weight, have);
          if (face) t.setRangeFontName(run.from, run.to, face);
        }
        if (run.colour) t.setRangeFills(run.from, run.to, [{ type: "SOLID", color: rgb(run.colour) }]);
      }
      t.textAutoResize = "WIDTH_AND_HEIGHT";
      t.textAlignHorizontal = (l.align || "left").toUpperCase();
      if (l.trim) t.leadingTrim = "CAP_HEIGHT";
      return t;
    }
    if (l.type === "motion") {
      const f = figma.createFrame();
      f.name = "GIF";
      f.resize(Math.max(1, l.width), Math.max(1, l.height));
      f.fills = [];
      f.clipsContent = true;
      if (l.radius) f.cornerRadius = Math.min(l.radius, Math.min(l.width, l.height) / 2);
      l.frames.forEach((fr, i) => {
        const art = figma.createRectangle();
        art.name = `GIF frame ${i + 1}`;
        art.resize(fr.draw.width, fr.draw.height);
        art.x = fr.draw.x - l.x;
        art.y = fr.draw.y - l.y;
        const hash = images[fr.src];
        art.fills = hash ? [fr.video ? { type: "VIDEO", videoHash: hash, scaleMode: "FILL" } : { type: "IMAGE", imageHash: hash, scaleMode: "FILL" }] : [{ type: "SOLID", color: { r: 0.85, g: 0.85, b: 0.85 } }];
        f.appendChild(art);
      });
      return f;
    }
    if (l.type === "video") {
      const box = figma.createFrame();
      box.name = "Video";
      box.resize(Math.max(1, l.width), Math.max(1, l.height));
      box.fills = [];
      box.clipsContent = true;
      if (l.radius) box.cornerRadius = Math.min(l.radius, Math.min(l.width, l.height) / 2);
      const art = figma.createRectangle();
      art.name = "Replace this video";
      art.resize(Math.max(1, l.draw.width), Math.max(1, l.draw.height));
      art.x = l.draw.x - l.x;
      art.y = l.draw.y - l.y;
      const hash = images[l.src];
      art.fills = hash ? [{ type: "VIDEO", videoHash: hash, scaleMode: "FILL" }] : [{ type: "SOLID", color: { r: 0.85, g: 0.85, b: 0.85 } }];
      box.appendChild(art);
      return box;
    }
    if (l.type === "image") {
      const box = figma.createFrame();
      box.resize(l.width, l.height);
      box.fills = [];
      box.clipsContent = true;
      if (l.radius) box.cornerRadius = l.radius;
      const svg = vectors[l.src];
      if (svg) {
        const art2 = figma.createNodeFromSvg(svg);
        art2.name = l.name;
        if (l.brightness !== void 0) dim(art2, l.brightness);
        art2.resize(l.draw.width, l.draw.height);
        art2.x = l.draw.x - l.x;
        art2.y = l.draw.y - l.y;
        box.appendChild(art2);
        return box;
      }
      const art = figma.createRectangle();
      art.name = "Replace this photograph";
      art.resize(l.draw.width, l.draw.height);
      art.x = l.draw.x - l.x;
      art.y = l.draw.y - l.y;
      const hash = images[l.src];
      art.fills = hash ? [l.flip ? { type: "IMAGE", imageHash: hash, scaleMode: "CROP", imageTransform: [[-1, 0, 1], [0, 1, 0]] } : { type: "IMAGE", imageHash: hash, scaleMode: "FILL" }] : [{ type: "SOLID", color: { r: 0.85, g: 0.85, b: 0.85 } }];
      box.appendChild(art);
      if (l.clip) {
        const mask = cutout(l.clip, l.width, l.height, "#000000");
        mask.name = "mask";
        box.insertChild(0, mask);
        figma.group([mask, art], box).name = "window";
        mask.isMask = true;
        if (l.clip.stroke) {
          const line = cutout(
            l.clip,
            l.width,
            l.height,
            "none",
            l.clip.stroke,
            l.clip.strokeWidth
          );
          line.name = "outline";
          box.appendChild(line);
        }
      }
      return box;
    }
    if (l.clip) {
      const shape = cutout(l.clip, l.width, l.height, l.fill);
      shape.name = l.name;
      shape.opacity = (_b = l.opacity) != null ? _b : 1;
      return shape;
    }
    const r = figma.createRectangle();
    r.resize(l.width, l.height);
    r.fills = [
      ...l.fill ? [{ type: "SOLID", color: rgb(l.fill), opacity: (_c = l.opacity) != null ? _c : 1 }] : [],
      ...((_d = l.gradients) != null ? _d : []).slice().reverse().map((g) => linearPaint(g, l.width, l.height))
    ];
    if (l.radius) r.cornerRadius = Math.min(l.radius, Math.min(l.width, l.height) / 2);
    return r;
  }
  function animate(gif, tracks) {
    const pictures = gif.children.filter((c) => c.type === "RECTANGLE" && c.name.startsWith("GIF frame "));
    for (const { index, tracks: byField } of tracks) for (const { field, keyframes } of byField) {
      const value = (v) => typeof v === "number" ? { type: "FLOAT", value: v } : { type: "VECTOR", value: v };
      pictures[index].applyManualKeyframeTrack({ type: "PROPERTY", name: field }, {
        baseValue: value(keyframes[0].value),
        keyframes: keyframes.map((k) => ({ timelinePosition: k.t, value: value(k.value), easing: { type: k.easing } }))
      });
      if (field === "OPACITY" && typeof keyframes[0].value === "number") pictures[index].opacity = keyframes[0].value;
    }
  }
  function dim(node, k) {
    const scale = (paints) => paints.map((p) => p.type === "SOLID" ? __spreadProps(__spreadValues({}, p), { color: { r: p.color.r * k, g: p.color.g * k, b: p.color.b * k } }) : p);
    if ("fills" in node && Array.isArray(node.fills)) node.fills = scale(node.fills);
    if ("strokes" in node && Array.isArray(node.strokes)) node.strokes = scale(node.strokes);
    if ("children" in node) for (const kid of node.children) dim(kid, k);
  }
  function cutout(c, w, h, fill, stroke, weight) {
    const n = figma.createNodeFromSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${c.view[0]} ${c.view[1]}" preserveAspectRatio="none"><path d="${c.path}" fill="${fill}"` + (stroke ? ` stroke="${stroke}" stroke-width="${weight != null ? weight : 7}"` : "") + `/></svg>`
    );
    n.x = 0;
    n.y = 0;
    return n;
  }
  function componentize(nodes, layers) {
    var _a;
    const parts = /* @__PURE__ */ new Map();
    layers.forEach((l, i) => {
      var _a2;
      if (!l.component || !nodes[i]) return;
      const p = (_a2 = parts.get(l.component.id)) != null ? _a2 : { kind: l.component.kind, nodes: [] };
      p.nodes.push(nodes[i]);
      parts.set(l.component.id, p);
    });
    for (const p of parts.values()) {
      const all = new Set(p.nodes);
      const inside = (n) => {
        for (let up = n.parent; up; up = up.parent) if (all.has(up)) return true;
        return false;
      };
      const top = p.nodes.filter((n) => !n.removed && !inside(n));
      const parent = (_a = top[0]) == null ? void 0 : _a.parent;
      if (!parent || !("children" in parent) || top.some((n) => n.parent !== parent)) continue;
      if (top.some((n) => {
        for (let up = n.parent; up; up = up.parent) if (up.type === "COMPONENT") return true;
        return false;
      })) continue;
      const holder = parent;
      const index = Math.min(...top.map((n) => holder.children.indexOf(n)));
      const comp = figma.createComponentFromNode(top.length === 1 ? top[0] : figma.group(top, holder, index));
      const label = p.kind === "button" ? comp.findOne((n) => n.type === "TEXT") : null;
      comp.name = p.kind === "logo" ? "Logo" : `Button${(label == null ? void 0 : label.characters) ? ` \xB7 ${label.characters.trim()}` : ""}`;
      if (label) label.componentPropertyReferences = { characters: comp.addComponentProperty("Label", "TEXT", label.characters) };
    }
  }
  function groupRuns(nodes, layers) {
    const runs = [];
    let run = [], name = "";
    for (let i = 0; i < layers.length; i++) {
      const g = layers[i].group || "";
      const same = run.length && nodes[i].parent === run[0].parent;
      if (g !== name || !same) {
        if (run.length > 1) runs.push(run);
        run = [];
        name = g;
      }
      if (g) run.push(nodes[i]);
    }
    if (run.length > 1) runs.push(run);
    for (const r of runs) {
      const into = r[0].parent;
      figma.group(r, into, into.children.indexOf(r[0])).name = layers[nodes.indexOf(r[0])].group;
    }
  }
  function look(node, l) {
    var _a, _b;
    if (l.fade !== void 0 && "opacity" in node) node.opacity = l.fade;
    const effects = [];
    for (const s of (_a = l.shadows) != null ? _a : []) effects.push({
      type: s.inner ? "INNER_SHADOW" : "DROP_SHADOW",
      color: __spreadProps(__spreadValues({}, rgb(s.color)), { a: s.alpha }),
      offset: { x: s.x, y: s.y },
      radius: s.blur,
      spread: (_b = s.spread) != null ? _b : 0,
      visible: true,
      blendMode: "NORMAL"
    });
    if (l.blur) effects.push({ type: "LAYER_BLUR", blurType: "NORMAL", radius: l.blur, visible: true });
    if (effects.length && "effects" in node) node.effects = effects;
    if (l.blend && "blendMode" in node) node.blendMode = l.blend.toUpperCase().replace(/-/g, "_");
  }
  var contentOf = (f) => {
    var _a;
    return (_a = f.children.find((c) => c.type === "GROUP" && c.name === "shape")) != null ? _a : f;
  };
  function place(node, at, w, h, holder) {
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
  async function build(doc, clips = {}) {
    var _a, _b, _c, _d, _e;
    if (!doc || doc.schema !== "sac-studio/1" || !Array.isArray(doc.variants) || !doc.variants.length)
      throw Error("That is not a CDP Studio export: choose the Figma zip CDP Studio exported.");
    for (const v of doc.variants) {
      if (!Array.isArray(v.layers)) throw Error(`${v.name}: no layers.`);
      if (!(v.width > 0 && v.height > 0 && v.width <= 32768 && v.height <= 32768))
        throw Error(`${v.name}: ${v.width}x${v.height} is not a frame size.`);
    }
    const missingMedia = /* @__PURE__ */ new Set();
    for (const v of doc.variants) for (const l of v.layers) {
      if (l.type === "image" && !(l.src in (doc.assets || {})) && !(l.src in (doc.vectors || {}))) missingMedia.add(l.src);
      if (l.type === "motion") {
        for (const fr of l.frames) if (!(fr.src in (doc.assets || {}))) missingMedia.add(fr.src);
      }
    }
    if (missingMedia.size)
      throw Error(`${missingMedia.size} images are missing from this export. Export the campaign from CDP Studio again. First missing: ${missingMedia.values().next().value}`);
    FACES = (_a = doc.faces) != null ? _a : {};
    const have = await loadFaces(doc);
    const images = {};
    for (const src of Object.keys(doc.assets || {}))
      images[src] = figma.createImage(figma.base64Decode(doc.assets[src])).hash;
    for (const name of (_b = doc.videos) != null ? _b : []) {
      const bytes = clips[name];
      if (!bytes) throw Error(`The zip is missing a video: ${name}. Download the Figma zip again.`);
      images[name] = (await figma.createVideoAsync(bytes)).hash;
    }
    const from = figma.currentPage;
    const page = figma.createPage();
    const base = `${doc.project.name} \xB7 #${doc.project.revision}`;
    const taken = new Set(figma.root.children.map((p) => p.name));
    let pageName = base;
    for (let k = 2; taken.has(pageName); k++) pageName = `${base} (${k})`;
    page.name = pageName;
    await figma.setCurrentPageAsync(page);
    const made = [];
    try {
      let x = 0, y = 0, rowTall = 0;
      for (let i = 0; i < doc.variants.length; i++) {
        const v = doc.variants[i];
        const frame = figma.createFrame();
        made.push(frame);
        frame.name = v.name;
        frame.resize(v.width, v.height);
        frame.clipsContent = true;
        frame.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
        frame.setPluginData("sac-email-studio", JSON.stringify({
          project: doc.project.id,
          variant: v.id,
          revision: doc.project.revision
        }));
        const clips2 = /* @__PURE__ */ new Map();
        const nodes = [];
        const gifs = [];
        for (const l of v.layers) {
          const node = makeNode(l, images, doc.vectors || {}, have);
          const holder = l.parent !== void 0 ? clips2.get(l.parent) : void 0;
          ((_d = (_c = holder == null ? void 0 : holder.content) != null ? _c : holder == null ? void 0 : holder.into) != null ? _d : frame).appendChild(node);
          node.name = l.name;
          const w = node.width, h = node.height;
          let left = l.x, top = l.y;
          if (l.type === "text") {
            if (l.align === "center") left = l.x + (l.width - w) / 2;
            else if (l.align === "right") left = l.x + l.width - w;
            top = l.y + (l.height - h) / 2;
          }
          const at = { cx: left + w / 2, cy: top + h / 2, rot: (_e = l.rotation) != null ? _e : 0 };
          place(node, at, w, h, holder);
          if (holder && !holder.content && holder.into.type === "GROUP") {
            holder.content = figma.group([node], holder.into);
            holder.content.name = "content";
          }
          if (l.type === "clip" && node.type === "FRAME") {
            clips2.set(l.n, __spreadProps(__spreadValues({ node, into: contentOf(node) }, at), { w, h }));
            if (l.stroke && l.path) {
              const line = cutout(l.path, w, h, "none", l.stroke, l.strokeWidth);
              line.name = "outline";
              const into = node.parent;
              into.insertChild(into.children.indexOf(node) + 1, line);
              line.relativeTransform = node.relativeTransform;
            }
          }
          look(node, l);
          node.setPluginData("sac-layer", String(l.n));
          nodes.push(node);
          if (l.type === "motion" && node.type === "FRAME") gifs.push({ node, l });
        }
        groupRuns(nodes, v.layers);
        componentize(nodes, v.layers);
        const { seconds } = timelineLength(gifs.map((g) => g.l));
        for (const { node, l } of gifs) animate(node, l.frames.length > 1 ? repeatTracks(l.tracks, l.duration, seconds) : l.tracks);
        if (seconds > 0) {
          const first = gifs[0].node.children[0];
          const [timeline] = first.timelines;
          if (timeline) first.setTimelineDuration(timeline.id, seconds);
        }
        if (i % 4 === 0 && i) {
          x = 0;
          y += rowTall + 160;
          rowTall = 0;
        }
        frame.x = x;
        frame.y = y;
        x += v.width + 160;
        rowTall = Math.max(rowTall, v.height);
        page.appendChild(frame);
      }
    } catch (e) {
      try {
        await figma.setCurrentPageAsync(from);
        for (const f of made) if (!f.removed) f.remove();
        page.remove();
      } catch (e2) {
      }
      throw e;
    }
    figma.currentPage.selection = made;
    figma.viewport.scrollAndZoomIntoView(made);
    return { frames: made.length, page: page.name };
  }
  figma.ui.onmessage = async (msg) => {
    var _a;
    if (msg.type !== "build" || !msg.document) return;
    try {
      const out = await build(msg.document, (_a = msg.videos) != null ? _a : {});
      figma.ui.postMessage({
        ok: true,
        message: `${out.frames} frames built on the new page \u201C${out.page}\u201D. Text is text, photos and videos can be swapped, and buttons and logos are components (a button's label is its Label property).`
      });
    } catch (e) {
      figma.ui.postMessage({ ok: false, message: e instanceof Error ? e.message : String(e) });
    }
  };
})();
