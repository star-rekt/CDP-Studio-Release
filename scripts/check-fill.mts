/** The CDP fill on real briefs, replayed from their saved readings (no Claude call): every piece of copy a brief
 *  supplies under a label ("Headline:", "Subject line (FORM suggested):", "Hero CTA:", "Frame 2:", "Copy block 1
 *  (verbatim):") must end up in an asset, or be listed in the Copy panel as not placed -- never dropped quietly. And:
 *  the email's subject and preview are the brief's (never a template's own, never empty when it has email copy), a scripted story frame carries
 *  its line, a headline goes in whole, and the brand page's category cards carry the brief's categories.
 *
 *  The briefs are the company's own, so they're never committed: each is a fixture in data/fill-fixtures/*.json
 *  ({ name, templateId, brief: { text, html }, content }), saved from a campaign made by Create. No fixtures: skipped.
 *
 *    node scripts/vite-run.mjs scripts/check-fill.mts
 *
 *  Exits 1 and names every failure, the same contract every other `check:*` script keeps. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSheet } from '../src/sheet/build';
import { cdpFill, unplacedLines } from '../src/sheet/cdpFill';
import { deliverableFormats, type Content } from '../src/model/briefContent';
import { readCdpBrief } from '../src/model/cdpBrief';

const DIR = join(process.cwd(), 'data', 'fill-fixtures');
const files = existsSync(DIR) ? readdirSync(DIR).filter(f => f.endsWith('.json')) : [];
if (!files.length) { console.log('check:fill: no fixtures in data/fill-fixtures -- skipped'); process.exit(0); }

const norm = (x?: string) => (x ?? '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&')
  .replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[®™©]/g, '').replace(/[\u2028\n\r\t]+/g, ' ').replace(/\s+\/\s+/g, ' ').replace(/\s+/g, ' ')
  .toLowerCase().trim().replace(/^["']+|["'.!:,;]+$/g, '').trim();
const words = (x: string) => x.split(/[^a-z0-9%$']+/).filter(Boolean);

/** Copy under a label, found by plain code: the test's own reading, not the app's. */
function labelled(text: string) {
  const LABEL = /^(?:[-•*·]\s*)?(?:hero\s+|email\s+|primary\s+|secondary\s+|plp\s+card\s+|hp\s+card\s+)?(headline|sub-?head(?:line)?|sub\s+header\s+text|subject(?:\s+line)?|preview(?:\s+text)?|pre-?header|cta|button(?:\s+copy)?|tagline|caption|post(?:\s+copy)?|(?:hero\s+)?body\s+copy|copy\s+block\s*\d*|sale\s+copy|app\s+copy|intro\s+copy|closer|slide\s*\d+|frame\s*\d+|below\s+hero\s+image)\b([^:\n]{0,50}):\s*(.*)$/i;
  const VOID = /\b(n\/a|not specified|tbd|tbc|tk|incomplete|not yet provided|to confirm|none|see comment|see below|above)\b|^\[|^\s*$/i;
  const out = new Map<string, { label: string; text: string }>();
  const lines = text.split('\n').map(l => l.trim());
  lines.forEach((l, i) => {
    const m = LABEL.exec(l); if (!m) return;
    let v = m[3].trim();
    if (!v && lines[i + 1] && /^["“]/.test(lines[i + 1])) v = lines[i + 1];
    if (/\b(not specified|not supplied|not provided|was not sourced|has been removed|n\/a)\b/i.test(v)) return;
    // A second label on the same line ("Start With Comfort.   Optional line: Save 20%…") starts another item.
    v = v.split(/\s{2,}|\s+(?=(?:optional\s+line|call\s+to\s+action|cta|subhead(?:line)?|body)\s*:)/i)[0].trim();
    const quoted = [...v.matchAll(/["“]([^"”]{3,})["”]?/g)].map(x => x[1]);
    for (const x of quoted.length ? quoted : [v.replace(/\s*\((?:corrected|added|updated|see)[^)]*\)\s*$/i, '')]) {
      const n = norm(x);
      if (n.length >= 4 && n.length <= 400 && !VOID.test(x)) out.set(n, { label: m[1], text: x.trim() });
    }
  });
  return out;
}

const faults: string[] = [];
let lines = 0, placed = 0, listed = 0;
for (const f of files) {
  const fx = JSON.parse(readFileSync(join(DIR, f), 'utf8')) as { name: string; templateId: string; brief: { text: string; html?: string }; content: Content };
  const say = (what: string) => faults.push(`${fx.name.slice(0, 48)}: ${what}`);
  // As Create makes it: the brief's assets (and those Claude read that its labels missed), then the fill.
  let sheet = buildSheet(fx.brief.text, fx.templateId, fx.name, fx.brief.html ?? '');
  const asked = deliverableFormats(fx.content), have = new Set(sheet.assets.map(a => a.format));
  const extra = Object.entries(asked).filter(([k]) => !have.has(k));
  if (extra.length) sheet = buildSheet(fx.brief.text, fx.templateId, fx.name, fx.brief.html ?? '', undefined,
    { formats: [...have, ...extra.map(([k]) => k)], quantities: Object.fromEntries(extra) });
  const filled = cdpFill({ ...sheet, content: fx.content }, fx.content, {}, []).sheet;
  const shown = [...filled.assets.flatMap(a => Object.values(a.copy ?? {})), ...Object.values(filled.edits.text)]
    .filter((v): v is string => typeof v === 'string').map(norm);
  const left = unplacedLines(fx.content, filled.assets, filled.edits.text).map(u => norm(u.text));
  const isPlaced = (n: string) => shown.some(x => x.includes(n) || (n.includes(x) && words(x).length >= Math.max(3, 0.6 * words(n).length)));

  // 1. Nothing the brief labels as copy is dropped without being listed.
  for (const [n, it] of labelled(fx.brief.text)) {
    lines++;
    if (isPlaced(n)) placed++;
    else if (left.some(x => x.includes(n) || n.includes(x))) listed++;
    else say(`"${it.text.slice(0, 70)}" (${it.label}) is in no asset and not listed in the Copy panel`);
  }
  // 2. The email's subject and preview: the brief's own, or empty.
  const brief = norm(fx.brief.text);
  for (const a of filled.assets.filter(x => x.format === 'email-body')) for (const k of ['subject', 'preview'] as const) {
    const v = a.copy[k];
    if (v && !brief.includes(norm(v))) say(`the email's ${k} "${v.slice(0, 60)}" isn't the brief's`);
    // ... and never empty when the brief has email copy to take it from (its subject band would show a placeholder).
    if (!v && (fx.content.copy ?? []).some(l => l.for === 'email' || l.for === 'any')) say(`the email's ${k} is empty though the brief has email copy`);
  }
  // 3. Each scripted story frame carries its line.
  const slides = readCdpBrief(fx.brief.text).slides;
  filled.assets.filter(a => a.format === 'paid-social-story').forEach((a, i) => {
    const want = slides[i]?.headline;
    if (want && norm(a.copy.title) !== norm(want)) say(`story frame ${i + 1} shows "${a.copy.title}", the brief scripts "${want}"`);
  });
  // 4. The campaign's headline is never set cut short ("Layer Smarter." for "Layer Smarter. Ride Longer."): an asset
  // showing only its opening words fails.
  const head = norm(fx.content.headline);
  if (head) for (const x of shown) if (x.length >= 4 && x.length < head.length && head.startsWith(x) && !shown.some(y => y.includes(head)))
    say(`the headline "${fx.content.headline}" is cut to "${x}"`);
  // 5. The brand page's category cards carry the brief's categories.
  const nav = readCdpBrief(fx.brief.text).nav;
  if (nav.length && filled.assets.some(a => a.format === 'cplp-card'))
    for (const c of nav.slice(0, filled.assets.filter(a => a.format === 'cplp-card').length))
      if (!Object.values(filled.edits.text).some(v => norm(v) === norm(c))) say(`the category card "${c}" isn't labelled`);
}

console.log(`check:fill: ${files.length} briefs, ${lines} labelled lines -- ${placed} placed, ${listed} listed in the Copy panel, ${lines - placed - listed} dropped`);
if (faults.length) { for (const x of faults) console.error('  ✗', x); process.exit(1); }
