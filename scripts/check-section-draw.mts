/** Every CDP email section draws what it's read to hold: for each section of each email design and section source,
 *  every picture slot it's read to have (pictureSlots) and every line of its words (its texts) must be drawn by its band
 *  -- the slot's board frame is one the band draws (inBand: its own, or one lying mostly in it), and where the slot
 *  shows on the board (cdpVisibleBox: cut by the frames that clip it) is inside the band. What the Sections panel says
 *  a section is, what the fill and Claude's composition put in it, and what the renderer draws then can't disagree.
 *  The other asset types' designs too (drawn whole: their words and pictures where they show).
 *    node scripts/vite-run.mjs scripts/check-section-draw.mts      Exits 1 and names every break. */
import { DESIGNS } from '../src/render/templates/cdp-campaigns/designs';
import { cdpSectionDesigns, cdpSections, cdpDesign, cdpVisibleBox, ASSET } from '../src/render/templates/cdp-campaigns/sections';
import { pictureSlots } from '../src/sheet/cdpFill';
import { inBand } from '../src/render/figma/FigmaLayers';
import type { FigmaLayout } from '../src/render/figma/layout';
import { readFileSync } from 'node:fs';
import { SOCIAL_CONTAINERS } from '../src/render/templates/cdp-campaigns/socialLayouts';
import { CODED } from '../src/render/templates/cdp-campaigns/codedTemplates';

