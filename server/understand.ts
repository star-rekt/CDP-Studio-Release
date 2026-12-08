/** What each of a brief's files is, read by Claude from a thumbnail (the campaign planner's first
 *  step): a lifestyle photo, a product shot, a logo, finished creative from an earlier round (its
 *  copy baked in -- never placed), a reference or screenshot, or a texture; which of the brief's
 *  products it shows; men's or women's; a logo's tone. One `claude -p` call for a brief's new files
 *  (Read only, on the thumbnails), each file read once: kept by its address in
 *  data/media-understanding.json. */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rename, rm, writeFile, mkdir } from 'node:fs/promises';
import { serial, writeJson } from './jsonStore.ts';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { DATA } from './paths.ts';
import { ask, firstJson } from './claude.ts';
import { fileFor } from './gif/files.ts';

const run = promisify(execFile);
const FILE = join(DATA, 'media-understanding.json');
const KINDS = ['lifestyle', 'product', 'logo', 'finished', 'reference', 'texture'] as const;

export type FileIn = { id: string; file: string; name: string };
export type FileRead = { id: string; kind: (typeof KINDS)[number]; product?: string; variant?: string;
  tone?: 'white' | 'black' | 'colour'; bakedText?: boolean; orientation?: 'portrait' | 'landscape' | 'square'; about?: string;
  /** What kind of product it shows, a plain plural noun ("skis", "ski boots", "helmets"): products of one type are one
   *  family (a header's GIF is one family's). */
  type?: string;
  /** How it shows it: the whole product as sold, the whole product from another angle, a close-up of part of it, or
   *  worn / in use (a lifestyle photo). */
  view?: 'whole' | 'angle' | 'detail' | 'in-use' | '' };

const load = async (): Promise<Record<string, Omit<FileRead, 'id'>>> => {
  try { return JSON.parse(await readFile(FILE, 'utf8')); } catch { return {}; }
};
// Merged into the file as it is now, one save at a time: runs side by side never drop each other's readings.
const save = (table: Record<string, unknown>) => serial(FILE, async () => writeJson(FILE, { ...(await load()), ...table }));

/** A user's correction of a file's kind (the Plan screen), kept with the reading. */
export async function correct(file: string, kind: FileRead['kind']) {
  const table = await load();
  table[file] = { ...(table[file] ?? {}), kind };
  await save(table);
}

const PROMPT = (rows: string[], products: string[]) => `You are sorting the files a brand sent with a marketing brief, so a designer's tool can place them.
Products the brief names: ${products.length ? products.join('; ') : '(none listed)'}.

Open each image below with the Read tool (they are small thumbnails), then classify every one:
${rows.join('\n')}

For each, decide:
- kind: "lifestyle" (people or scenery, a photograph to fill a hero or background), "product" (a product shot on a plain or white/grey ground, a render or packshot), "logo" (a wordmark or brand mark on its own), "finished" (an already-designed ad, email section, story or banner: designed layout or marketing copy set in it), "reference" (a screenshot, mockup, document page, UI), or "texture" (a plain pattern, paper, gradient).
- product: which of the brief's products it shows, in the brief's words, or "" if none or unsure.
- variant: "men's", "women's", a colourway, or "" (only when the file name or the image shows it).
- tone: for a logo only: "white", "black" or "colour".
- bakedText: true if words are set in the image as design (not text that is part of a product or a scene).
- orientation: "portrait", "landscape" or "square".
- about: one short line on what it shows.
- type: for a product shot, or a photo built round one product: what kind of product it is, as a plain plural noun ("skis", "ski boots", "helmets", "goggles", "jackets"); the same noun for every file of the same kind of product; "" otherwise.
- view: for a product shot: "whole" (the whole product as sold, all of it in frame: both skis of a pair, the full boot), "angle" (the whole product from another side or angle), "detail" (a close-up of part of it); for a lifestyle photo: "in-use"; "" otherwise.

Reply with ONLY JSON: {"files":[{"n":1,"kind":"…","product":"…","variant":"…","tone":"…","bakedText":false,"orientation":"…","about":"…","type":"…","view":"…"}, …]} -- one entry per file, every n.`;

/** Each file's reading: from the table, else read now (in batches of 40). */
export async function understand(files: FileIn[], products: string[]): Promise<{ reads: FileRead[]; failed?: string }> {
  const table = await load(), out: FileRead[] = [];
  const todo: FileIn[] = [];
  for (const f of files) {
    const known = table[f.file];
    // Read before the reader said a product's type and view: read again, once (a logo or a texture has neither).
    const stale = known && (known.kind === 'product' || known.kind === 'lifestyle') && known.view === undefined;
    if (known && !stale) out.push({ id: f.id, ...known });
    // An SVG (a logo the intake kept as vector) is a logo: nothing to look at in a thumbnail.
    else if (/^data:image\/svg|\.svg$/i.test(f.file)) { table[f.file] = { kind: 'logo', about: 'a vector logo' }; out.push({ id: f.id, ...table[f.file] }); }
    else todo.push(f);
  }
  let failed: string | undefined;
  for (let i = 0; i < todo.length; i += 40) {
    const batch = todo.slice(i, i + 40);
    const dir = await mkdtemp(join(tmpdir(), 'understand-'));
    try {
      const rows: string[] = [], made: FileIn[] = [];
      for (const f of batch) {
        const thumb = join(dir, `${made.length + 1}.png`);
        try {
          await run('sips', ['-Z', '512', '-s', 'format', 'png', fileFor(f.file), '--out', thumb], { timeout: 60_000 });
          made.push(f);
          rows.push(`${made.length}. ${thumb} -- file name: ${f.name}`);
        } catch { /* a file that can't be thumbnailed is left unread */ }
      }
      if (!made.length) continue;
      const r = await ask(PROMPT(rows, products), 'Read', made.length + 6, 600_000);
      const said = r.ok ? firstJson<{ files: (Partial<FileRead> & { n: number })[] }>(r.text) : null;
      if (!said?.files) { failed = r.ok ? 'Claude replied without the file list' : r.error; continue; }
      for (const x of said.files) {
        const f = made[x.n - 1];
        if (!f || !KINDS.includes(x.kind as FileRead['kind'])) continue;
        const VIEWS = ['whole', 'angle', 'detail', 'in-use'] as const;
        const read = { kind: x.kind!, product: x.product || undefined, variant: x.variant || undefined, tone: x.tone || undefined,
          bakedText: !!x.bakedText, orientation: x.orientation, about: x.about, type: x.type?.trim().toLowerCase() || undefined,
          // Always said (empty for a file with none), so a file read now is never read again.
          view: VIEWS.includes(x.view as typeof VIEWS[number]) ? x.view : '' };
        // Read again for its type and view: its kind stays as it was (a designer's correction on the Plan screen with it).
        const was = table[f.file];
        if (was?.kind) read.kind = was.kind;
        table[f.file] = read;
        out.push({ id: f.id, ...read });
      }
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
  await save(table);
  return { reads: out, ...(failed ? { failed } : {}) };
}
