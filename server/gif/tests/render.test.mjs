// Needs Chrome and ffmpeg; skipped (not failed) on a machine without them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validate } from '../validate.mjs';
import { schedule } from '../timeline.mjs';
import { FIXTURES, frameHashes, delays, render, skipRender } from './support.mjs';

const carousel = () => JSON.parse(readFileSync(join(FIXTURES, 'goggles-carousel.json'), 'utf8'));

test('carousel renders a looping GIF whose frames move', { skip: skipRender, timeout: 120000 }, async () => {
  const recipe = carousel();
  const res = await render(recipe);
  const plan = schedule(validate(recipe));
  assert.equal(res.info.header, 'GIF89a');
  assert.equal(res.info.loops, true);
  assert.equal(res.info.frames, plan.length);
  assert.equal(res.info.width, 800); assert.equal(res.info.height, 1050);
  const hashes = frameHashes(res.gif);
  assert.notEqual(hashes[0], hashes[1], 'the first tween frame should differ from the hold');
  assert.equal(res.gif, res.gif);
  assert.equal(delays(res.gif).length, plan.length);
  assert.ok(res.ms > 0);
});

test('a cut-out without alpha, or a transparent canvas, is refused', { skip: skipRender }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gif-noalpha-'));
  const flat = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1', '-pix_fmt', 'rgb24', join(dir, 'flat.png')]);
  assert.equal(flat.status, 0, String(flat.stderr));
  const cut = carousel(); cut.images[0].background = 'cutout'; cut.images[0].src = 'flat.png';
  await assert.rejects(render(cut, dir), /is a cut-out but has no alpha/);
  rmSync(dir, { recursive: true, force: true });
  const clear = carousel(); clear.canvas.background = { type: 'none' };
  await assert.rejects(render(clear), /transparent canvas is not available/);
});

test('a picture that does not exist fails the render with a message, not a hang', { skip: skipRender, timeout: 120000 }, async () => {
  const r = carousel(); r.images[0].src = 'goggles/cutout/nope.png';
  await assert.rejects(render(r), /did not load|decode|not found/i);
});
