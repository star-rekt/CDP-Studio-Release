// A lab design's slot map (src/sheet/slotMap.ts) as a table: what each editable slot is, read from the board.
//
//   node scripts/vite-run.mjs scripts/slot-map.mts <lab project, e.g. goggles-email-skus-tbc--2015-14558>
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { slotMap } from '../src/sheet/slotMap';

const project = process.argv[2];
const ROOT = process.cwd(), dir = join(ROOT, 'src/render/templates/cdp-campaigns/frames', project);
const file = readdirSync(dir).find(f => f.endsWith('.tsx'))!;
const mod = await import(join(dir, file)) as Record<string, unknown>;
const figma = Object.entries(mod).find(([k]) => k.endsWith('_FIGMA'))![1] as Record<string, string>;
const node = project.split('--').pop()!.replace('-', ':');
const DATA = join(ROOT, 'src/render/figma-model/data');
const cap = readdirSync(DATA).map(f => JSON.parse(readFileSync(join(DATA, f), 'utf8'))).find(d => d.nodeId === node);
if (!cap) throw new Error(`no capture for ${node}`);

const slots = slotMap(cap, figma);
const cut = (s = '', n = 46) => s.length > n ? s.slice(0, n - 1) + '…' : s;
let last = '';
for (const s of slots) {
  const where = s.section + (s.product !== undefined ? ` ${s.product + 1}` : '');
  if (where !== last) { console.log(`\n## ${where}`); console.log('| slot | role | board words / shape | room | marks |\n|---|---|---|---|---|'); last = where; }
  const room = s.kind === 'text' ? `${s.chars} ch, ${s.lines} line${s.lines === 1 ? '' : 's'}, ${s.w}px` : `${s.w}x${s.h}${s.frames ? `, ${s.frames} frames` : ''}`;
  console.log(`| ${cut(s.id, 40)} | ${s.role} | ${s.kind === 'text' ? cut(s.words) : s.shape} | ${room} | ${s.marks.join(', ')} |`);
}
console.log(`\n${slots.length} of ${Object.keys(figma).length} slots mapped`);
