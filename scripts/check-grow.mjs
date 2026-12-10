/** Gate 2 for auto layout as flow: copy that grows pushes what follows instead of running into it. Every board design
 *  in the flow gate's test campaign (scripts/check-flow.mjs writes it) is read for its text slots, then every line is
 *  made 1.5x and 2x as long -- as ordinary text edits, as a designer's retyping is -- and drawn. Counted, for each: a
 *  text cut off at its section's edge, and a text running into another text, a button or a picture it doesn't touch on
 *  the board (a headline set over its photo by design isn't a fault). Each fault says whether the text flows (in an
 *  auto-layout frame) or keeps a fixed place on the board.
 *
 *    node scripts/check-grow.mjs <studio origin> <test data folder> [out.json] [--record]   (after check-flow, same server)
 *
 *  Exits 1 when a flowing text is cut off or runs into something, or when there are more faults in all than the
 *  baseline: the boards drawn at their fixed places, recorded (`--record`) on 2026-12-10 before flow became the only way
 *  they are drawn (scripts/flow-baseline.json, `grow`). */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openPage, SETTLED } from '../server/shot.ts';

const [origin, data, outFile] = process.argv.slice(2).filter((x, i, all) => x !== '--only' && x !== '--record' && all[i - 1] !== '--only');
const record = process.argv.includes('--record');
const BASELINE = join(process.cwd(), 'scripts/flow-baseline.json');
const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
if (!record && !baseline.grow) { console.error('check-grow: no baseline (scripts/flow-baseline.json): run with --record'); process.exit(2); }
if (!origin || !data) { console.error('usage: node scripts/check-grow.mjs <studio origin> <test data folder> [out.json]'); process.exit(2); }
if (/Documents\/CDP_Studio/.test(data)) { console.error('check-grow: refusing a designer\'s own data folder'); process.exit(2); }
const base = JSON.parse(readFileSync(join(data, 'Sessions', 'flow-gate.json'), 'utf8'));
// --only <asset id>: that design alone (a quick look; the gate is every design).
const only = process.argv.indexOf('--only') > 0 ? process.argv[process.argv.indexOf('--only') + 1] : null;
if (only) base.assets = base.assets.filter(a => a.id === only);

// What's drawn, by kind: texts (editable runs), pictures, buttons (a mover's drawn layers, as one box), sections.
const READ = `(() => { const sheet = document.querySelector('.sheet').getBoundingClientRect();
  const at = b => [b.left - sheet.left, b.top - sheet.top, b.width, b.height];
  const seen = {}, key = k => { seen[k] = (seen[k] ?? 0) + 1; return k + '#' + seen[k]; };
  const bandOf = e => e.closest('.band') ?? document.querySelector('.sheet');
  const bands = [...document.querySelectorAll('.band')];
  // Each thing's ancestry up to the sheet: [element number, lays children out in flow (flex), placed absolutely].
  const ids = new WeakMap(); let n = 0;
  const up = e => { const out = []; for (let x = e; x && !x.classList?.contains('sheet'); x = x.parentElement) {
    if (!ids.has(x)) ids.set(x, ++n); const c = getComputedStyle(x); out.push([ids.get(x), c.display === 'flex', c.position === 'absolute']); } return out; };
  const things = [];
  for (const e of document.querySelectorAll('.ed[data-id]')) { const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue;
    things.push({ k: key('T' + e.dataset.id), kind: 'text', box: at(b), band: bands.indexOf(bandOf(e)), flows: !!e.closest('.fl-cell'),
      wraps: !!e.closest('[data-wraps]'), words: e.textContent, up: up(e) }); }
  for (const e of document.querySelectorAll('[data-id]:not(.ed):not(.mv)')) { const b = e.getBoundingClientRect(); if (b.width < 8 || b.height < 8 || e.querySelector('.ed') || e.closest('.mv')) continue;
    things.push({ k: key('P' + e.dataset.id), kind: 'picture', box: at(b), band: bands.indexOf(bandOf(e)), up: up(e) }); }
  for (const e of document.querySelectorAll('.mv[data-id]')) { const rs = [...e.querySelectorAll('[data-layer]')].map(x => x.getBoundingClientRect()).filter(r => r.width && r.height);
    if (!rs.length) continue; const l = Math.min(...rs.map(r => r.left)), t = Math.min(...rs.map(r => r.top)), r = Math.max(...rs.map(r => r.right)), b = Math.max(...rs.map(r => r.bottom));
    things.push({ k: key('B' + e.dataset.id), kind: 'button', box: [l - sheet.left, t - sheet.top, r - l, b - t], band: bands.indexOf(bandOf(e)), inside: [...e.querySelectorAll('.ed[data-id]')].map(x => x.dataset.id), up: up(e.parentElement) }); }
  return { things, bands: bands.map(b => at(b.getBoundingClientRect())), sheet: [0, 0, sheet.width, sheet.height] }; })()`;

