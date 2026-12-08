/** A composed campaign laid out again from the composition it holds (no Claude call): the email in its styles, every
 *  other asset in its design, one photo plan for the campaign.
 *    node scripts/vite-run.mjs scripts/relayout.mts <session.json> <media-library.json> */
import { readFileSync, writeFileSync } from 'node:fs';
import { applyCampaign } from '../src/sheet/compose';
const [sp, lp] = process.argv.slice(2);
const s = JSON.parse(readFileSync(sp, 'utf8')), raw = JSON.parse(readFileSync(lp, 'utf8')), lib = Array.isArray(raw) ? raw : raw.items ?? raw.media ?? Object.values(raw);
writeFileSync(sp, JSON.stringify(applyCampaign(s, lib)));
console.log('laid out again:', s.name);
