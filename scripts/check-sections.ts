/** CDP's email sections, checked without a browser: each design's sections
 *  are contiguous bands that make up its whole frame.
 *
 *  Exits 1 and names every failure, the same contract every other
 *  `check:*` script keeps. */
import { DESIGNS as CDP } from '../src/render/templates/cdp-campaigns/designs.ts';
import { cdpOwnParts, cdpNotes } from '../src/render/templates/cdp-campaigns/sections.ts';
import { describeSection } from '../src/render/templates/cdp-campaigns/understand.ts';

const faults: string[] = [];
const expect = (ok: boolean, what: string) => { if (!ok) faults.push(what); };

// 1. A design's own sections stack back to the whole frame, each with one hero and its notes first (left out of its own parts, read for its subject).
const cdpEmails = CDP.filter(d => d.format === 'email-body');
expect(cdpEmails.length > 0 && cdpEmails.every(d => d.sections?.length), 'every CDP email design has sections');
for (const d of cdpEmails) {
  const s = d.sections ?? [];
  expect(s[0]?.top === 0, `cdp ${d.id}: starts at 0`);
  s.forEach((x, i) => i && expect(x.top === s[i - 1].top + s[i - 1].height, `cdp ${d.id}: section ${i} follows the one above`));
  const end = s.at(-1)!.top + s.at(-1)!.height;
  expect(Math.abs(end - d.size[1]) < 1, `cdp ${d.id}: sections end at ${end}, the frame at ${d.size[1]}`);
  expect(s.filter(x => x.kind === 'hero').length === 1, `cdp ${d.id}: one hero`);
  expect(s[0]?.kind !== 'notes' || (!cdpOwnParts(d.id).some(p => p.section === 0) && !!cdpNotes(d.id).subject), `cdp ${d.id}: notes left out, subject read`);
}

// 2. CDP's section sources (intro, secondaries): one section each, the whole frame, addable from any email.
const sources = CDP.filter(d => d.format === 'email-section');
for (const d of sources) expect(d.sections?.length === 1 && d.sections[0].top === 0 && Math.abs(d.sections[0].height - d.size[1]) < 1
  && ['copy', 'secondary'].includes(d.sections[0].kind), `cdp source ${d.id}: one whole-frame intro or secondary`);
expect(sources.length >= 8, `cdp: ${sources.length} section sources`);

// 3. Every section is named for what it is (understand.ts, read off its structure): a role, never the board's own words
// (another campaign's product: "Tapered Directional Twin", "Durable Down Hoodie").
let named = 0;
for (const d of [...cdpEmails, ...sources]) (d.sections ?? []).forEach((x, section) => {
  if (x.kind === 'notes') return;
  const design = d.format === 'email-section' ? `section:${d.id}` : d.id, what = describeSection({ design, section, key: '' });
  named++;
  expect(what.role !== 'section', `cdp ${design}:${section}: no role read off its structure ("${what.name}")`);
  const board = (x.label ?? '').trim();
  expect(!board || board.length < 4 || !what.name.toLowerCase().includes(board.toLowerCase()), `cdp ${design}:${section}: named with the board's words "${board}"`);
});

if (faults.length) { console.error(`check:sections -- ${faults.length} failed:\n  ${faults.join('\n  ')}`); process.exit(1); }
console.log(`check:sections -- CDP ${cdpEmails.length} emails + ${sources.length} section sources, ${cdpEmails.reduce((n, d) => n + (d.sections?.length ?? 0), 0)} sections, ${named} named by role`);
