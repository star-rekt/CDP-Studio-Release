/** The user's picture rules, held to what the app actually assigns -- every email design and every other asset's every
 *  design of a composed campaign (src/sheet/compose.ts), the files read off the campaign's document (layer 1):
 *   E1  a background is a still lifestyle photo -- never a product shot, never empty
 *   E2  a GIF slot always fills (two frames or more)
 *   E3  a header's GIF is one family's main shots: product shots, whole, one kind, each product once
 *   E4  a product row's or spec's pictures and GIF are its own product's (one SKU), its main shot first
 *   E5  no two GIFs in the email show the same frames
 *   E6  no lifestyle photo twice in the email while an unused one is left
 *   E7  a product's own lifestyle photo only in that product's sections (or the campaign's own: header, banners)
 *   E8  a product slot a product shot, a photo slot a lifestyle photo
 *   E9  a spec's callouts its product's features, or placeholders
 *   A1  an asset's photo slots lifestyle photos (a PLP card's always), its product slots product shots, none empty
 *   A2  no photo crosses asset types (the email's never on a story, the LP's never on a card)
 *   A3  each creative its own photo (three stories, three brand-page cards: three photos); the sizes of one creative
 *       the same (the paid sizes; the LP's and the PLP card's desktop and mobile)
 *   A4  a photo's shape suits its slot: a wide slot (2:1 or wider) a landscape photo, a tall one a portrait
 *   X   nothing the document keeps out (off the campaign, not cleared) anywhere
 *
 *    node scripts/vite-run.mjs scripts/check-pictures.mts [session.json media-library.json]
 *  With no arguments: every composed campaign in data/compose-fixtures (the company's own -- never committed; none:
 *  skipped). Exits 1 naming every break. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Sheet, EmailPart } from '../src/sheet/types';
import type { UserMedia } from '../src/model/userMedia';
import { applyComposition, applyAssetContent, applyCampaign, familyOf, docFiles, barred } from '../src/sheet/compose';
import { containersOf, designsOf } from '../src/sheet/contracts';
import { cdpSectionOf, cdpOwnParts } from '../src/render/templates/cdp-campaigns/sections';
import { describeSection } from '../src/render/templates/cdp-campaigns/understand';
import { CODED } from '../src/render/templates/cdp-campaigns/codedTemplates';
import { HP_SIZES, PAID_SIZES, paidRoot } from '../src/render/templates/cdp-campaigns/cplpIds';

const DESIGN_IDS = ['design-1', 'design-2', 'design-3', 'design-4', 'design-5', 'design-6', 'design-7'];
const fails: string[] = [], short: string[] = [];
let checked = 0;

function check(name: string, given: Sheet, library: UserMedia[]) {
  if (!given.layout?.campaign || !given.layout?.composition) { fails.push(`${name}: not a composed campaign`); return; }
  // (Laid out by the code as it is now -- what Create does with this campaign -- never what the file had stored.)
  const sheet = applyCampaign(given, library), doc = sheet.layout!.campaign, comp = sheet.layout!.composition!;
  const files = docFiles(sheet, library);
  const num = (id: string) => files.findIndex(m => m.id === id);
  const file = (n: number) => doc.files?.find(f => f.n === n);
  const life = (n: number) => /lifestyle/i.test(file(n)?.kind ?? ''), shot = (n: number) => /product/i.test(file(n)?.kind ?? '');
  const out = (n: number) => !!file(n)?.offCampaign || barred(file(n));
  const usable = (doc.files ?? []).filter(f => /lifestyle/i.test(f.kind) && !out(f.n)).map(f => f.n);
  const familyOfProduct = (i: number) => String(doc.products?.[i]?.family ?? doc.products?.[i]?.kind ?? '').toLowerCase();
  const say = (where: string, why: string) => fails.push(`${name} ${where}: ${why}`);

  // C1 Create: the rules' sections (an email filled before its story is laid out) are replaced by the story's blocks --
  // nothing of them left before or after.
  // C2 A section the designer added keeps its words and its place through a restyle of a block.
  const email0 = sheet.assets.find(a => a.format === 'email-body');
  if (email0) {
    const design = email0.variant ?? 'design-1', blocks = new Set(comp.blocks.map(b => b.id));
    const ruled: Sheet = { ...given, assets: given.assets.map(a => a.id === email0.id ? { ...a, parts: cdpOwnParts(design) } : a) };
    const laid = applyCampaign(ruled, library).assets.find(a => a.id === email0.id)!;
    const extra = (laid.parts ?? []).filter(p => !blocks.has(p.key) && !['nav', 'footer', 'notes'].includes(cdpSectionOf(p)?.kind ?? ''));
    if (extra.length) say('C1', `laid out over the rules' sections, ${extra.length} of them stay: ${extra.map(p => `${p.design}:${p.section}${p.key ? '~' + p.key : ''}`).join(' ')}`);
    const row = DESIGN_IDS.flatMap(d => cdpOwnParts(d)).find(p => cdpSectionOf(p)?.kind === 'products' || /product/.test(describeSection(p).role));
    const parts = sheet.assets.find(a => a.id === email0.id)!.parts ?? [];
    if (row) {
      const added: EmailPart = { ...row, key: 'added-by-hand' }, at = Math.min(2, parts.length);
      const field = `${email0.id}~added-by-hand/check`;
      const withAdded: Sheet = { ...sheet, edits: { ...sheet.edits, text: { ...sheet.edits.text, [field]: 'Typed by hand' } },
        assets: sheet.assets.map(a => a.id === email0.id ? { ...a, parts: [...parts.slice(0, at), added, ...parts.slice(at)] } : a) };
      const b0 = comp.blocks[0], styles = { ...comp.styles };
      const other = DESIGN_IDS.flatMap(d => cdpOwnParts(d)).map(p => `${p.design}:${p.section}`).find(id => id !== styles[b0.id] && applyComposition(withAdded, library, { styles: { ...styles, [b0.id]: id } }).layout?.composition?.styles?.[b0.id] === id);
      const after = applyComposition(withAdded, library, { styles: { ...styles, ...(other ? { [b0.id]: other } : {}) } });
      const e = after.assets.find(a => a.id === email0.id)!;
      if (!(e.parts ?? []).some(p => p.key === 'added-by-hand')) say('C2', 'a section added by hand is gone after a restyle');
      else if (after.edits.text[field] !== 'Typed by hand') say('C2', 'a section added by hand lost its words in a restyle');
    }
  }

  // The email, in every design.
  const email = sheet.assets.find(a => a.format === 'email-body');
  for (const design of email ? DESIGN_IDS : []) {
    const s = applyComposition(sheet, library, { design }), e = s.assets.find(a => a.id === email!.id)!;
    const gifs = new Map<string, string>(), lifeSeen = new Map<number, string>();
    for (const p of (e.parts ?? []) as EmailPart[]) {
      if (p.off || !cdpSectionOf(p) || !p.key) continue;
      const id = `${e.id}~${p.key}`, b = comp.blocks.find(x => x.id === p.key), role = describeSection(p).role, prod = b?.product;
      const where = `${design} ${p.key}(${role})`;
      let first = true;
      for (const c of containersOf(p)) {
        checked++;
        const v = s.assign?.[`${id}/${c.slot}`], g = s.gifAssign?.[`${id}/${c.slot}`], n = v ? num(v) : -1;
        const hidden = s.edits?.pic?.[`${id}/${c.slot}`]?.hidden;
        if (out(n)) say(where, `X #${n} is kept out of the campaign`);
        if (c.kind === 'background-photo') { if (n < 0) say(where, `E1 background ${c.slot} empty`); else if (!life(n)) say(where, `E1 background ${c.slot} is #${n}, a ${file(n)?.kind}`); }
        if (c.kind.startsWith('gif-')) {
          const f = (g ?? []).map(num);
          if (f.length < 2) { say(where, `E2 GIF ${c.slot} not filled (${f.length} frame)`); continue; }
          const sig = [...f].sort().join('|'); if (gifs.has(sig)) say(where, `E5 GIF ${c.slot} repeats ${gifs.get(sig)}`); gifs.set(sig, `${p.key} ${c.slot}`);
          if (c.kind === 'gif-family') {
            if (f.some(x => !shot(x))) say(where, `E3 header GIF has a non-product frame`);
            if (new Set(f.map(x => familyOfProduct(file(x)?.product ?? -1))).size > 1) say(where, `E3 header GIF mixes kinds`);
            if (f.some(x => /detail/i.test(file(x)?.view ?? ''))) say(where, `E3 header GIF has a close-up`);
            if (new Set(f.map(x => file(x)?.product)).size < f.length) say(where, `E3 header GIF repeats a product`);
          }
          if (c.kind === 'gif-product' && prod !== undefined && f.some(x => file(x)?.product !== prod)) say(where, `E4 GIF ${c.slot} has another product's frame`);
          // (A row that leads with its product's GIF shows the main shot there first: its stills then take its other shots.)
          if (c.kind === 'gif-product' && first && prod !== undefined && f[0] === doc.products?.[prod]?.main) first = false;
          if (c.kind === 'gif-photos' && f.some(x => !life(x))) say(where, `E8 photo GIF ${c.slot} has a product shot`);
          continue;
        }
        if (c.kind === 'product-shot' || c.kind === 'product-cutout') {
          if (n < 0) { if (!hidden || (prod !== undefined && (doc.products?.[prod]?.files ?? []).some(shot))) say(where, `E8 product slot ${c.slot} empty`); continue; }
          if (!shot(n)) say(where, `E8 product slot ${c.slot} is #${n}, a ${file(n)?.kind}`);
          if ((role === 'product-row' || role === 'product-spec') && prod !== undefined) {
            if (file(n)?.product !== prod) say(where, `E4 #${n} is product ${file(n)?.product}'s, the row's is ${prod}`);
            const main = doc.products?.[prod]?.main;
            if (first && main !== undefined && n !== main && file(n)?.view !== 'whole') say(where, `E4 first picture #${n} isn't the main shot (#${main})`);
          }
          first = false;
        }
        if (c.kind === 'photo' && n >= 0 && !life(n)) say(where, `E8 photo slot ${c.slot} is #${n}, a ${file(n)?.kind}`);
        if ((c.kind === 'photo' || c.kind === 'background-photo') && n >= 0 && life(n)) {
          const owner = file(n)?.product;
          if (owner !== undefined && owner !== null && (role === 'product-row' || role === 'product-spec') && prod !== undefined && owner !== prod) say(where, `E7 #${n} is product ${owner}'s photo in product ${prod}'s section`);
          if (lifeSeen.has(n) && usable.some(u => ![...lifeSeen.keys()].includes(u) && u !== n)) say(where, `E6 #${n} again (first in ${lifeSeen.get(n)}) while unused photos are left`);
          lifeSeen.set(n, where);
        }
        if (c.kind === 'callout') { const t = s.edits?.text?.[`${id}/${c.slot}`] ?? '';
          const feats = prod !== undefined ? doc.products?.[prod]?.features ?? [] : [];
          if (!/^\[Feature \d+\]$/.test(t) && !feats.some(f => t.trim() && f.toLowerCase().includes(t.trim().toLowerCase().slice(0, 12)))) say(where, `E9 callout "${t.slice(0, 30)}" is neither a feature nor a placeholder`); }
      }
    }
  }

  const typesOn = new Map<number, Set<string>>();
  { const rootOf = (x: Sheet['assets'][number]) => CODED[x.format]?.root(x.id, x.format) ?? x.id;
    for (const [k, v] of Object.entries(sheet.assign ?? {})) { const x = sheet.assets.find(y => k.startsWith(`${rootOf(y)}/`) || k.startsWith(`${rootOf(y)}~`)), n = num(v);
      if (x && n >= 0) typesOn.set(n, new Set([...(typesOn.get(n) ?? []), familyOf(x.format)])); } }
  // Every other asset, in every design: its photos by kind, its type's own, each creative its own, shapes that suit.
  const others = sheet.assets.filter(a => a.format !== 'email-body' && designsOf(a.format).length);
  for (const a of others) for (const d of designsOf(a.format)) {
    const s = applyAssetContent(sheet, library, a.id, d.id), root = CODED[a.format]?.root(a.id, a.format) ?? a.id, where = `${a.id} ${d.id}`;
    const [W, H] = a.size;
    for (const c of d.parts.flatMap(p => containersOf(p))) {
      if (!/photo|shot|cutout/.test(c.kind)) continue;
      checked++;
      const v = s.assign?.[`${root}/${c.slot}`], n = v ? num(v) : -1;
      if (n < 0) { say(where, `A1 ${c.kind} ${c.slot} empty`); continue; }
      if (out(n)) say(where, `X #${n} is kept out of the campaign`);
      const plp = /^plp-card/.test(a.format);
      if ((c.kind === 'photo' || c.kind === 'background-photo' || plp) && !life(n)) say(where, `A1 ${c.slot} is #${n}, a ${file(n)?.kind}${plp ? ' (a PLP card is always lifestyle)' : ''}`);
      if (!plp && (c.kind === 'product-shot' || c.kind === 'product-cutout') && !shot(n)) say(where, `A1 product slot ${c.slot} is #${n}, a ${file(n)?.kind}`);
      // A4: by the slot's shape where the template says it, else the asset's.
      const ratio = c.shape === 'landscape' ? 2 : c.shape === 'portrait' ? 0.5 : W / H;
      const o = file(n)?.orientation;
      if (c.kind === 'background-photo' || c.kind === 'photo') {
        // (The slot's own shape where the template reads it, else the asset's. A wrong shape is the brief's shortage when
        // no landscape photo is left to it -- every one on another type of asset.)
        const r = c.ratio ?? W / H;
        if (r >= 2 && o && o !== 'landscape') {
          const mine = familyOf(a.format), left = usable.filter(u => file(u)?.orientation === 'landscape' && ![...(typesOn.get(u) ?? [])].some(f => f !== mine));
          const what = `A4 #${n} is ${o} in a ${Math.round(r * 10) / 10}:1 slot`;
          if (left.length) say(where, `${what} while landscape #${left.join(', #')} is free to it`); else short.push(`${name} ${where}: ${what} -- every landscape photo is on another type of asset`);
        }
      }
    }
  }
  // A2/A3 on the campaign as laid out.
  const s = sheet, families = new Map<number, Set<string>>(), creatives = new Map<string, Set<number>>();
  const rootOf = (x: Sheet['assets'][number]) => CODED[x.format]?.root(x.id, x.format) ?? x.id;
  const creativeOf = (x: Sheet['assets'][number]) => PAID_SIZES.has(x.format) ? paidRoot(x.id) : (HP_SIZES.has(x.format) ? 'hp-card' : x.format.replace(/-(desktop|mobile)$/, '')) + '|' + x.id.split('/').slice(1).join('/');
  for (const [k, v] of Object.entries(s.assign ?? {})) {
    const x = s.assets.find(y => k.startsWith(`${rootOf(y)}/`) || k.startsWith(`${rootOf(y)}~`)), n = num(v);
    if (!x || n < 0 || !life(n)) continue;
    families.set(n, new Set([...(families.get(n) ?? []), familyOf(x.format)]));
    if (x.format !== 'email-body') creatives.set(creativeOf(x), new Set([...(creatives.get(creativeOf(x)) ?? []), n]));
  }
  for (const [n, f] of families) if (f.size > 1) say('campaign', `A2 #${n} is on ${[...f].join(' and ')}`);
  const byPhoto = new Map<number, string[]>();
  for (const [cr, ns] of creatives) for (const n of ns) byPhoto.set(n, [...(byPhoto.get(n) ?? []), cr]);
  // (A reuse is a break while the brief has a usable photo nothing shows; with none left, it's the brief's shortage --
  // said, not failed.)
  const unused = usable.filter(n => !families.has(n));
  // (Creatives of one type of asset -- the brand page's billboard and cards are one type.)
  const typeOfCreative = (cr: string) => familyOf(cr.split('|')[0]);
  for (const [n, crs] of byPhoto) if (crs.length > 1 && new Set(crs.map(typeOfCreative)).size === 1) {
    const what = `A3 #${n} on ${crs.length} ${typeOfCreative(crs[0])} creatives (${crs.map(c => c.replace('|', ' ')).join(', ')})`;
    if (unused.length) say('campaign', `${what} while #${unused.join(', #')} show nowhere`); else short.push(`${name}: ${what} -- the brief has ${usable.length} usable photos, every one placed`);
  }
  // (One creative showing one photo in two of its slots: said when the brief has nothing else left for it.)
  for (const x of s.assets.filter(y => y.format !== 'email-body')) {
    const ns = Object.entries(s.assign ?? {}).filter(([k, v]) => k.startsWith(`${rootOf(x)}/`) && life(num(v))).map(([, v]) => num(v));
    const twice = ns.filter((n, i) => ns.indexOf(n) !== i);
    if (twice.length) (unused.length ? (w: string) => say('campaign', w) : (w: string) => short.push(`${name}: ${w} -- the brief has no other photo left for it`))(`A3 ${x.id} shows #${twice.join(', #')} in two slots`);
  }
  for (const fmt of ['lp', 'plp-card']) {
    const desk = s.assets.find(x => x.format === `${fmt}-desktop`), mob = s.assets.find(x => x.format === `${fmt}-mobile`);
    if (!desk || !mob) continue;
    const main = (x: typeof desk) => Object.entries(s.assign ?? {}).filter(([k, v]) => k.startsWith(`${rootOf(x)}/`) && life(num(v))).map(([, v]) => num(v));
    if (!main(mob).every(n => main(desk).includes(n))) say('campaign', `A3 ${fmt} mobile shows ${main(mob).map(n => '#' + n).join(' ')}, desktop ${main(desk).map(n => '#' + n).join(' ')} -- one creative, one picture`);
  }
}

const args = process.argv.slice(2);
if (args.length >= 2) {
  const raw = JSON.parse(readFileSync(args[1], 'utf8'));
  check(args[0].replace(/^.*\//, ''), JSON.parse(readFileSync(args[0], 'utf8')), Array.isArray(raw) ? raw : raw.items ?? raw.media ?? Object.values(raw));
} else {
  const dir = join(process.cwd(), 'data', 'compose-fixtures');
  const list = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')) : [];
  if (!list.length) { console.log('check:pictures: no composed campaigns in data/compose-fixtures -- skipped'); process.exit(0); }
  for (const f of list) { const fx = JSON.parse(readFileSync(join(dir, f), 'utf8')); check(f, fx.sheet, fx.library); }
}
if (short.length) console.log(`check:pictures: short of photos (the brief's, not the app's):\n  ${short.join('\n  ')}`);
if (fails.length) { console.log(`check:pictures: ${fails.length} break(s) in ${checked} slots\n  ${fails.join('\n  ')}`); process.exitCode = 1; }
else console.log(`check:pictures: ${checked} picture slots across every design of every asset -- every rule holds`);
