/** The template-understanding audit, part 1 (no browser): writes a session whose one email holds every section of every
 *  CDP email design and section source (the secondary email's blocks aside), each on its own, every picture slot given a
 *  campaign file of the kind it takes and every text slot words -- and what each promises (its slots, by what the app
 *  reads off the template), for part 2 (scripts/audit-sections-probe.mjs) to compare with what the renderer draws.
 *  And, for a composed email, that every design keeps one nav first and one footer last.
 *    node scripts/vite-run.mjs scripts/audit-sections.mts <base session.json> <media-library.json> <out session.json> <promises.json>  */
import { readFileSync, writeFileSync } from 'node:fs';
import type { Sheet, EmailPart } from '../src/sheet/types';
import { cdpSectionDesigns, cdpSections, cdpSectionOf } from '../src/render/templates/cdp-campaigns/sections';
import { describeSection, slotJobsOf } from '../src/render/templates/cdp-campaigns/understand';
import { pictureSlots } from '../src/sheet/cdpFill';
import { applyComposition } from '../src/sheet/compose';

const [basePath, libPath, out, promisesOut] = process.argv.slice(2);
const base = JSON.parse(readFileSync(basePath, 'utf8')) as Sheet;
const raw = JSON.parse(readFileSync(libPath, 'utf8'));
const library = (Array.isArray(raw) ? raw : raw.items ?? raw.media ?? Object.values(raw)) as { id: string; kind: string; tags: string[] }[];
const files = library.filter(m => (base.media ?? []).includes(m.id) && !m.tags.includes('preview'));
const kindOf = (m: { id: string; kind: string }) => base.reads?.[m.id]?.kind ?? (m.kind === 'photo' ? 'lifestyle' : m.kind);
const life = files.filter(m => kindOf(m) === 'lifestyle'), shots = files.filter(m => kindOf(m) === 'product');
const email = base.assets.find(a => a.format === 'email-body')!;
const parts: EmailPart[] = [], assign: Record<string, string> = {}, gif: Record<string, string[]> = {}, text: Record<string, string> = {};
const promises: { key: string; section: string; name: string; pictures: string[]; texts: string[]; chars: Record<string, string> }[] = [];
let i = 0;
for (const design of cdpSectionDesigns()) for (const [n, s] of cdpSections(design).entries()) {
  if (['notes', 'secondary'].includes(s.kind)) continue;
  const key = `a${i++}`, p: EmailPart = { design, section: n, key }, id = `${email.id}~${key}`;
  parts.push(p);
  const jobs = slotJobsOf(p, pictureSlots(p));
  jobs.forEach((j, k) => {
    const pool = j.job === 'product' ? shots : life, m = pool[k % Math.max(1, pool.length)];
    if (j.job === 'gif') gif[`${id}/${j.slot}`] = (j.shows === 'lifestyle' ? life : shots).slice(0, 3).map(x => x.id);
    else if (m) assign[`${id}/${j.slot}`] = m.id;
  });
  const texts = (s.texts ?? []).filter(t => t.chars.trim()).map(t => t.field);
  for (const f of texts) text[`${id}/${f}`] = `T${i}`;
  promises.push({ key, section: `${design}:${n}`, name: describeSection(p).name, pictures: jobs.map(j => j.slot), texts,
    chars: Object.fromEntries((s.texts ?? []).map(t => [t.field, t.chars.replace(/\s+/g, ' ').trim()])) });
}
const sheet: Sheet = { ...base, id: out.replace(/^.*\//, '').replace(/\.json$/, ''), name: 'Template audit -- every section',
  assets: base.assets.map(a => a.id === email.id ? { ...a, parts } : a), layout: undefined,
  edits: { ...base.edits, text: { ...base.edits.text, ...text }, pic: {} }, assign: { ...base.assign, ...assign }, gifAssign: { ...base.gifAssign, ...gif }, aiFit: undefined };
writeFileSync(out, JSON.stringify(sheet));
writeFileSync(promisesOut, JSON.stringify(promises));
console.log(`${parts.length} sections written, ${Object.keys(assign).length + Object.keys(gif).length} pictures, ${Object.keys(text).length} texts`);

// Every design of a composed email: one nav first, one footer last.
const composed = JSON.parse(readFileSync(basePath.replace(/[^/]+$/, 'l2-vallon.json'), 'utf8')) as Sheet;
const navFails: string[] = [];
for (const d of ['design-1', 'design-2', 'design-3', 'design-4', 'design-5', 'design-6', 'design-7']) {
  const e = applyComposition(composed, library as never, { design: d }).assets.find(a => a.format === 'email-body')!;
  const kinds = (e.parts ?? []).map(p => cdpSectionOf(p)?.kind);
  if (kinds.filter(k => k === 'nav').length !== 1 || kinds[0] !== 'nav') navFails.push(`${d}: navs ${kinds.filter(k => k === 'nav').length}, first ${kinds[0]}`);
  if (kinds.filter(k => k === 'footer').length !== 1 || kinds[kinds.length - 1] !== 'footer') navFails.push(`${d}: footers ${kinds.filter(k => k === 'footer').length}, last ${kinds[kinds.length - 1]}`);
}
console.log(navFails.length ? `composed email: ${navFails.join('; ')}` : 'composed email: every design one nav first, one footer last');
