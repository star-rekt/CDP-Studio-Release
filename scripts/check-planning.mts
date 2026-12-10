/** The planning stage, every asset type: what Create makes from each saved brief -- the rules reader (cdpBrief), Claude's
 *  saved reading of the brief (its deliverables, added only where the brief's WHERE allows them), merged as Studio's
 *  Create merges them -- held to the asset list checked by hand against each brief's own words (WHERE, its deliverables,
 *  its "no …" sentences, its counts) on 2026-12-10. No Claude call: the readings are the briefs' saved ones.
 *
 *    node scripts/vite-run.mjs scripts/check-planning.mts
 *
 *  Reads the company's briefs in data/fill-fixtures and their expected lists in data/planning-expected.json (both
 *  gitignored); none there: skipped. Exits 1 on any brief whose assets differ. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { readCdpBrief } from '../src/model/cdpBrief';
import { buildSheet } from '../src/sheet/build';
import { deliverableFormats } from '../src/model/briefContent';

const DIR = 'data/fill-fixtures', EXPECTED = 'data/planning-expected.json';
if (!existsSync(EXPECTED)) { console.log('check:planning: no data/planning-expected.json -- skipped'); process.exit(0); }
const expected: Record<string, Record<string, number>> = JSON.parse(readFileSync(EXPECTED, 'utf8'));

/** What Create makes from a brief and Claude's reading of it (Studio.tsx, Create). */
export function planned(text: string, name: string, content: Parameters<typeof deliverableFormats>[0]): Record<string, number> {
  const sheet = buildSheet(text, 'cdp_campaigns', name), have = new Set(sheet.assets.map(a => a.format)), where = readCdpBrief(text).where;
  const out: Record<string, number> = {};
  for (const a of sheet.assets) out[a.format] = (out[a.format] ?? 0) + 1;
  for (const [f, n] of Object.entries(deliverableFormats(content)))
    if (!have.has(f) && (!where || where.other || where.formats.includes(f)) && !(f === 'email-body' && have.has('secondary-email'))) out[f] = n;
  return out;
}

const faults: string[] = [];
let n = 0;
for (const f of readdirSync(DIR).filter(f => f.endsWith('.json')).sort()) {
  const key = f.replace(/\.json$/, ''), want = expected[key];
  if (!want) { faults.push(`${key}: no expected list (check it by hand, then add it)`); continue; }
  const j = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'));
  const got = planned(typeof j.brief === 'string' ? j.brief : j.brief?.text ?? '', j.name, j.content ?? {});
  n++;
  for (const fmt of new Set([...Object.keys(want), ...Object.keys(got)]))
    if ((want[fmt] ?? 0) !== (got[fmt] ?? 0)) faults.push(`${key}: ${fmt} ${got[fmt] ?? 0}, expected ${want[fmt] ?? 0}`);
}
if (faults.length) { console.error(`check:planning: ${faults.length} faults`); for (const x of faults) console.error('  ✗', x); process.exit(1); }
console.log(`check:planning: ${n} briefs -- every asset type and count as checked against the brief`);
