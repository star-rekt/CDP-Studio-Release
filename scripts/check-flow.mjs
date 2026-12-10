/** Gate 1 for auto layout as flow: with the boards' own words, every layer must land where the board puts it, within
 *  1 px. Every board design the app draws from a Figma frame -- each email with all of its own sections, every section
 *  source, the LP and PLP designs and their flipped variants -- is opened through the studio's own shot page (`?shot=`)
 *  and every drawn layer and editable slot compared with the baseline: where each landed with the board's fixed
 *  places, recorded (`--record`) on 2026-12-10 before flow became the only way the boards are drawn
 *  (scripts/flow-baseline.json). Record again only when a board is added or recompiled.
 *
 *  It writes one test campaign ("flow-gate") into the data folder it's given, which must be a test copy -- never a
 *  designer's own -- served by a studio started on it:
 *
 *    SAC_PORT=5397 SAC_AI_PORT=5398 SAC_STUDIO_DATA_DIR=<test data> BROWSER=none npm run dev
 *    node scripts/check-flow.mjs http://localhost:5397 <test data> [out.json] [--record]
 *
 *  Exits 1 and names every layer more than 1 px off. (Paid social and story aren't drawn from their frames -- they
 *  are coded layouts -- so they have nothing to compare.) */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openPage, SETTLED } from '../server/shot.ts';

const record = process.argv.includes('--record');
const [origin, data, outFile] = process.argv.slice(2).filter(x => x !== '--record');
const BASELINE = join(process.cwd(), 'scripts/flow-baseline.json');
const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
if (!record && !baseline.boxes) { console.error('check-flow: no baseline (scripts/flow-baseline.json): run with --record'); process.exit(2); }
if (!origin || !data) { console.error('usage: node scripts/check-flow.mjs <studio origin> <test data folder> [out.json]'); process.exit(2); }
if (/Documents\/CDP_Studio/.test(data)) { console.error('check-flow: refusing a designer\'s own data folder'); process.exit(2); }