const FRAMES = import.meta.glob('../src/render/templates/cdp-campaigns/frames/*/*.tsx', { eager: true }) as Record<string, Record<string, unknown>>;
const LAYOUTS = import.meta.glob('../src/render/templates/cdp-campaigns/frames/*/layout.json', { eager: true, import: 'default' }) as Record<string, FigmaLayout>;
const fails: string[] = [];
let sections = 0, slots = 0;
// Every email design and section source, and every other asset type's designs (LP, PLP card, social, story: read as
// sections the same way, asset:<format>:<id>).
// (Paid social and stories are drawn by the five coded layouts, not their boards -- the boards are reference only, so
// they're no template to read: their containers are the coded layouts'.)
const CODED_RE = /^paid-social/;
const all = [...cdpSectionDesigns(), ...DESIGNS.filter(d => !['email-body', 'email-section'].includes(d.format) && !CODED_RE.test(d.format) && !CODED[d.format]).map(d => `${ASSET}${d.format}:${d.id}`)];
for (const design of all) {
  const d = cdpDesign(design); if (!d) continue;
  const path = Object.keys(FRAMES).find(x => d.component in FRAMES[x]);
  const layout = path && LAYOUTS[path.replace(/[^/]+\.tsx$/, 'layout.json')];
  const figma = path && Object.entries(FRAMES[path]).find(([k]) => k.endsWith('_FIGMA'))?.[1] as Record<string, string> | undefined;
  if (!layout || !figma) { fails.push(`${design}: no board`); continue; }
  const rootOf = (n: string) => { let x = n; while (layout.layers[x]?.parent && layout.layers[layout.layers[x].parent!]) x = layout.layers[x].parent!; return x; };
  cdpSections(design).forEach((s, section) => {
    if (s.kind === 'notes') return;
    sections++;
    const band = { top: s.top, height: s.height, blocks: s.blocks };
    const want = [...pictureSlots({ design, section, key: '' }).map(x => x.id), ...(s.texts ?? []).filter(t => t.chars.trim()).map(t => t.field)];
    for (const slot of want) {
      slots++;
      const node = figma[slot], box = cdpVisibleBox(d, slot);
      if (!node || !layout.layers[node]) { fails.push(`${design}:${section} ${slot}: not on the board`); continue; }
      // (An asset drawn whole -- an LP, a PLP card -- has no bands: only where each slot shows matters.)
      // (The secondary email's blocks are drawn whole too.)
      if (!design.startsWith(ASSET) && s.kind !== 'secondary' && !inBand(layout, band, rootOf(node))) { fails.push(`${design}:${section} ${slot}: its frame isn't drawn by the section`); continue; }
      if (!box) { fails.push(`${design}:${section} ${slot}: clipped away on the board`); continue; }
      const over = Math.min(box[1] + box[3], s.top + s.height) - Math.max(box[1], s.top);
      if (over < Math.min(box[3], 4)) fails.push(`${design}:${section} ${slot}: shows outside the section (${Math.round(box[1])}..${Math.round(box[1] + box[3])}, section ${s.top}..${s.top + s.height})`);
    }
  });
}
// Paid social and stories: each coded layout draws exactly the containers it's said to have (socialLayouts.ts) --
// read off its own case in Social.tsx: its helpers (background, logo, copy/words -- its headline and line in one column --,
// button) and its own Pictures.
const social = readFileSync(new URL('../src/render/templates/cdp-campaigns/Social.tsx', import.meta.url), 'utf8');
const sw = social.slice(social.indexOf('switch (layout)'));
const caseOf = (layout: string) => {
  const at = layout === 'layout-1' ? sw.indexOf('default:') : sw.indexOf(`case '${layout}':`);
  const rest = sw.slice(at + 1), next = Math.min(...['case \'', 'default:'].map(k => rest.indexOf(k)).filter(i => i >= 0), rest.length);
  return rest.slice(0, next);
};
const drawn = (body: string) => new Set([
  ...(/\bbackground\(/.test(body) ? ['background/photo'] : []), ...(/\blogo\(/.test(body) ? ['brand/0'] : []),
  ...(/\bbutton\(/.test(body) ? ['cta'] : []), ...(/\bproduct\(/.test(body) ? ['product/photo'] : []),
  ...(/\b(?:copy|words)\(/.test(body) ? ['headline', 'line'] : []),
  ...[...body.matchAll(/text\('([a-z-]+)'/g)].map(m => m[1]), ...[...body.matchAll(/id=\{`\$\{id\}\/([a-z0-9/-]+)`\}/g)].map(m => m[1])]);
let coded = 0;
// Every other coded template: each container it's said to have is drawn by its component.
for (const [format, t] of Object.entries(CODED)) {
  if (t.file === 'Social.tsx') continue;
  const code = readFileSync(new URL(`../src/render/templates/cdp-campaigns/${t.file}`, import.meta.url), 'utf8');
  for (const d of t.designs) for (const x of d.containers) {
    coded++;
    if (!code.includes(`/${x.slot}\``) && !code.includes(`text('${x.slot}'`)) fails.push(`${format} ${d.id} ${x.slot}: said, not drawn by ${t.file}`);
  }
}
for (const [layout, list] of Object.entries(SOCIAL_CONTAINERS)) {
  const has = drawn(caseOf(layout)), said = new Set(list.map(x => x.slot));
  coded += list.length;
  for (const x of said) if (!has.has(x)) fails.push(`social ${layout} ${x}: said, not drawn`);
  for (const x of has) if (!said.has(x)) fails.push(`social ${layout} ${x}: drawn, not said`);
}
// A picture seen across two of an email's sections would be drawn by both bands under two parts' ids -- two fills, split
// at the band edge, and still drawn by one when the other is hidden. None may, but a page-wide background (as tall as the
// board, under every section).
for (const d of DESIGNS.filter(x => x.format === 'email-body')) {
  const secs = cdpSections(d.id);
  for (const sl of (d.slots ?? []).filter(x => x.kind === 'picture')) {
    const b = cdpVisibleBox(d, sl.id); if (!b || b[0] >= d.size[0] - 1 || b[3] >= d.size[1] * 0.9) continue;
    const across = secs.filter(x => x.kind !== 'notes' && Math.min(b[1] + b[3], x.top + x.height) - Math.max(b[1], x.top) > 8);
    if (across.length > 1) { fails.push(`${d.id} ${sl.id}: seen across ${across.length} sections (${across.map(x => x.kind).join(', ')})`); }
  }
}
if (fails.length) { console.log(`check:section-draw: ${fails.length} break(s)\n  ${fails.join('\n  ')}`); process.exitCode = 1; }
else console.log(`check:section-draw: ${sections} sections, ${slots} slots -- every one drawn where it's read to be; ${coded} coded containers drawn by their code`);
