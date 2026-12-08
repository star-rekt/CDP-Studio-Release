/** Layer 1 for one campaign (server/campaign.ts): its brief and files, from a saved session, documented by Claude.
 *    SAC_STUDIO_DATA_DIR=<data copy> node scripts/understand-campaign.ts <session.json> <media-library.json>
 *  Prints where the document is (<data>/campaigns/<key>.json and .md). One Claude call, none when it's been made. */
import { readFileSync } from 'node:fs';
import { understandCampaign } from '../server/campaign.ts';
import { DATA } from '../server/paths.ts';

const [sessionPath, libraryPath] = process.argv.slice(2);
const sheet = JSON.parse(readFileSync(sessionPath, 'utf8'));
const raw = JSON.parse(readFileSync(libraryPath, 'utf8'));
const library: { id: string; file: string; name: string; tags?: string[] }[] = Array.isArray(raw) ? raw : raw.items ?? raw.media ?? Object.values(raw);
const files = library.filter(m => (sheet.media ?? []).includes(m.id) && !(m.tags ?? []).includes('preview')).map(m => ({ id: m.id, file: m.file, name: m.name }));
const t0 = Date.now();
const r = await understandCampaign({ brief: sheet.brief.text, files });
console.log(r.error ? `failed: ${r.error}` : `${DATA}/campaigns/${r.key}.json (+ .md)`, `-- ${files.length} files, ${r.calls} call(s), ${Math.round((Date.now() - t0) / 1000)} s`);