// The designs, read off designs.ts (generated: one `{ id: '…', format: '…', … size: [w, h]` per design).
const src = readFileSync(join(process.cwd(), 'src/render/templates/cdp-campaigns/designs.ts'), 'utf8');
const designs = [...src.matchAll(/\{ id: '([^']+)', format: '([^']+)',[^\n]*?size: \[([\d.]+), ([\d.]+)\]/g)]
  .map(m => ({ id: m[1], format: m[2], w: Math.round(+m[3]), h: Math.round(+m[4]) }));
const sectionsOf = id => {
  // Each email's sections: the JSON on its `sections:` line.
  const at = src.indexOf(`{ id: '${id}', format: 'email-body'`), line = /\n {4}sections: (\[[^\n]*\])(?:, brand: [^\n]*)?,\n/.exec(src.slice(at));
  return line ? JSON.parse(line[1]).map(s => s.kind) : [];
};

const assets = [];
const add = (format, variant, w, h, extra = {}) => assets.push({ id: `gate/${format}/${variant}${extra.tag ?? ''}`, format, size: [w, h],
  scope: { phase: 'Launch' }, label: 'Gate', variant, copy: {}, media: { photo: 'gallery-113-2', brands: [] }, ...extra.asset });
for (const d of designs) {
  if (d.format === 'email-body') {
    // Every one of its own sections (its nav and retired rows included), not only the ones offered.
    const parts = sectionsOf(d.id).map((kind, section) => ({ kind, section })).filter(p => p.kind !== 'notes')
      .map(p => ({ design: d.id, section: p.section, key: `s${p.section}` }));
    add('email-body', d.id, d.w, d.h, { asset: { parts } });
  } else if (['lp-desktop', 'lp-mobile', 'plp-card-desktop', 'plp-card-mobile'].includes(d.format)) {
    add(d.format, d.id, d.w, d.h);
    if (d.format === 'lp-desktop' || d.format === 'plp-card-desktop') add(d.format, `${d.id}~flip`, d.w, d.h);
  }
}
// Every section source, each in an email of its own.
const sources = designs.filter(d => d.format === 'email-section');
add('email-body', 'design-1', 1200, 2000, { tag: '-sources', asset: { parts: sources.map(d => ({ design: `section:${d.id}`, section: 0, key: d.id })) } });

const now = new Date().toISOString();
const session = { v: 10, id: 'flow-gate', createdAt: now, updatedAt: now, name: 'Flow gate (test)', brief: { text: '', html: '' },
  templateId: 'cdp_campaigns', assets, edits: { text: {}, paint: {}, move: {}, size: {}, pic: {}, hidden: {}, graphics: {}, gif: {} },
  media: {}, content: {} };
mkdirSync(join(data, 'sessions'), { recursive: true });
writeFileSync(join(data, 'sessions', 'flow-gate.json'), JSON.stringify(session));

// Every drawn layer (data-layer) and every editable slot (data-id), by its id and its turn among same ids.
// Every drawn layer (data-layer) and every editable slot (data-id), by its id and its turn among same ids, placed from
// the top of its own section (a band of an email; the sheet itself for a page): a section that closes up where the
// template takes a block out (a layer that draws nothing: another product's swatches) must not count against the
// sections after it.
const BOXES = `(() => { const sheet = document.querySelector('.sheet'); if (!sheet) return null;
  const bands = [...document.querySelectorAll('.band')]; if (!bands.length) bands.push(sheet);
  const seen = {}, out = {};
  for (const e of document.querySelectorAll('[data-layer], [data-id]')) {
    if (e.classList.contains('fl-cell') || e.dataset.takenOut !== undefined) continue;
    const k = e.dataset.layer ? 'L' + e.dataset.layer : 'I' + e.dataset.id; seen[k] = (seen[k] ?? 0) + 1;
    const b = e.getBoundingClientRect();
    // A zero-size anchor (a button's mover: what it holds is measured on its own) has no place to compare.
    if (!b.width && !b.height) continue;
    const band = Math.max(0, bands.indexOf(e.closest('.band') ?? sheet)), o = bands[band].getBoundingClientRect();
    out[k + '#' + seen[k]] = [b.left - o.left, b.top - o.top, b.width, b.height, band];
  }
  return { boxes: out, h: sheet.getBoundingClientRect().height,
    bands: bands.map(b => ({ h: b.getBoundingClientRect().height, takenOut: !!b.querySelector('[data-taken-out]') })) }; })()`;
const shoot = async a => {
  const page = await openPage(`${origin}/?shot=${encodeURIComponent(a.id)}&s=flow-gate`, a.size[0], 1000);
  try {
    await page.eval(SETTLED, { ms: 90_000, what: `${a.id} never settled` });
    // Every web font in, and two frames drawn with them: measured before a font lands, a line comes out a size wider.
    await page.eval('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))', { ms: 30_000, what: 'fonts' });
    // And settled: smart placement moves and sizes the copy once its photo is read, a moment after the page is drawn
    // -- measured until two readings a second apart agree (at most 20 s).
    let last = '', boxes = null;
    for (let i = 0; i < 20; i++) {
      boxes = await page.eval(BOXES);
      const now = JSON.stringify(boxes);
      if (now === last) break;
      last = now; await new Promise(r => setTimeout(r, 1000));
    }
    return boxes;
  }
  finally { await page.close(); }
};

if (record) {
  const boxes = {};
  for (const a of assets) { boxes[a.id] = await shoot(a); console.log(`recorded ${a.id}`); }
  writeFileSync(BASELINE, JSON.stringify({ ...baseline, recorded: new Date().toISOString(), boxes }));
  console.log(`check:flow: baseline recorded for ${assets.length} designs`); process.exit(0);
}
const report = [], faults = [];
for (const a of assets) {
  const off = baseline.boxes[a.id], on = await shoot(a);
  if (!off) { faults.push(`${a.id}: not in the baseline (a new board: record again)`); continue; }
  if (!on) { faults.push(`${a.id}: no sheet drawn`); continue; }
  let n = 0, worst = 0; const bad = [], closed = [];
  // A section where a taken-out block gave up its room: how far it closed up (reported, not a fault).
  on.bands.forEach((b, i) => { if (b.takenOut && off.bands[i]) closed.push({ section: i, by: +(off.bands[i].h - b.h).toFixed(1) }); });
  const open = i => !on.bands[i]?.takenOut;
  for (const [k, b] of Object.entries(off.boxes)) {
    if (!open(b[4])) continue;
    const c = on.boxes[k];
    if (!c) { bad.push({ k, err: 'missing (in the baseline)' }); continue; }
    n++;
    const err = Math.max(...b.slice(0, 4).map((v, i) => Math.abs(v - c[i])));
    worst = Math.max(worst, err);
    if (err > 1) bad.push({ k, err: +err.toFixed(1), off: b.slice(0, 4).map(v => +v.toFixed(1)), on: c.slice(0, 4).map(v => +v.toFixed(1)) });
  }
  // Each section's height, apart from those that closed up; the sheet's, less what they closed up by.
  off.bands.forEach((b, i) => { if (open(i) && on.bands[i] && Math.abs(b.h - on.bands[i].h) > 1) bad.push({ k: `section ${i} height`, err: +Math.abs(b.h - on.bands[i].h).toFixed(1), off: [b.h], on: [on.bands[i].h] }); });
  const dh = +(on.h - off.h + closed.reduce((t, c) => t + c.by, 0)).toFixed(1);
  report.push({ asset: a.id, compared: n, worst: +worst.toFixed(2), heightChange: dh, closed, bad });
  console.log(`${a.id.padEnd(44)} ${String(n).padStart(5)} boxes  worst ${worst.toFixed(1).padStart(6)} px  ${bad.length ? `✗ ${bad.length} off` : '✓'}${dh ? `  sheet height ${dh > 0 ? '+' : ''}${dh}` : ''}${closed.length ? `  (closed up where a block is taken out: ${closed.map(c => `section ${c.section} by ${c.by} px`).join(', ')})` : ''}`);
  for (const b of bad) faults.push(`${a.id}: ${b.k} ${typeof b.err === 'number' ? `${b.err} px off (off ${b.off} → on ${b.on})` : b.err}`);
  if (Math.abs(dh) > 1) faults.push(`${a.id}: sheet height changed by ${dh} px`);
}
if (outFile) writeFileSync(outFile, JSON.stringify(report, null, 1));
console.log(`check:flow: ${assets.length} designs, ${report.reduce((s, r) => s + r.compared, 0)} boxes compared, ${faults.length} faults`);
if (faults.length) { for (const f of faults.slice(0, 60)) console.error('  ✗', f); if (faults.length > 60) console.error(`  … and ${faults.length - 60} more`); process.exit(1); }
