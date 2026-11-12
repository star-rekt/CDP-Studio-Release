// The PNG zip carries one .gif for each photo slot the designer made a GIF: the slot as the page shows it.
// Chrome is replaced (a fake `shoot` for the PNGs, a fake export page for the slot), so this needs ffmpeg
// but no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const data = mkdtempSync(join(tmpdir(), 'gif-zip-'));
process.env.SAC_STUDIO_DATA_DIR = data;
const { pngZip } = await import('../../export.ts');
const { gifOfSlot } = await import('../slot.ts');
const { put } = await import('../../sessions.ts');
const { toRecipe } = await import('../../../src/gif/recipe.ts');
const { validate } = await import('../validate.mjs');
const { png, delays, skipFfmpeg } = await import('./support.mjs');
const { inspectGif } = await import('../encode.mjs');
test.after(() => rmSync(data, { recursive: true, force: true }));

const ASSETS = [
  { id: 'email-body/e1/base', format: 'email-body', label: 'Design 1', size: [1200, 900] },
  { id: 'email-body/e2/base', format: 'email-body', label: 'Design 2', size: [1200, 700] },
];
const SLOT = 'email-body/e1/base/hero/photo';
const photos = n => Array.from({ length: n }, (_, i) => ({ src: `/photos/p${i}.jpg` }));
/** The recipe the designer saved, and the one the page would put in data-recipe for it. */
const gif = (n, hold = 1.2, extra = {}) => ({ images: photos(n), motion: { transition: 'cut', hold }, ...extra });
const onPage = (g, box) => validate(toRecipe(g, box));

/** A fake export page: each slot is where `slots` says, and holds these GIFs. */
const fakes = slots => ({
  async shoot(url, w, h, file) {
    writeFileSync(file, png(8, 8, () => [9, 9, 9, 255]));
    return { ok: true, file, small: file, w, h, parts: [], ms: 0 };
  },
  gif: (asset, slot) => gifOfSlot('zip', asset.id, slot, { origin: 'http://localhost:1', size: asset.size }, { async page() {
    let t = 0;
    return { stderr: () => '', close: async () => {},
      eval: async js => /__gifTime\(([\d.]+)\)/.test(js) ? (t = Number(/__gifTime\(([\d.]+)\)/.exec(js)[1]), true) : js.includes('data-recipe') ? slots[slot] ?? null : null,
      screenshot: async o => png(o.clip.width, o.clip.height, () => [Math.round(t * 20), 90, 90, 255]) };
  } }),
});

const listing = zip => spawnSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).stdout.trim().split('\n');
const entries = zip => listing(zip).map(n => n.split('/').pop()).filter(Boolean).sort();
const inside = (zip, suffix) => spawnSync('unzip', ['-p', zip, listing(zip).find(n => n.endsWith(suffix))], { maxBuffer: 1 << 26 }).stdout;
async function zipOf(session, deps) {
  const out = join(data, `${session}.zip`);
  writeFileSync(out, await pngZip(session, 'Zip test', ASSETS, 'http://localhost:1', deps));
  return out;
}
const box = { x: 40, y: 120, w: 300, h: 200 };

test('a slot with a GIF gets its .gif beside the asset PNG: the slot\'s size, a frame per moment, the hold as delay', { skip: skipFfmpeg, timeout: 60000 }, async () => {
  await put('zip1', { edits: { gif: { [SLOT]: gif(3) } } });
  const zip = await zipOf('zip1', fakes({ [SLOT]: { box, recipes: [onPage(gif(3), box)] } }));
  assert.deepEqual(entries(zip), ['01-email-body-design-1-hero-photo.gif', '01-email-body-design-1.png', '02-email-body-design-2.png']);
  const bytes = inside(zip, '-hero-photo.gif');
  const info = inspectGif(bytes);
  assert.deepEqual([info.width, info.height, info.frames, info.loops], [300, 200, 3, true]);
  assert.deepEqual(delays(bytes).map(x => Math.round(x * 10) / 10), [1.2, 1.2, 1.2]);
});

test('a GIF over another GIF is one .gif, as long as the loops\' common multiple', { skip: skipFfmpeg, timeout: 60000 }, async () => {
  const front = gif(2, 1.2), back = gif(2, 1.5);
  await put('zip2', { edits: { gif: { [SLOT]: { ...front, behind: { kind: 'gif', gif: back } } } } });
  const zip = await zipOf('zip2', fakes({ [SLOT]: { box, recipes: [onPage(back, { w: 300, h: 200 }), onPage(front, box)] } }));
  assert.deepEqual(entries(zip), ['01-email-body-design-1-hero-photo.gif', '01-email-body-design-1.png', '02-email-body-design-2.png']);
  const bytes = inside(zip, '-hero-photo.gif');
  assert.ok(Math.abs(delays(bytes).reduce((a, d) => a + d, 0) - 12) < 0.011);
  assert.ok(inspectGif(bytes).frames > 8);
});

test('no recipe, or a one-picture one, is a still: the zip is the PNGs only', async () => {
  await put('zip3', { edits: { pic: {} } });
  assert.deepEqual(entries(await zipOf('zip3', fakes({}))), ['01-email-body-design-1.png', '02-email-body-design-2.png']);
  await put('zip4', { edits: { gif: { [SLOT]: gif(1) } } });
  assert.deepEqual(entries(await zipOf('zip4', fakes({}))), ['01-email-body-design-1.png', '02-email-body-design-2.png']);
});

test('a moving GIF behind a one-picture GIF still makes a .gif', { skip: skipFfmpeg, timeout: 60000 }, async () => {
  await put('zip5', { edits: { gif: { [SLOT]: { ...gif(1), behind: { kind: 'gif', gif: gif(2) } } } } });
  const zip = await zipOf('zip5', fakes({ [SLOT]: { box, recipes: [onPage(gif(2), box), onPage(gif(1), box)] } }));
  assert.ok(entries(zip).includes('01-email-body-design-1-hero-photo.gif'));
});

test('a GIF on a slot the page does not draw fails the export and says which slot', async () => {
  await put('zip6', { edits: { gif: { [SLOT]: gif(3) } } });
  await assert.rejects(zipOf('zip6', fakes({})), /no slot email-body\/e1\/base\/hero\/photo on the page/);
});

test('a GIF belongs to the asset whose id starts its slot id, and to no other', { skip: skipFfmpeg, timeout: 60000 }, async () => {
  const slot2 = 'email-body/e2/base/hero/photo', b2 = { x: 0, y: 0, w: 120, h: 90 };
  await put('zip7', { edits: { gif: { [slot2]: gif(2, 1) } } });
  const zip = await zipOf('zip7', fakes({ [slot2]: { box: b2, recipes: [onPage(gif(2, 1), b2)] } }));
  assert.deepEqual(entries(zip), ['01-email-body-design-1.png', '02-email-body-design-2-hero-photo.gif', '02-email-body-design-2.png']);
  const info = inspectGif(inside(zip, '-hero-photo.gif'));
  assert.deepEqual([info.width, info.height], [120, 90]);
});
