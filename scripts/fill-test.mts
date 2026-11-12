// The CDP fill on a saved brief reading (no Claude call): a campaign as Create would make it, saved for a look.
//
//   node scripts/vite-run.mjs scripts/fill-test.mts <content run json> <library tag> <session id>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSheet } from '../src/sheet/build';
import { cdpFill } from '../src/sheet/cdpFill';
import type { FileRead } from '../src/sheet/types';

const [run, tag, id] = process.argv.slice(2);
const ROOT = process.cwd();
const content = JSON.parse(readFileSync(join(ROOT, run), 'utf8')).content;
const lib = JSON.parse(readFileSync(join(ROOT, 'data/media-library.json'), 'utf8'));
const items = (Array.isArray(lib) ? lib : lib.items ?? Object.values(lib)) as { id: string; file: string; name: string; tags: string[] }[];
const mine = items.filter(m => m.tags.some(t => t.toLowerCase() === tag));
const post = async <T,>(path: string, body: unknown) => (await fetch(`http://localhost:5188${path}`, { method: 'POST',
  headers: { 'content-type': 'application/json', origin: 'http://localhost:5188' }, body: JSON.stringify(body) })).json() as Promise<T>;
const u = await post<{ reads: FileRead[] }>('/ai/understand', { files: mine.map(m => ({ id: m.id, file: m.file, name: m.name })), products: [] });
const reads: Record<string, FileRead> = Object.fromEntries(u.reads.map(r => [r.id, r]));
// No logo among the files: the brand's from the Figma logo library, as Create does (src/model/brandLogos.ts).
if (!Object.values(reads).some(r => r.kind === 'logo')) {
  const H = { origin: 'http://localhost:5188' };
  const list = await (await fetch('http://localhost:5188/api/figma-logos', { headers: H })).json() as { items: { id: string; brand: string; variant: string; light: boolean }[] };
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const found = list.items.filter(i => norm(i.brand) === norm(content.brand));
  const plain = (i: { variant: string }) => /^(property 1=)?(white|black)$/i.test(i.variant.trim()) ? 0 : 1;
  for (const i of [found.filter(x => x.light).sort((a, b) => plain(a) - plain(b))[0], found.filter(x => !x.light).sort((a, b) => plain(a) - plain(b))[0]]) {
    if (!i) continue;
    const svg = await (await fetch(`http://localhost:5188/api/figma-logos/full/${encodeURIComponent(i.id)}`, { headers: H })).text();
    const r = await fetch('http://localhost:5188/api/media', { method: 'POST', headers: { ...H, 'content-type': 'application/json' },
      body: JSON.stringify({ name: `${i.brand} logo · ${i.variant}`, kind: 'brand', file: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
        tags: [tag, 'logo', 'from:figma-logos', ...(i.light ? ['reversed'] : [])] }) });
    const m = (await r.json()).item; mine.push(m); reads[m.id] = { id: m.id, kind: 'logo' };
  }
  if (!found.length) {
    const { wordmarkSvg } = await import('../src/model/brandLogos');
    for (const white of [true, false]) {
      const r = await fetch('http://localhost:5188/api/media', { method: 'POST', headers: { ...H, 'content-type': 'application/json' },
        body: JSON.stringify({ name: `${content.brand} wordmark${white ? ' · white' : ''}`, kind: 'brand',
          file: `data:image/svg+xml;base64,${Buffer.from(wordmarkSvg(content.brand, white)).toString('base64')}`, tags: [tag, 'logo', 'wordmark', ...(white ? ['reversed'] : [])] }) });
      const m = (await r.json()).item; mine.push(m); reads[m.id] = { id: m.id, kind: 'logo' };
    }
  }
  console.log(`logo: ${found.length ? `${found.length} variant(s) of ${content.brand} in Figma; added ${Object.values(reads).filter(r => r.kind === 'logo').length}` : `none for ${content.brand} in Figma`}`);
}
const base = buildSheet('', 'cdp_campaigns', `${content.brand} · fill test`, '', undefined,
  { formats: ['email-body', 'lp-desktop', 'lp-mobile', 'plp-card-desktop', 'plp-card-mobile', 'paid-social-1x1', 'paid-social-4x5', 'paid-social-9x16', 'hp-card'], quantities: {} });
const { sheet, notes } = cdpFill({ ...base, id, media: mine.map(m => m.id) }, content, reads, mine as never);
writeFileSync(join(ROOT, 'data/sessions', `${id}.json`), JSON.stringify(sheet));
const kinds: Record<string, number> = {}; for (const r of Object.values(reads)) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
console.log(`${id}: ${sheet.assets.length} assets; files: ${JSON.stringify(kinds)}; email design ${sheet.assets.find(a => a.format === 'email-body')?.variant}; ${Object.keys(sheet.assign ?? {}).length} pictures chosen`);
for (const n of notes) console.log('  note:', n);
