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
import { productTitles, cleanProductName } from '../src/model/productName';
import { cdpOwnParts, cdpSectionOf, cdpDesign } from '../src/render/templates/cdp-campaigns/sections';
import { describeSection, textRolesOf, slotJobsOf, houseWords } from '../src/render/templates/cdp-campaigns/understand';
import { pictureSlots, productFiles } from '../src/sheet/cdpFill';
import type { UserMedia } from '../src/model/userMedia';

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

// A lab frame's slot map and layout, for an asset of its format and design.
import { DESIGNS } from '../src/render/templates/cdp-campaigns/designs';
const FRAMES = import.meta.glob('../src/render/templates/cdp-campaigns/frames/*/*.tsx', { eager: true }) as Record<string, Record<string, unknown>>;
const LAYOUTS = import.meta.glob('../src/render/templates/cdp-campaigns/frames/*/layout.json', { eager: true, import: 'default' }) as
  Record<string, { layers: Record<string, { type: string; visible: boolean; text: { chars: string } }> }>;
const frameOfAsset = (a: { format: string; variant: string }) => {
  const list = DESIGNS.filter(d => d.format === a.format), base = a.variant.replace(/~flip$/, '');
  const d = list.find(x => x.id === base) ?? (a.format === 'lp-desktop' ? list.find(x => x.id === 'design-2') : undefined) ?? list[0];
  const path = d && Object.keys(FRAMES).find(p => d.component in FRAMES[p]); if (!path) return undefined;
  return { figma: Object.entries(FRAMES[path]).find(([k]) => k.endsWith('_FIGMA'))![1] as Record<string, string>, L: LAYOUTS[path.replace(/[^/]+\.tsx$/, 'layout.json')].layers };
};
// The boards' own brands (cdpFill's list): another campaign's name.
const OTHER_BRANDS = /\b(poc|rossignol|patagonia|picture organic|cardiff|vallon|l\.?l\.? ?bean|the north face|arc'?teryx|smith|oakley|salomon|black diamond)\b/i;

const faults: string[] = [];
let lines = 0, placed = 0, listed = 0;
const decided = { sections: 0, texts: 0, off: 0, gifs: 0, specs: 0 };
for (const f of files) {
  const fx = JSON.parse(readFileSync(join(DIR, f), 'utf8')) as { name: string; templateId: string; brief: { text: string; html?: string }; content: Content;
    /** The campaign's files and what the file reader read in each (a fixture saved with them): pictures and GIFs checked too. */
    library?: UserMedia[]; reads?: Record<string, { kind: string; variant?: string }> };
  const say = (what: string) => faults.push(`${fx.name.slice(0, 48)}: ${what}`);
  // As Create makes it: the brief's assets (and those Claude read that its labels missed), then the fill.
  let sheet = buildSheet(fx.brief.text, fx.templateId, fx.name, fx.brief.html ?? '');
  const asked = deliverableFormats(fx.content), have = new Set(sheet.assets.map(a => a.format));
  const extra = Object.entries(asked).filter(([k]) => !have.has(k));
  if (extra.length) sheet = buildSheet(fx.brief.text, fx.templateId, fx.name, fx.brief.html ?? '', undefined,
    { formats: [...have, ...extra.map(([k]) => k)], quantities: Object.fromEntries(extra) });
  const lib = fx.library ?? [], fileReads = (fx.reads ?? {}) as never;
  const filled = cdpFill({ ...sheet, content: fx.content, media: lib.map(m => m.id) }, fx.content, fileReads, lib).sheet, filledBase = filled;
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
  // A product title in the app's one pattern (productTitles: "Radical Pro W Boot" -> "Radical Pro Boot - Women's") is the
  // brief's product name, its gender as a suffix.
  const unsex = (x: string) => norm(x.replace(/\s+-\s+(?:Men'?s|Women'?s)$/i, ''));
  const titled = new Set(productTitles((fx.content.products ?? []).map(x => ({ name: cleanProductName(x.name) })), fx.content.brand)
    .filter((t): t is string => !!t).map(unsex));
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
  // 6. Every email section decided by its role (understand.ts), checked on what the fill wrote -- and, for a brief saved
  // with its files, again after switching its email to each design (the Design menu refills it: its pictures and GIFs).
  const checkEmails = (filled: typeof filledBase, tag: string) => { for (const a of filled.assets.filter(x => x.format === 'email-body')) {
    const gifSeen = new Set<string>();
    const parts = a.parts ?? cdpOwnParts(a.variant);
    // The brief's header headline: the one it places in the hero (or header), else the reading's headline.
    const heads = (fx.content.copy ?? []).filter(l => (l.for === 'email' || l.for === 'any') && l.role === 'headline'
      && !/frame|slide|product|block|card|closer|clos|footer|grid|banner|section|row|secondary/i.test(l.part ?? ''));
    const emailHeads = heads.filter(l => l.for === 'email'), pool = emailHeads.length ? emailHeads : heads;
    const headline = pool.find(l => /hero|header|top|main|lead|opening/i.test(l.part ?? ''))?.text ?? pool.find(l => !l.part)?.text ?? fx.content.headline ?? pool[0]?.text;
    for (const p of parts) {
      const s = cdpSectionOf(p); if (!s || p.off || s.kind === 'notes') continue;
      // (k) The nav and footer: the house's, but never another brand's name ("Shop POC" in a Rossignol email).
      if (['nav', 'footer'].includes(s.kind)) {
        const id0 = p.key ? `${a.id}~${p.key}` : a.id;
        for (const t of s.texts ?? []) { const v = (filled.edits.text[`${id0}/${t.field}`] ?? t.chars).trim();
          if (OTHER_BRANDS.test(v) && !new RegExp(`\\b${fx.content.brand}\\b`, 'i').test(v)) sayIn(tag, `the ${s.kind} says another brand's "${v.slice(0, 40)}"`); }
        continue;
      }
      const id = p.key ? `${a.id}~${p.key}` : a.id, what = describeSection(p), roles = textRolesOf(p);
      decided.sections++;
      const now = (field: string, board: string) => filled.edits.text[`${id}/${field}`] ?? board;
      // (a) No other campaign's words: each line the brief's, a house label, a placeholder, a button the rules name, or empty.
      for (const r of roles) {
        const v = now(r.field, r.chars).trim(); decided.texts++;
        const ok = !v || brief.includes(norm(v)) || titled.has(unsex(v)) || houseWords(v) || /^\[[^\]]+\]$/.test(v) || norm(v) === norm(fx.content.brand)
          || /^shop( all| the| men's| women's)?\b/i.test(v) && words(norm(v)).every(w => brief.includes(w) || /^(shop|all|the|now|men's|women's|mens|womens)$/.test(w))
          || (r.role === 'callout' && (fx.content.products ?? []).some(x => (x.features ?? []).some(f => norm(v).includes(norm(f.name)))));
        if (!ok) sayIn(tag, `${what.name.split(' · ')[0]} (${p.design}:${p.section}) keeps words not the brief's: "${v.slice(0, 50)}" (${r.role})`);
      }
      // (b) The header's headline is the brief's header headline, never the closer's.
      if (what.role === 'header' && headline) for (const r of roles.filter(x => x.role === 'headline'))
        if (norm(now(r.field, r.chars)) !== norm(headline).slice(0, norm(now(r.field, r.chars)).length) || !now(r.field, r.chars).trim())
          sayIn(tag, `the header's headline is "${now(r.field, r.chars)}", the brief's is "${headline}"`);
      // (h) A header always has its headline; (i) no button is an empty pill.
      if (what.role === 'header') for (const r of roles.filter(x => x.role === 'headline'))
        if (!now(r.field, r.chars).trim()) sayIn(tag, `the header (${p.design}) has no headline`);
      for (const r of roles.filter(x => x.role === 'button'))
        if (!now(r.field, r.chars).trim()) sayIn(tag, `${what.name.split(' · ')[0]} (${p.design}:${p.section}) has an empty button (${r.field})`);
      // (c) No two buttons of a section say the same thing.
      const labels = [...new Map(roles.filter(x => x.role === 'button').map(x => [x.chars, now(x.field, x.chars).trim()])).values()].filter(Boolean);
      if (new Set(labels.map(norm)).size < labels.length) sayIn(tag, `${what.name.split(' · ')[0]} (${p.design}:${p.section}) has two buttons saying "${labels.join('" / "')}"`);
      // (d) A spec's callouts are its product's features, or placeholders.
      if (what.role === 'product-spec') { decided.specs++;
        // (j) Never the product's own name among its features.
        for (const r of roles.filter(x => x.role === 'callout')) if ((fx.content.products ?? []).some(x => norm(x.name) === norm(now(r.field, r.chars))))
          sayIn(tag, `a spec callout is a product's name ("${now(r.field, r.chars)}"), not a feature`);
        for (const r of roles.filter(x => x.role === 'callout')) { const v = now(r.field, r.chars);
          if (!/^\[Feature \d+\]$/.test(v) && !(fx.content.products ?? []).some(x => (x.features ?? []).some(f => norm(v).startsWith(norm(f.name)))))
            sayIn(tag, `a spec callout says "${v.slice(0, 40)}", neither a feature of the brief's nor a placeholder`); } }
      // (g) A sale banner only with the brief's offer.
      if (what.role === 'sale-banner' && !fx.content.offer) sayIn(tag, `a sale banner is on, the brief has no offer`);
      // (e) Pictures, by what each slot is for (slotJobsOf) and what each file shows (the reader's kind, product, type,
      // view, colourway) -- the user's rules (2026-12-07):
      const files = lib, reads = (fx.reads ?? {}) as Record<string, { kind: string; product?: string; type?: string; view?: string; variant?: string }>;
      const kindOf = (fid?: string) => fid ? reads[fid]?.kind ?? files.find(m => m.id === fid)?.kind : undefined;
      const prod = p.product ? fx.content.products.find(x => (x.sku || x.name) === p.product) : undefined;
      const own = prod ? new Set(productFiles(prod, files, reads as never).map(m => m.id)) : undefined;
      const label = `${what.name.split(' · ')[0]} (${p.design}:${p.section})`;
      for (const j of slotJobsOf(p, pictureSlots(p))) {
        const key = `${id}/${j.slot}`, still = filled.assign?.[key], gif = filled.gifAssign?.[key];
        // (e1) A background: a still lifestyle photo, never a GIF, never a product shot.
        if (j.job === 'background') {
          if (gif) sayIn(tag, `${label}: its background is a GIF`);
          if (still && kindOf(still) === 'product') sayIn(tag, `${label}: its background is a product shot`);
        }
        // (e2) A product row's or spec's still: its product's own, one colourway where the product has enough of it.
        if (j.job === 'product' && still && own?.size && !own.has(still)) sayIn(tag, `${label}: a still shows another product's picture`);
        if (j.job !== 'gif') continue;
        const pool = Object.values(reads).filter(r => r.kind === 'product').length;
        if (gif) decided.gifs++;
        // (f1) Every GIF slot moves when the brief has the pictures for it.
        if (pool >= 2 && (gif?.length ?? 0) < 2) sayIn(tag, `${label}: its GIF slot (${j.slot}) has ${gif?.length ?? 0} frames`);
        if (!gif) continue;
        // (f2) A header's GIF: one family -- product shots of one type, none a close-up.
        if (j.shows === 'family') {
          const types = new Set(gif.map(f => reads[f]?.type?.replace(/s$/, '')).filter(Boolean));
          if (gif.some(f => kindOf(f) !== 'product')) sayIn(tag, `${label}: its GIF mixes lifestyle photos into the product family`);
          if (types.size > 1) sayIn(tag, `${label}: its GIF mixes product types (${[...types].join(', ')})`);
          if (gif.some(f => reads[f]?.view === 'detail')) sayIn(tag, `${label}: its GIF shows a close-up, not a product's main shot`);
        }
        // (f3) A product row's or spec's GIF: that product's own pictures only.
        if (j.shows === 'product' && own?.size && gif.some(f => !own.has(f))) sayIn(tag, `${label}: its GIF shows another product's pictures`);
        // (f4) No two GIFs of an email show the same frames.
        const sig = [...gif].sort().join('|');
        if (gifSeen.has(sig)) sayIn(tag, `${label}: its GIF repeats another section's frames`);
        gifSeen.add(sig);
      }
    }
    decided.off += parts.filter(p => p.off).length;
  } };
  const sayIn = (tag: string, what: string) => say(tag ? `${tag}: ${what}` : what);
  checkEmails(filled, '');
  if (lib.length) for (const a of filled.assets.filter(x => x.format === 'email-body'))
    for (const d of DESIGNS.filter(x => x.format === 'email-body'))
      checkEmails(cdpFill({ ...filled, content: fx.content }, fx.content, fileReads, lib, { asset: a.id, design: d.id }).sheet, `switched to ${d.id}`);

  // 7. The LP's and PLP cards' frames: no template placeholder for campaign copy left ("Subheader"), and no other brand's
  // name (the page's own store scaffolding -- its nav, filters, sample tiles -- stays as the house's).
  for (const a of filled.assets.filter(x => /^(lp|plp-card)-/.test(x.format))) {
    const d = frameOfAsset(a); if (!d) continue;
    for (const [k, n] of Object.entries(d.figma)) {
      const l = d.L[n]; if (l?.type !== 'TEXT' || !l.visible) continue;
      const v = (filled.edits.text[`${a.id}/${k}`] ?? l.text.chars).replace(/[\u2028\n]+/g, ' ').trim();
      if (/^(head(line|er)|sub-?head(er|line)?|body( copy)?)$/i.test(v)) say(`${a.format}: the placeholder "${v}" is left (${k})`);
      if (OTHER_BRANDS.test(v) && !new RegExp(`\\b${fx.content.brand}\\b`, 'i').test(v)) say(`${a.format}: another brand's words "${v.slice(0, 50)}" are left (${k})`);
    }
  }
  // 5. The brand page's category cards carry the brief's categories.
  const nav = readCdpBrief(fx.brief.text).nav;
  if (nav.length && filled.assets.some(a => a.format === 'cplp-card'))
    for (const c of nav.slice(0, filled.assets.filter(a => a.format === 'cplp-card').length))
      if (!Object.values(filled.edits.text).some(v => norm(v) === norm(c))) say(`the category card "${c}" isn't labelled`);
}

console.log(`check:fill: ${files.length} briefs, ${lines} labelled lines -- ${placed} placed, ${listed} listed in the Copy panel, ${lines - placed - listed} dropped`);
console.log(`check:fill: ${decided.sections} email sections decided by role -- ${decided.texts} lines checked, ${decided.specs} specs, ${decided.gifs} GIFs filled, ${decided.off} sections turned off`);
if (faults.length) { for (const x of faults) console.error('  ✗', x); process.exit(1); }