const shoot = async (session, a) => {
  const page = await openPage(`${origin}/?shot=${encodeURIComponent(a.id)}&s=${session}`, a.size[0], 1000);
  try {
    await page.eval(SETTLED, { ms: 90_000, what: `${a.id} never settled` });
    await page.eval('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))', { ms: 30_000, what: 'fonts' });
    let last = '', got = null;
    for (let i = 0; i < 20; i++) { got = await page.eval(READ); const now = JSON.stringify(got); if (now === last) break; last = now; await new Promise(r => setTimeout(r, 1000)); }
    return got;
  } finally { await page.close(); }
};

const meet = (a, b, by = 2) => Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) > by && Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) > by;
const pairsOf = got => {
  const out = new Set(), texts = got.things.filter(t => t.kind === 'text');
  for (const t of texts) for (const o of got.things) {
    if (o === t || (o.kind === 'button' && o.inside.some(id => t.k.startsWith('T' + id + '#')))) continue;
    if (meet(t.box, o.box)) out.add(`${t.k}|${o.k}`);
  }
  return out;
};
// Flow's job or not. Two things meeting are flow's to keep apart when their nearest common parent lays its children out
// in flow and neither is placed absolutely on the way up to it (two blocks of one column). Met in a frame the designer
// laid out freely (a card's words over its picture, a spec's callouts round its drawing), they're the copy budget's.
const flowPair = (t, o) => {
  const mine = new Map(t.up.map((x, i) => [x[0], i]));
  const j = o.up.findIndex(x => mine.has(x[0])); if (j < 0) return false;
  const i = mine.get(o.up[j][0]);
  return t.up[i][1] && !t.up.slice(0, i).some(x => x[2]) && !o.up.slice(0, j).some(x => x[2]);
};
// Cut off at its section's edge is flow's when nothing on its way up to the section is placed absolutely: the section
// should have grown round it.
const flowCut = t => { const i = t.up.findIndex((x, k) => k > 0 && x === t.up.at(-1)); return !t.up.slice(0, -1).some(x => x[2]); };
// Longer by k: the line's own words again, cycled, to k times its length (whole words).
const longer = (s, k) => { const w = s.trim().split(/\s+/); if (!w[0]) return s; let out = s.trim(), i = 0; while (out.length < s.trim().length * k) out += ' ' + w[i++ % w.length]; return out; };

