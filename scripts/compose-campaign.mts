/** Stage 2 on one campaign's email: Claude composes it (server/compose.ts), the composition is checked
 *  (src/sheet/compose.ts), sent back once with its problems, then kept in the campaign's one session and put in its
 *  email in the styles Claude recommends.
 *    node scripts/vite-run.mjs scripts/compose-campaign.mts <campaign.json> <session.json> <media-library.json>
 *  One call (two with a correction; none when made before). Prints the blocks and what was checked. */
import { readFileSync, writeFileSync } from 'node:fs';
import type { Campaign } from '../server/campaign';
import { composeCampaign } from '../server/compose';
import type { Sheet } from '../src/sheet/types';
import type { UserMedia } from '../src/model/userMedia';
import { RULES } from '../src/sheet/contracts';
import { checkComposition, applyCampaign, composeRequest, type Composition } from '../src/sheet/compose';

const [campaignPath, sessionPath, libraryPath] = process.argv.slice(2);
const c = JSON.parse(readFileSync(campaignPath, 'utf8')) as Campaign;
const sheet = JSON.parse(readFileSync(sessionPath, 'utf8')) as Sheet;
const raw = JSON.parse(readFileSync(libraryPath, 'utf8'));
const library = (Array.isArray(raw) ? raw : raw.items ?? raw.media ?? Object.values(raw)) as UserMedia[];
const { styles, assets } = composeRequest(sheet);
const formatOf = Object.fromEntries(sheet.assets.map(a => [a.id, a.format]));
const t0 = Date.now();
let r = await composeCampaign(c, styles, RULES, undefined, assets), calls = r.calls;
if (!r.composition) { console.log('failed:', r.error); process.exit(1); }
const first = checkComposition(r.composition, c, formatOf);
let comp: Composition = r.composition, left = first;
if (first.length) { const f = await composeCampaign(c, styles, RULES, { previous: r.composition, problems: first }, assets); calls += f.calls;
  if (f.composition) { comp = f.composition; left = checkComposition(comp, c, formatOf); } }
const out = applyCampaign({ ...sheet, layout: { ...(sheet.layout ?? { campaign: c }), campaign: c, composition: comp, overrides: {} } }, library);
writeFileSync(sessionPath, JSON.stringify(out));
console.log(`prompt ${Math.round(r.chars / 1000)}k chars, ${calls} call(s), ${Math.round((Date.now() - t0) / 1000)} s; problems ${first.length} -> ${left.length}`);
console.log('why:', comp.why);
for (const b of comp.blocks) console.log(` ${b.id} ${b.kind}${b.product !== undefined ? ` p${b.product}` : ''}${b.products ? ` [${b.products}]` : ''} -> ${comp.styles[b.id]} -- ${b.why ?? ''}`);
for (const [id, a] of Object.entries(comp.assets ?? {})) console.log(` ${id} -> ${a.design} -- ${a.why ?? ''}`);
for (const p of left) console.log(' !', p);
