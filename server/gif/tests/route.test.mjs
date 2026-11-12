// The GIF route's engine, with Chrome replaced: a fake `shoot` writes a solid colour per
// slide and a fake render page hands those PNGs back frame by frame. Needs ffmpeg for the
// encode (those tests are skipped, not failed, without it); no dev server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The export folder is read when shot.ts loads, so the data dir is set first.
const data = mkdtempSync(join(tmpdir(), 'gif-route-'));
process.env.SAC_STUDIO_DATA_DIR = data;
const { gifFor } = await import('../route.ts');
const { png, delays, skipFfmpeg } = await import('./support.mjs');
const { inspectGif } = await import('../encode.mjs');
test.after(() => rmSync(data, { recursive: true, force: true }));

const COLOURS = [[200, 40, 40], [40, 160, 60], [40, 70, 200], [230, 200, 40]];

/** A fake `shoot` and render page that log what they are asked, in order. */
function fakes({ fail = false, pause = 0 } = {}) {
  const log = [];
  let files = [];
  let active = 0, peak = 0;
  return {
    log, peak: () => peak,
    deps: {
      async shoot(url, w, h, file) {
        const slide = Number(new URL(url).searchParams.get('slide'));
        const module = new URL(url).searchParams.get('module');
        log.push(`shoot ${module}:${slide}`);
        active++; peak = Math.max(peak, active);
        await new Promise(r => setTimeout(r, pause));
        active--;
        if (fail) return { ok: false, error: 'the page never finished rendering', ms: 0 };
        if (slide === 1) files = [];
        files.push(file);
        writeFileSync(file, png(w, h, () => [...COLOURS[(slide - 1) % 4], 255]));
        return { ok: true, file, small: file, w, h, parts: [{ id: 'a', kind: 'block', box: [0, 0, w, h] }], ms: 0 };
      },
      async page() {
        let taken = 0;
        log.push('open');
        active++; peak = Math.max(peak, active);
        return {
          eval: async () => true,
          screenshot: async () => readFileSync(files[taken++]),
          stderr: () => '',
          close: async () => { active--; log.push('close'); },
        };
      },
    },
  };
}

const asked = (box, slides = 3) => ({ origin: 'http://localhost:5178', slides, box });

test('three slides make a three-frame GIF of the module\'s own size, looping, 1.2 s each', { skip: skipFfmpeg, timeout: 60000 }, async () => {
  const f = fakes();
  const file = await gifFor('sess-1', 'asset-9', '2094:5680', asked({ w: 300, h: 200 }), f.deps);
  assert.equal(file, join(data, 'Sessions', 'Export', 'sess-1', 'asset-9-2094-5680.gif'));
  const gif = readFileSync(file);
  const info = inspectGif(gif);
  assert.deepEqual([info.width, info.height, info.frames, info.loops], [300, 200, 3, true]);
  assert.deepEqual(delays(gif).map(d => Math.round(d * 10) / 10), [1.2, 1.2, 1.2]);
  assert.deepEqual(f.log.filter(l => l.startsWith('shoot')), ['shoot 2094:5680:1', 'shoot 2094:5680:2', 'shoot 2094:5680:3']);
});

test('each slide is asked for by the contract URL', async () => {
  const urls = [];
  const f = fakes({ fail: true });
  f.deps.shoot = async (url) => { urls.push(url); return { ok: false, error: 'stop here', ms: 0 }; };
  await assert.rejects(gifFor('s 1', 'a/1', 'm:2', asked({ w: 10, h: 10 }, 2), f.deps), /slide 1 of 2: stop here/);
  assert.deepEqual(urls.length, 2, 'one try and one retry');
  assert.equal(urls[0], 'http://localhost:5178/?shot=a%2F1&s=s%201&module=m%3A2&slide=1');
});

test('a page that drew nothing is an error, not a GIF of Chrome\'s error page', async () => {
  const f = fakes();
  const shoot = f.deps.shoot;
  f.deps.shoot = async (...a) => ({ ...(await shoot(...a)), parts: [] });
  await assert.rejects(gifFor('sess-2', 'a', 'm', asked({ w: 40, h: 40 }), f.deps), /slide 1 of 3: the page drew nothing/);
});

test('slides that draw at different sizes are refused, not squashed into one GIF', async () => {
  const f = fakes();
  const shoot = f.deps.shoot;
  f.deps.shoot = async (url, w, h, file) => {
    const got = await shoot(url, w, h, file);
    return Number(new URL(url).searchParams.get('slide')) === 2 ? { ...got, h: h + 5 } : got;
  };
  await assert.rejects(gifFor('sess-2', 'a', 'm', asked({ w: 40, h: 40 }), f.deps), /slide 2 drew 40x45 where slide 1 drew 40x40/);
});

test('a failed GIF does not block the next one, and leaves no file', async () => {
  const bad = fakes({ fail: true });
  await assert.rejects(gifFor('sess-3', 'a', 'bad', asked({ w: 20, h: 20 }), bad.deps), /never finished rendering/);
  assert.equal(existsSync(join(data, 'Sessions', 'Export', 'sess-3', 'a-bad.gif')), false);
  if (skipFfmpeg) return;
  const good = fakes();
  const file = await gifFor('sess-3', 'a', 'good', asked({ w: 20, h: 20 }, 2), good.deps);
  assert.equal(inspectGif(readFileSync(file)).frames, 2);
});

test('two requests at once run one after the other', { skip: skipFfmpeg, timeout: 60000 }, async () => {
  const f = fakes({ pause: 15 });
  const [a, b] = await Promise.all([
    gifFor('sess-4', 'a', 'first', asked({ w: 30, h: 30 }, 2), f.deps),
    gifFor('sess-4', 'a', 'second', asked({ w: 30, h: 30 }, 2), f.deps),
  ]);
  assert.ok(existsSync(a) && existsSync(b));
  assert.equal(f.peak(), 1, 'never two pages or photographs at once');
  assert.deepEqual(f.log, ['shoot first:1', 'shoot first:2', 'open', 'close', 'shoot second:1', 'shoot second:2', 'open', 'close']);
});
