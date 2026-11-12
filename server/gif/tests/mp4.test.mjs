// G12: a slot with a clip is an .mp4 (H.264, 30 fps), sampled every 1/30 s; a slot of stills is the
// .gif it always was, unless asked for as an .mp4 (socials). The encoder, the sampler with a fake page,
// a real Chrome page with a <video> clip, and the PNG zip's naming.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeMp4, inspectMp4 } from '../encode.mjs';
import { toRecipe } from '../../../src/gif/recipe.ts';
import { validate } from '../validate.mjs';
import { durationOf } from '../timeline.mjs';
import { png, skipFfmpeg, skipRender } from './support.mjs';

const data = mkdtempSync(join(tmpdir(), 'gif-mp4-'));
process.env.SAC_STUDIO_DATA_DIR = data;
const { gifOfSlot } = await import('../slot.ts');
const { pngZip } = await import('../../export.ts');
const { put } = await import('../../sessions.ts');
test.after(() => rmSync(data, { recursive: true, force: true }));

const SLOT = 'paid-social-story/c1/base/background/photo';
const BOX = { x: 20, y: 30, w: 161, h: 99 };
const stills = n => validate(toRecipe({ images: Array.from({ length: n }, (_, i) => ({ src: `/photos/p${i}.jpg` })),
  motion: { transition: 'cut', hold: 1.2 } }, { w: BOX.w, h: BOX.h }));
const clipRecipe = (src = '/clip.mp4', length = 2) => validate(toRecipe({ as: 'video',
  images: [{ src, kind: 'video', start: 0, length }], motion: { transition: 'cut', hold: 1.2 } }, { w: BOX.w, h: BOX.h }));

function fake(recipes) {
  const log = { times: [] };
  return { log, deps: { async page() {
    return {
      eval: async js => { const t = /__gifTime\(([\d.]+)\)/.exec(js); if (t) { log.times.push(Number(t[1])); return true; }
        return js.includes('data-recipe') ? { box: BOX, recipes } : null; },
      screenshot: async o => png(o.clip.width, o.clip.height, () => [(log.times.length * 7) % 250, 80, 80, 255]),
      stderr: () => '', close: async () => {},
    };
  } } };
}
const ask = (f, extra = {}) => gifOfSlot('s1', 'paid-social-story/c1/base', SLOT, { origin: 'http://localhost:1', size: [1080, 1920], ...extra }, f.deps);

test('encodeMp4: H.264 yuv420p at 30 fps, a frame per PNG; odd sides padded by one pixel', { skip: skipFfmpeg }, () => {
  for (const [w, h, ew, eh] of [[64, 48, 64, 48], [333, 77, 334, 78]]) {
    const frames = Array.from({ length: 45 }, (_, i) => ({ png: png(w, h, () => [i * 5, 90, 200 - i * 4, 255]) }));
    const info = inspectMp4(encodeMp4(frames));
    assert.deepEqual([info.width, info.height, info.fps, info.frames, info.codec, info.pixFmt], [ew, eh, 30, 45, 'h264', 'yuv420p']);
    assert.ok(Math.abs(info.duration - 1.5) < 0.04, `duration ${info.duration}`);
  }
});

test('a slot with a clip: an .mp4, the page set every 1/30 s over the clip\'s length', { skip: skipFfmpeg, timeout: 60000 }, async () => {
  const r = clipRecipe(), f = fake([r]);
  const out = await ask(f);
  assert.ok(out.mp4 && !out.gif);
  const n = Math.round(durationOf(r) * 30);
  assert.equal(out.frames, n);
  assert.deepEqual(f.log.times.slice(0, 4), [0, 0.0333, 0.0667, 0.1]);
  assert.equal(inspectMp4(out.mp4).frames, n);
});

test('a GIF of stills asked for as an .mp4 (a social): every 1/30 s; not asked, the .gif as before', { skip: skipFfmpeg, timeout: 60000 }, async () => {
  const r = stills(3);
  const v = fake([r]), asVideo = await ask(v, { as: 'mp4' });
  assert.ok(asVideo.mp4 && !asVideo.gif);
  assert.equal(asVideo.frames, Math.round(durationOf(r) * 30));
  const g = fake([r]), asGif = await ask(g);
  assert.ok(asGif.gif && !asGif.mp4);
  assert.deepEqual(g.log.times, [0, 1.2, 2.4]);
});

