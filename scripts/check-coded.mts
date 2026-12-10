/** The coded templates' auto layout (socials, stories, the homepage cards, the brand page's modules, the banners -- drawn
 *  by code, not from boards, so check-flow and check-grow don't see them): every design of every coded format drawn
 *  through the studio's shot page with a campaign's ordinary copy, then with its headline, line and button 1.5x and 2x
 *  as long. Counted for each: a line, the button or the logo cut off at the sheet's edge, and two of them -- or one and a
 *  product picture -- running into each other where they don't with the ordinary copy (words over a full-bleed photo are
 *  the design).
 *
 *  It writes one test campaign ("coded-gate") into the data folder it's given, which must be a test copy, served by a
 *  studio started on it (as check-flow):
 *
 *    node scripts/vite-run.mjs scripts/check-coded.mts <studio origin> <test data folder> [--record]
 *
 *  --record writes scripts/coded-baseline.json: the ordinary copy's boxes and the grown copy's faults. Otherwise: exits 1
 *  when the ordinary copy lands more than 1 px from the baseline, or the grown copy has a fault the baseline hasn't. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openPage, SETTLED } from '../server/shot.ts';
import { CODED } from '../src/render/templates/cdp-campaigns/codedTemplates';
import { templateById } from '../src/templates/registry';

const record = process.argv.includes('--record');
const [origin, data] = process.argv.slice(2).filter(x => x !== '--record');
if (!origin || !data) { console.error('usage: check-coded.mts <studio origin> <test data folder> [--record]'); process.exit(2); }
if (/Documents\/CDP_Studio|CDP-Studio\/data\b/.test(data)) { console.error('check-coded: refusing a designer\'s own data folder'); process.exit(2); }
const BASELINE = join(process.cwd(), 'scripts/coded-baseline.json');
const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : undefined;
if (!record && !baseline) { console.error('check-coded: no baseline (scripts/coded-baseline.json): run with --record'); process.exit(2); }

const spec = templateById('cdp_campaigns')!;
const COPY = { title: 'Ski Free with Helly Hansen', body: 'Get a free day of skiing with an eligible jacket or pant', cta: 'Shop Now' };
const longer = (s: string, k: number) => { const w = s.split(' '); let out = s, i = 0; while (out.length < s.length * k) out += ' ' + w[i++ % w.length]; return out; };
const assets = Object.entries(CODED).flatMap(([format, c]) => c.designs.map(d => ({ format, design: d.id,
  size: spec.formats.find(f => f.format === format)!.size, root: (id: string) => c.root(id, format),
  // Every line the design declares (its containers), written as a designer's edits are: a module's own lines (a
  // billboard's, a card's label, a callout's eyebrow) don't come from the asset's copy.
  texts: d.containers.filter(x => !/photo|cutout|shot|logo|gif|texture/.test(x.kind)).map(x => x.slot) })));
const WORDS: Record<string, string> = { headline: COPY.title, line: COPY.body, cta: COPY.cta, 'cta-2': 'Shop Women\u2019s', eyebrow: 'HELLY HANSEN', label: 'Shop All Jackets' };
const idOf = (a: typeof assets[number], i: number) => `${a.format}/g${i}/launch/base`;
const session = (k: number) => ({ v: 10, id: 'coded-gate', name: 'Coded templates gate (test)', templateId: 'cdp_campaigns',
  createdAt: '2026-12-10T00:00:00.000Z', updatedAt: new Date().toISOString(), brief: { text: '', html: '' },
  edits: { text: Object.fromEntries(assets.flatMap((a, i) => a.texts.filter(t => WORDS[t]).map(t => [`${a.root(idOf(a, i))}/${t}`, longer(WORDS[t], k)]))),
    paint: {}, move: {}, size: {}, pic: {}, hidden: {}, graphics: {}, gif: {} }, media: {}, content: {},
  assets: assets.map((a, i) => ({ id: `${a.format}/g${i}/launch/base`, format: a.format, size: a.size, scope: { phase: 'Launch' }, label: 'Gate',
    variant: a.design, copy: { title: longer(COPY.title, k), body: longer(COPY.body, k), cta: longer(COPY.cta, k) },
    media: { photo: 'gallery-113-2', brands: [] } })) });
const write = (k: number) => { mkdirSync(join(data, 'sessions'), { recursive: true }); writeFileSync(join(data, 'sessions', 'coded-gate.json'), JSON.stringify(session(k))); };

// Its words, button, logo and product picture (not a full-bleed background): their boxes on the sheet.
const READ = (root: string) => `(() => { const sheet = document.querySelector('.sheet'); if (!sheet) return null; const s = sheet.getBoundingClientRect();
  const out = {};
  for (const e of sheet.querySelectorAll('[data-id]')) { const id = e.dataset.id; if (!id.startsWith(${JSON.stringify(root + '/')})) continue;
    const key = id.slice(${root.length + 1});
    const kind = /\\/button$/.test(key) ? 'button' : /^(headline|line|cta|eyebrow|label|cta-2)$/.test(key) ? 'text' : /brand\\/0$/.test(key) ? 'logo'
      : /(product|image)\\/photo$/.test(key) ? 'picture' : undefined;
    if (!kind) continue;
    const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue;
    // A text's own words, not its box: what a reader sees.
    // (Each line by its line box -- its middle, a line-height tall -- not its glyph area: a tight line height (1.08) has
    // glyph areas poking past the line box, which isn't where the words sit.)
    let r = b; if (kind === 'text') { const g = document.createRange(); g.selectNodeContents(e); const lh = parseFloat(getComputedStyle(e).lineHeight) || 0;
      const rs = [...g.getClientRects()].map(x => lh ? { left: x.left, right: x.right, top: (x.top + x.bottom) / 2 - lh / 2, bottom: (x.top + x.bottom) / 2 + lh / 2 } : x);
      if (rs.length) r = { left: Math.min(...rs.map(x => x.left)), top: Math.min(...rs.map(x => x.top)), right: Math.max(...rs.map(x => x.right)), bottom: Math.max(...rs.map(x => x.bottom)) }; }
    // Its module: the sheet's child it sits in (a CPLP page's Card Hero between the LP's bands), when that isn't itself
    // -- and is a block with a size (a button's or a copy block's mover is a zero-size anchor, not a module).
    let m = e; while (m.parentElement && m.parentElement !== sheet) m = m.parentElement;
    const mr = m !== e ? m.getBoundingClientRect() : undefined, mb = mr && mr.width > 1 && mr.height > 1 ? mr : undefined;
    out[key] = { kind, box: [r.left - s.left, r.top - s.top, r.right - r.left, r.bottom - r.top], module: mb && [mb.left - s.left, mb.top - s.top, mb.width, mb.height] };
  }
  return { boxes: out, w: s.width, h: s.height }; })()`;
const shoot = async (a: typeof assets[number], i: number) => {
  const id = `${a.format}/g${i}/launch/base`;
  const page = await openPage(`${origin}/?shot=${encodeURIComponent(id)}&s=coded-gate`, a.size[0], 1000);
  try {
    await page.eval(SETTLED, { ms: 90_000, what: `${id} never settled` });
    await page.eval('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))', { ms: 30_000, what: 'fonts' });
    let last = '', got: any = null;
    for (let n = 0; n < 15; n++) { got = await page.eval(READ(a.root(id))); const now = JSON.stringify(got); if (now === last) break; last = now; await new Promise(r => setTimeout(r, 800)); }
    return got as { boxes: Record<string, { kind: string; box: number[]; module?: number[] }>; w: number; h: number } | null;
  } finally { await page.close(); }
};
const meet = (a: number[], b: number[]) => Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) > 2 && Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) > 2;
const faultsOf = (got: NonNullable<Awaited<ReturnType<typeof shoot>>>, ok: Set<string>) => {
  const out: string[] = [], e = Object.entries(got.boxes);
  for (const [k, v] of e) if (v.kind !== 'picture' && (v.box[0] < -1 || v.box[1] < -1 || v.box[0] + v.box[2] > got.w + 1 || v.box[1] + v.box[3] > got.h + 1)) out.push(`${k} cut off`);
  for (const [k, v] of e) { const m = (v as any).module as number[] | undefined;
    if (m && v.kind !== 'picture' && (v.box[1] < m[1] - 1 || v.box[1] + v.box[3] > m[1] + m[3] + 1)) out.push(`${k} spills out of its module`); }
  for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) {
    const [a, x] = e[i], [b, y] = e[j];
    if (x.kind === 'picture' && y.kind === 'picture') continue;
    // (A button's words are inside the button.)
    if ((a === 'cta' && b === 'cta/button') || (b === 'cta' && a === 'cta/button') || (a.startsWith('cta-2') && b.startsWith('cta-2'))) continue;
    const p = `${a} runs into ${b}`;
    if (meet(x.box, y.box) && !ok.has(p)) out.push(p);
  }
  return out;
};
const pairsOf = (got: NonNullable<Awaited<ReturnType<typeof shoot>>>) => new Set(faultsOf(got, new Set()).filter(f => f.includes(' runs into ')));

const now: Record<string, { boxes: Record<string, number[]>; grow: Record<string, string[]> }> = {};
write(1);
for (const [i, a] of assets.entries()) {
  const got = await shoot(a, i); if (!got) throw new Error(`${a.format} ${a.design}: no sheet drawn`);
  now[`${a.format}:${a.design}`] = { boxes: Object.fromEntries(Object.entries(got.boxes).map(([k, v]) => [k, v.box])), grow: {} };
  (now[`${a.format}:${a.design}`] as any).pairs = [...pairsOf(got)];
}
for (const k of [1.5, 2]) {
  write(k);
  for (const [i, a] of assets.entries()) {
    const key = `${a.format}:${a.design}`, got = await shoot(a, i); if (!got) throw new Error(`${key}: no sheet drawn at ${k}x`);
    now[key].grow[`${k}x`] = faultsOf(got, new Set((now[key] as any).pairs));
  }
}
const total = (k: string) => Object.values(now).reduce((t, r) => t + r.grow[k].length, 0);
if (record) {
  writeFileSync(BASELINE, JSON.stringify({ recorded: new Date().toISOString(), designs: now }, null, 1));
  console.log(`check:coded: baseline recorded for ${assets.length} designs (1.5x ${total('1.5x')} faults, 2x ${total('2x')})`); process.exit(0);
}
const faults: string[] = [];
for (const [key, r] of Object.entries(now)) {
  const was = baseline.designs[key]; if (!was) { faults.push(`${key}: not in the baseline (a new design: record again)`); continue; }
  for (const [k, b] of Object.entries(was.boxes as Record<string, number[]>)) {
    const c = r.boxes[k]; if (!c) { faults.push(`${key}: ${k} missing`); continue; }
    const err = Math.max(...b.map((v, i) => Math.abs(v - c[i]))); if (err > 1) faults.push(`${key}: ${k} ${err.toFixed(1)} px from where it was (x y w h ${b.map(v => Math.round(v)).join(' ')} -> ${c.map(v => Math.round(v)).join(' ')})`);
  }
  for (const k of ['1.5x', '2x']) for (const f of r.grow[k]) if (!was.grow[k].includes(f)) faults.push(`${key} ${k}: ${f} (new)`);
}
for (const [key, r] of Object.entries(now)) for (const k of ['1.5x', '2x']) console.log(`${key.padEnd(36)} ${k}: ${r.grow[k].length ? r.grow[k].join('; ') : 'clear'}`);
console.log(`check:coded: ${assets.length} designs; grown copy faults 1.5x ${total('1.5x')} (baseline ${Object.values(baseline.designs).reduce((t: number, r: any) => t + r.grow['1.5x'].length, 0)}), 2x ${total('2x')} (baseline ${Object.values(baseline.designs).reduce((t: number, r: any) => t + r.grow['2x'].length, 0)})`);
if (faults.length) { console.error(`check:coded: ${faults.length} faults`); for (const f of faults.slice(0, 60)) console.error('  ✗', f); process.exit(1); }
console.log('check:coded: the ordinary copy where it was; no grown copy fault the baseline hasn\'t');
process.exit(0);