const report = [], faults = [];
const totals = {};
for (const a of base.assets) {
  // The board's own words, and where everything sits with them (as the board has it: check-flow).
  const board = await shoot('flow-gate', a);
  const known = pairsOf(board);
  // Only words a reader sees on the board: inside their section (a designer's notes, cut out of the email, aren't).
  const inside = t => { const b = t.band >= 0 ? board.bands[t.band] : board.sheet; return t.box[1] >= b[1] - 1 && t.box[1] + t.box[3] <= b[1] + b[3] + 1; };
  const seen = new Set(board.things.filter(t => t.kind === 'text' && inside(t)).map(t => t.k));
  const words = Object.fromEntries(board.things.filter(t => seen.has(t.k)).map(t => [t.k.slice(1).replace(/#\d+$/, ''), t.words]));
  for (const k of [1.5, 2]) {
    const name = `flow-grow-${String(k).replace('.', '-')}`;
    const text = Object.fromEntries(Object.entries(words).filter(([, v]) => v.trim()).map(([id, v]) => [id, longer(v, k)]));
    writeFileSync(join(data, 'Sessions', `${name}.json`), JSON.stringify({ ...base, id: name, name: `Flow grow ${k}x (test)`, edits: { ...base.edits, text } }));
    {
      const got = await shoot(name, a);
      const cut = got.things.filter(t => t.kind === 'text' && seen.has(t.k)).filter(t => { const b = t.band >= 0 ? got.bands[t.band] : got.sheet;
        return t.box[1] < b[1] - 1 || t.box[1] + t.box[3] > b[1] + b[3] + 1 || t.box[0] < b[0] - 1 || t.box[0] + t.box[2] > b[0] + b[2] + 1; });
      const hits = [...pairsOf(got)].filter(p => !known.has(p) && seen.has(p.split('|')[0]));
      // Held to the bar: a wrapping text, where keeping it clear is flow's job. A one-line label or button is the fit's
      // and the copy budget's; words in a freely laid-out card or callout are the copy budget's.
      const thing = k => got.things.find(x => x.k === k);
      const row = { asset: a.id, k,
        cut: cut.map(t => ({ k: t.k, flows: !!t.wraps && flowCut(t) })),
        hits: hits.map(p => { const [t, o] = p.split('|').map(thing); return { p, flows: !!t.wraps && flowPair(t, o) }; }) };
      report.push(row);
      const tag = `${k}x`;
      totals[tag] ??= { cut: 0, hits: 0, cutFlowing: 0, hitsFlowing: 0 };
      totals[tag].cut += cut.length; totals[tag].hits += hits.length;
      totals[tag].cutFlowing += row.cut.filter(t => t.flows).length; totals[tag].hitsFlowing += row.hits.filter(h => h.flows).length;
      console.log(`${a.id.padEnd(40)} ${tag}: ${String(cut.length).padStart(3)} cut off (${row.cut.filter(t => t.flows).length} flow's job), ${String(hits.length).padStart(3)} run into something (${row.hits.filter(h => h.flows).length} flow's job)`);
      if (!record) {
        for (const t of row.cut.filter(t => t.flows)) faults.push(`${a.id} ${k}x: ${t.k} is cut off at its section's edge`);
        for (const h of row.hits.filter(h => h.flows)) faults.push(`${a.id} ${k}x: ${h.p.replace('|', ' runs into ')}`);
      }
    }
  }
}
console.log('\ncheck:grow totals');
for (const [tag, t] of Object.entries(totals)) console.log(`  ${tag}: ${t.cut} cut off (${t.cutFlowing} flowing), ${t.hits} run into something (${t.hitsFlowing} flowing)`);
if (record) {
  writeFileSync(BASELINE, JSON.stringify({ ...baseline, grow: Object.fromEntries(Object.entries(totals).map(([k, t]) => [k, t.cut + t.hits])) }));
  console.log(`check:grow: baseline recorded (${Object.entries(totals).map(([k, t]) => `${k} ${t.cut + t.hits}`).join(', ')})`); process.exit(0);
}
for (const k of ['1.5x', '2x']) {
  const now = totals[k], was = baseline.grow[k];
  if (now && was !== undefined && now.cut + now.hits > was) faults.push(`${k}: more faults than the boards at their fixed places (${now.cut + now.hits} against ${was})`);
}
if (outFile) writeFileSync(outFile, JSON.stringify(report, null, 1));
if (faults.length) { console.error(`check:grow: ${faults.length} faults`); for (const f of faults.slice(0, 80)) console.error('  ✗', f); process.exit(1); }
console.log('check:grow: no flowing text cut off or running into anything');