test('a real page with a <video> clip: the .mp4 runs the clip\'s length and the picture moves', { skip: skipRender, timeout: 180000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'clip-'));
  const made = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=30:duration=3',
    '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(dir, 'clip.mp4')]);
  assert.equal(made.status, 0);
  const video = readFileSync(join(dir, 'clip.mp4'));
  const r = clipRecipe('/clip.mp4', 2);
  const html = `<!doctype html><body style="margin:0;background:#fff"><div style="position:relative;width:400px;height:300px">
    <div data-id="${SLOT}" style="position:absolute;left:${BOX.x}px;top:${BOX.y}px;width:${BOX.w}px;height:${BOX.h}px;overflow:hidden">
      <div data-recipe='${JSON.stringify(r)}'></div>
      <video id="v" src="/clip.mp4" muted playsinline preload="auto" style="width:100%;height:100%;object-fit:cover"></video></div></div>
    <script>
      const v = document.getElementById('v');
      window.__gifTime = t => new Promise(done => {
        const park = () => requestAnimationFrame(() => requestAnimationFrame(() => done()));
        const go = () => { v.addEventListener('seeked', park, { once: true }); v.currentTime = Math.min(t, 1.999); };
        v.readyState >= 2 ? go() : v.addEventListener('loadeddata', go, { once: true });
      });
      v.addEventListener('loadeddata', () => { document.documentElement.dataset.shot = 'ready'; }, { once: true });
    </script>`;
  const server = createServer((req, res) => {
    if (req.url === '/clip.mp4') { res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': video.length }); return res.end(video); }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(html);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  try {
    const out = await gifOfSlot('s1', 'paid-social-story/c1/base', SLOT, { origin: `http://127.0.0.1:${server.address().port}`, size: [400, 300] });
    const info = inspectMp4(out.mp4);
    assert.ok(Math.abs(info.duration - durationOf(r)) <= 1 / 30 + 0.01, `duration ${info.duration} vs ${durationOf(r)}`);
    const frame = at => spawnSync('ffmpeg', ['-v', 'error', '-ss', String(at), '-i', '-', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { input: out.mp4 }).stdout;
    assert.notDeepEqual(frame(0), frame(info.duration - 0.05), 'the first and last frames are the same: the clip did not move');
  } finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('the PNG zip: a social GIF gets an .mp4 beside its .gif; an email\'s GIF does not; a clip is an .mp4 only', { skip: skipFfmpeg, timeout: 120000 }, async () => {
  const ASSETS = [
    { id: 'paid-social-story/c1/base', format: 'paid-social-story', label: 'Story', size: [1080, 1920] },
    { id: 'paid-social-1x1/c1/base', format: 'paid-social-1x1', label: 'Square', size: [1080, 1080] },
    { id: 'email-body/e1/base', format: 'email-body', label: 'Email', size: [1200, 900] },
  ];
  const slots = { 'paid-social-story/c1/base/background/photo': [stills(2)], 'paid-social-1x1/c1/base/background/photo': [clipRecipe()],
    'email-body/e1/base/hero/photo': [stills(2)] };
  const saved = gifs => Object.fromEntries(Object.keys(slots).map(k => [k, gifs[k]]));
  await put('zipmp4', { edits: { gif: saved({
    'paid-social-story/c1/base/background/photo': { images: [{ src: '/a.jpg' }, { src: '/b.jpg' }], motion: { transition: 'cut', hold: 1.2 } },
    'paid-social-1x1/c1/base/background/photo': { as: 'video', images: [{ src: '/clip.mp4', kind: 'video', start: 0, length: 2 }], motion: { transition: 'cut', hold: 1.2 } },
    'email-body/e1/base/hero/photo': { images: [{ src: '/a.jpg' }, { src: '/b.jpg' }], motion: { transition: 'cut', hold: 1.2 } },
  }) } });
  const deps = {
    async shoot(url, w, h, file) { writeFileSync(file, png(8, 8, () => [9, 9, 9, 255])); return { ok: true, file, small: file, w, h, parts: [], ms: 0 }; },
    gif: (asset, slot, as) => gifOfSlot('zipmp4', asset.id, slot, { origin: 'http://localhost:1', size: asset.size, as }, fake(slots[slot]).deps),
  };
  const out = join(data, 'zipmp4.zip');
  writeFileSync(out, await pngZip('zipmp4', 'Zip mp4', ASSETS, 'http://localhost:1', deps));
  const names = spawnSync('unzip', ['-Z1', out], { encoding: 'utf8' }).stdout.trim().split('\n').map(n => n.split('/').pop()).filter(Boolean).sort();
  assert.deepEqual(names.filter(n => !n.endsWith('.png')), [
    '01-paid-social-story-story-background-photo.gif', '01-paid-social-story-story-background-photo.mp4',
    '02-paid-social-1x1-square-background-photo.mp4', '03-email-body-email-hero-photo.gif'].map(n => n));
});
