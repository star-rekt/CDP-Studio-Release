// A slot as one .gif: its box, its GIFs' recipes, and `__gifTime` for every moment. First with a fake page
// (needs ffmpeg for the encode), then against a real Chrome page that implements the same contract
// as the export page: `[data-id]` for the slot, `[data-recipe]` GIFs inside it, `window.__gifTime`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { gifOfSlot } from '../slot.ts';
import { toRecipe } from '../../../src/gif/recipe.ts';
import { validate } from '../validate.mjs';
import { delays, frameHashes, png, skipFfmpeg, skipRender } from './support.mjs';
import { inspectGif } from '../encode.mjs';

const SLOT = 'email-body/e1/base/hero/photo';
const BOX = { x: 40, y: 30, w: 200, h: 120 };
/** A GIF of n pictures cutting every `hold` seconds, as the page would put it in `data-recipe`. */
const recipe = (n, hold, move = 0, transition = 'cut') => validate(toRecipe({
  images: Array.from({ length: n }, (_, i) => ({ src: `/photos/p${i}.jpg` })), motion: { transition, hold, move } }, { w: BOX.w, h: BOX.h }));

/** A fake page: says where the slot is and what GIFs are in it, and records the clock and the photographs. */
function fake(recipes, box = BOX) {
  const log = { times: [], clips: [], opened: [], closed: 0 };
  return { log, deps: { async page(url, w, h) {
    log.opened.push({ url, w, h });
    return {
      eval: async js => {
        const t = /__gifTime\(([\d.]+)\)/.exec(js);
        if (t) { log.times.push(Number(t[1])); return true; }
        return js.includes('data-recipe') ? { box, recipes } : null;
      },
      screenshot: async o => { log.clips.push(o.clip); return png(o.clip.width, o.clip.height, () => [log.times.length % 250, 80, 80, 255]); },
      stderr: () => '', close: async () => { log.closed++; },
    };
  } } };
}
const ask = (f, extra = {}) => gifOfSlot('s1', SLOT.split('/').slice(0, 3).join('/'), SLOT, { origin: 'http://localhost:5178', size: [1200, 900], ...extra }, f.deps);
const total = gif => delays(gif).reduce((a, d) => a + d, 0);

test('two GIFs of 2.4 s and 3.0 s: 12.0 s long, with moments from both and the page set to each', { skip: skipFfmpeg, timeout: 60000 }, async () => {
  const f = fake([recipe(2, 1.2), recipe(2, 1.5)]);
  const out = await ask(f);
  assert.deepEqual([out.seconds, out.capped], [12, false]);
  assert.equal(out.frames, f.log.times.length);
  for (const t of [0, 1.2, 1.5, 2.4, 3, 10.8, 10.5]) assert.ok(f.log.times.includes(t), `the page was set to ${t}`);
  assert.deepEqual(f.log.times, [...f.log.times].sort((a, b) => a - b));
  assert.ok(Math.abs(total(out.gif) - 12) < 0.011, `delays sum to ${total(out.gif)}`);
  const info = inspectGif(out.gif);
  assert.deepEqual([info.width, info.height, info.frames, info.loops], [BOX.w, BOX.h, out.frames, true]);
  assert.equal(f.log.closed, 1);
  assert.match(f.log.opened[0].url, /^http:\/\/localhost:5178\/\?shot=email-body%2Fe1%2Fbase&s=s1$/);
  assert.deepEqual([f.log.opened[0].w, f.log.opened[0].h], [1200, 900]);
});

test('what is photographed is the slot\'s box, at full size', { skip: skipFfmpeg }, async () => {
  const f = fake([recipe(3, 1)], { x: 7, y: 11, w: 333, h: 77 });
  const out = await ask(f);
  assert.ok(f.log.clips.length > 0 && f.log.clips.every(c => c.x === 7 && c.y === 11 && c.width === 333 && c.height === 77 && c.scale === 1));
  assert.deepEqual([inspectGif(out.gif).width, inspectGif(out.gif).height], [333, 77]);
});

test('past the cap the length is twice the longest loop, and the result says so', { skip: skipFfmpeg, timeout: 60000 }, async () => {
  const f = fake([recipe(2, 3.5), recipe(2, 5.5)]);   // 7 s and 11 s: 77 s together
  const out = await ask(f);
  assert.deepEqual([out.seconds, out.capped], [22, true]);
  assert.ok(Math.abs(total(out.gif) - 22) < 0.011);
});

test('a one-picture GIF in the slot is a still: it adds no loop and no frames', { skip: skipFfmpeg }, async () => {
  const f = fake([recipe(1, 1.15), recipe(3, 1.2)]);
  const out = await ask(f);
  assert.equal(out.seconds, 3.6);
  assert.deepEqual(f.log.times, [0, 1.2, 2.4]);
});

test('nothing moving, no slot, no GIF: each is an error that says which', async () => {
  await assert.rejects(ask(fake([recipe(1, 1)])), /every GIF in email-body\/e1\/base\/hero\/photo is one picture/);
  await assert.rejects(ask(fake([])), /no GIF in email-body/);
  const none = fake([]); none.deps.page = async () => ({ eval: async () => null, screenshot: async () => Buffer.alloc(0), stderr: () => '', close: async () => {} });
  await assert.rejects(ask(none), /no slot email-body\/e1\/base\/hero\/photo on the page/);
});

test('the page is closed when the render fails', async () => {
  const f = fake([recipe(1, 1)]);
  await assert.rejects(ask(f));
  assert.equal(f.log.closed, 1);
});

test('a GIF over another GIF, on a real page: one .gif, each looping on its own, the size of the slot', { skip: skipRender, timeout: 120000 }, async () => {
  const a = recipe(2, 1.2), b = recipe(2, 1.5);
  const html = `<!doctype html><body style="margin:0;background:#fff"><div id="root"><div style="position:relative;width:400px;height:300px">
    <div data-id="${SLOT}" style="position:absolute;left:${BOX.x}px;top:${BOX.y}px;width:${BOX.w}px;height:${BOX.h}px">
      <div data-recipe='${JSON.stringify(a)}'></div><div data-recipe='${JSON.stringify(b)}'></div>
      <div id="paint" style="width:100%;height:100%"></div></div></div></div>
    <script>
      // The contract: set every GIF to t (each wraps by its own loop); resolve once painted. Here the slot's
      // colour is what the two loops' states add up to, so a frame says which pair of pictures was showing.
      window.__gifTime = t => new Promise(done => {
        const ia = Math.floor((t % 2.4) / 1.2), ib = Math.floor((t % 3.0) / 1.5);
        document.getElementById('paint').style.background = ['#e63946', '#2a9d8f', '#e9c46a', '#264653'][ia * 2 + ib];
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      });
      document.documentElement.dataset.shot = 'ready';
    </script>`;
  const server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  try {
    const out = await gifOfSlot('s1', 'email-body/e1/base', SLOT, { origin: `http://127.0.0.1:${server.address().port}`, size: [400, 300] });
    const info = inspectGif(out.gif);
    assert.deepEqual([info.width, info.height, out.seconds, info.loops], [BOX.w, BOX.h, 12, true]);
    assert.ok(Math.abs(total(out.gif) - 12) < 0.011, `delays sum to ${total(out.gif)}`);
    // Four states (a's picture x b's picture), all of which turn up in 12 s.
    assert.equal(new Set(frameHashes(out.gif)).size, 4);
  } finally { server.close(); }
});
