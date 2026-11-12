// A campaign rebuilt from an existing one's brief, as Create would make it now: its brief text, its files and their
// reads, the brief's copy reading (cached: no new Claude call when the brief was read before). Saved as a new campaign.
//
//   node scripts/vite-run.mjs scripts/refill.mts <session id> <new id>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSheet } from '../src/sheet/build';
import { cdpFill } from '../src/sheet/cdpFill';
import { checkContent } from '../src/model/briefContent';

const [from, id] = process.argv.slice(2), ROOT = process.cwd();
const old = JSON.parse(readFileSync(join(ROOT, 'data/sessions', `${from}.json`), 'utf8'));
const text: string = old.brief.text;
const r = await fetch('http://localhost:5188/ai/content', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:5188' }, body: JSON.stringify({ brief: text }) });
const got = await r.json() as { content: Record<string, never>; calls?: number };
const raw = got.content as unknown as import('../src/model/briefContent').Content;
const { content } = checkContent({ ...raw, products: (raw.products ?? []).filter(p => p?.name), motion: !!raw.motion }, text);
const lib = JSON.parse(readFileSync(join(ROOT, 'data/media-library.json'), 'utf8'));
const items = (Array.isArray(lib) ? lib : lib.items ?? Object.values(lib));
const base = buildSheet(text, 'cdp_campaigns', old.name, old.brief.html ?? '', undefined);
const { sheet, notes } = cdpFill({ ...base, id, name: `${old.name} · refill`, media: old.media }, content, old.reads ?? {}, items);
writeFileSync(join(ROOT, 'data/sessions', `${id}.json`), JSON.stringify(sheet));
console.log(`${id}: content ${got.calls ? 'read by Claude' : 'from the cache'}; ${sheet.assets.length} assets; email design ${sheet.assets.find(a => a.format === 'email-body')?.variant}`);
for (const n of notes) console.log('  note:', n);
for (const [slot, m] of Object.entries(sheet.assign ?? {})) if (slot.startsWith('email-body')) { const it = items.find((x: { id: string }) => x.id === m); console.log('  ', slot.split('/').slice(-2).join('/'), '->', it?.name?.slice(0, 50), `(${sheet.reads?.[m]?.kind})`); }
