import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TRANSITIONS, nextTransition } from '../transitions.mjs';
import { validate } from '../validate.mjs';
import { FIXTURES, meanDiff, rawFrames, render, skipRender } from './support.mjs';

const base = { canvas: { w: 800, h: 600 }, images: [{ src: 'a.png' }, { src: 'b.png' }, { src: 'c.png' }] };

test('shuffle: always a different transition, never cut, repeatable', () => {
  for (const cur of [...TRANSITIONS, null, undefined]) for (let k = 0; k < 50; k++) {
    const n = nextTransition(cur);
    assert.ok(TRANSITIONS.includes(n) && n !== 'cut' && n !== cur, `${cur} -> ${n}`);
  }
  assert.equal(nextTransition('push', () => 0), nextTransition('push', () => 0));
  assert.equal(new Set(Array.from({ length: 200 }, () => nextTransition('push'))).size, 3);   // slide, fade, zoom
});

test('recipe: every gap gets the general transition unless it is named', () => {
  assert.deepEqual(validate({ ...base, motion: { transition: 'fade' } }).motion.transitions, ['fade', 'fade']);
  assert.deepEqual(validate({ ...base, motion: { transitions: ['zoom', 'push'] } }).motion.transitions, ['zoom', 'push']);
  assert.deepEqual(validate({ ...base, images: [{ src: 'a.png' }] }).motion.transitions, []);
});

test('recipe: a wrong count or an unknown name is an error', () => {
  assert.throws(() => validate({ ...base, motion: { transitions: ['fade'] } }), /needs one per gap between clips \(2\)/);
  assert.throws(() => validate({ ...base, motion: { transitions: ['fade', 'wipe'] } }), /transitions\[1\]: must be one of/);
});

test('the transition named for a gap is the one drawn in that gap', { skip: skipRender, timeout: 120000 }, async () => {
  const carousel = () => JSON.parse(readFileSync(join(FIXTURES, 'goggles-carousel.json'), 'utf8'));
  const withGaps = transitions => { const r = carousel(); r.motion.transitions = transitions; return r; };
  const a = rawFrames((await render(withGaps(['push', 'push']))).gif, 800, 1050);
  const b = rawFrames((await render(withGaps(['fade', 'push']))).gif, 800, 1050);
  // Three clips: hold, 3 tween frames, hold, 3 tween frames, hold.
  assert.equal(a.length, 9);
  assert.ok(meanDiff(a[2], b[2]) > 3, 'gap 1 changed, so its frames change a lot');
  assert.ok(meanDiff(a[6], b[6]) < 1, 'gap 2 did not change, so its frames barely do');
  assert.ok(meanDiff(a[4], b[4]) < 1, 'the hold between them is the same picture');
});
