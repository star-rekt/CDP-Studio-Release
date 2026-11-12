/** What a vendor sends with a CDP brief, made usable: zips opened (and zips in
 *  them), every picture kept at full size in the file store and listed in the
 *  media library, and the documents read for their words.
 *
 *  macOS only, as the app is: `unzip`, `sips` (pictures, and the PDF inside an
 *  .ai) and `textutil` (Word) ship with the system.
 *
 *  - JPEG and PNG are kept as they are; anything sips can read (TIFF, PSD,
 *    HEIC, WebP, BMP, GIF) becomes a PNG, at full size.
 *  - .ai and a logo's .pdf are drawn to a PNG (an .ai is a PDF inside). A PDF
 *    that isn't named as a logo is a document and is listed, not drawn.
 *  - .eps: macOS no longer draws PostScript. Skipped where the same file came
 *    in another form (logos usually come as both); else its own preview, if it
 *    carries one, flagged as a preview; else listed for converting by hand.
 *  - Word documents and spreadsheets come back as text (copy decks, style
 *    lists), for the brief and its SKUs. Videos are listed, not imported.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { copyFile, mkdtemp, open, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, relative } from 'node:path';
import { storeFile } from './gif/files.ts';
import type { Stored } from './media.ts';

const run = promisify(execFile);
const BIG = { maxBuffer: 64 * 1024 * 1024 };

export type Intake = {
  media: Stored[];
  documents: { name: string; text: string }[];
  skipped: { name: string; why: string }[];
};

const PICTURE = /\.(jpe?g|png)$/i;
const CONVERT = /\.(tiff?|psd|heic|heif|webp|bmp|gif)$/i;
const VECTOR_PDF = /\.(ai|pdf)$/i;
const VIDEO = /\.(mp4|mov|m4v|webm|avi)$/i;
const WORD = /\.(docx?|rtf|pages|odt)$/i;
const SHEET = /\.xlsx$/i;
const TEXT = /\.(txt|csv|md)$/i;
const JUNK = (path: string) => path.split('/').some(p => p.startsWith('.') || p === '__MACOSX' || p === 'Thumbs.db');

/** What a picture is, by the words in its folder and file name. */
function kindOf(path: string): Stored['kind'] {
  const words = path.toLowerCase();
  if (/logo|word\s*mark|wordmark|lockup|brand\s*mark|\bmark\b|\bicon/.test(words)) return 'brand';
  if (/product|\bpdp\b|silo|pack\s*shot|packshot|e-?comm?|on[\s_-]*white|flat[\s_-]*lay|ghost/.test(words)) return 'product';
  return 'photo';
}

const tagsOf = (path: string, brand: string, campaign: string, source: string) => [...new Set([
  brand, campaign, `from:${source}`,
  ...path.replace(/\.[^.]+$/, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 1 && !/^\d+$/.test(w)),
  ...(/white|reverse|knock\s*out|inverse|negative/i.test(path) ? ['reversed'] : []),
].map(t => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20);

async function sips(from: string, format: 'png' | 'jpeg', to: string, extra: string[] = []) {
  await run('sips', ['-s', 'format', format, ...extra, from, '--out', to], BIG);
  return readFile(to);
}

/** A picture's bytes, ready for the store: a JPEG or PNG as sent, anything else drawn to a PNG. */
async function picture(file: string, work: string): Promise<{ bytes: Buffer; note?: string }> {
  if (PICTURE.test(file)) return { bytes: await readFile(file) };
  return { bytes: await sips(file, 'png', join(work, `${Math.random().toString(36).slice(2)}.png`)) };
}

/** A DOS EPS's TIFF preview (the header says where it is), or null. */
async function epsPreview(file: string, work: string): Promise<Buffer | null> {
  const b = await readFile(file);
  if (b.length < 30 || b.readUInt32BE(0) !== 0xc5d0d3c6) return null;
  const at = b.readUInt32LE(20), length = b.readUInt32LE(24);
  if (!at || !length || at + length > b.length) return null;
  const tiff = join(work, `${Math.random().toString(36).slice(2)}.tif`);
  await writeFile(tiff, b.subarray(at, at + length));
  return sips(tiff, 'png', `${tiff}.png`);
}

/** A spreadsheet's cells, a row to a line (no library: the sheets are XML in a zip). */
async function sheetText(file: string): Promise<string> {
  const unz = (path: string) => run('unzip', ['-p', file, path], BIG).then(r => r.stdout, () => '');
  const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const shared = [...(await unz('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map(m => unescape([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
  const sheets = (await run('unzip', ['-Z1', file], BIG)).stdout.split('\n').filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const lines: string[] = [];
  for (const sheet of sheets) for (const row of (await unz(sheet)).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = [...row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)].map(([, attrs, inner]) => {
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? /<t[^>]*>([\s\S]*?)<\/t>/.exec(inner)?.[1] ?? '';
      return /t="s"/.test(attrs) ? shared[Number(v)] ?? '' : unescape(v);
    }).filter(Boolean);
    if (cells.length) lines.push(cells.join(' | '));
  }
  return lines.join('\n');
}

/** A zip opened into `into`. unzip exits non-zero on warnings it carries on
 *  past (a zip made with a "/" entry: "stripped absolute path", "mapname
 *  conversion failed"), so it's a failure only when nothing came out. */
async function unzip(file: string, into: string) {
  try { await run('unzip', ['-qq', '-o', file, '-d', into], BIG); }
  catch (e) { if (!(await walk(into).catch(() => [])).length) throw e; }
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(p)); else if (e.isFile()) out.push(p);
  }
  return out;
}

/** Everything in one received file (a zip, or a single file), made usable. */
export async function intake(file: string, name: string, brand: string, campaign: string): Promise<Intake> {
  const work = await mkdtemp(join(tmpdir(), 'cdp-intake-'));
  const result: Intake = { media: [], documents: [], skipped: [] };
  const source = name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
  try {
    const head = Buffer.alloc(2);
    const handle = await open(file);
    await handle.read(head, 0, 2, 0).finally(() => handle.close());
    // Word, Excel and PowerPoint files are zips inside too, but they're documents.
    const zipped = head[0] === 0x50 && head[1] === 0x4b && !/\.(docx|xlsx|pptx|odt|ods|pages|key|numbers)$/i.test(name);
    let files: string[];
    if (zipped) {
      const into = join(work, 'unzipped');
      await unzip(file, into);
      // A zip in the zip (vendors nest them): opened too, one level down.
      for (const inner of (await walk(into)).filter(f => /\.zip$/i.test(f) && !JUNK(relative(into, f))))
        await unzip(inner, inner.replace(/\.zip$/i, '')).catch(() => {});
      files = (await walk(into)).filter(f => !JUNK(relative(into, f)) && !/\.zip$/i.test(f));
      await each(files, f => relative(into, f));
    } else {
      const single = join(work, basename(name));
      await copyFile(file, single);
      await each([single], () => basename(name));
    }
    return result;
  } finally {
    await rm(work, { recursive: true, force: true });
  }

  async function each(files: string[], rel: (f: string) => string) {
    // The same picture under another extension: an EPS beside its PNG or PDF is skipped, not previewed.
    const stems = new Set(files.filter(f => !/\.eps$/i.test(f)).map(f => join(dirname(f), basename(f, extname(f))).toLowerCase()));
    for (const f of files) {
      const path = rel(f), leaf = basename(f);
      try {
        if (PICTURE.test(f) || CONVERT.test(f) || /\.ai$/i.test(f) || (/\.pdf$/i.test(f) && /logo|mark|lockup|icon/i.test(path))) {
          if (VECTOR_PDF.test(f) && (await readFile(f)).subarray(0, 5).toString('latin1') !== '%PDF-') {
            result.skipped.push({ name: path, why: 'an Illustrator file saved without PDF content: save it with "Create PDF Compatible File" on' });
            continue;
          }
          const { bytes, note } = await picture(f, work);
          result.media.push({ kind: kindOf(path), name: leaf.replace(/\.[^.]+$/, ''), file: storeFile(bytes).src,
            tags: tagsOf(path, brand, campaign, source), ...(note ? { note } : {}) });
        } else if (/\.eps$/i.test(f)) {
          if (stems.has(join(dirname(f), basename(f, extname(f))).toLowerCase())) continue;
          const preview = await epsPreview(f, work);
          if (preview) result.media.push({ kind: kindOf(path), name: leaf.replace(/\.[^.]+$/, ''), file: storeFile(preview).src,
            tags: [...tagsOf(path, brand, campaign, source), 'preview'], note: 'the EPS file’s own low-resolution preview' });
          else result.skipped.push({ name: path, why: 'EPS, which macOS no longer draws: open it in Illustrator and save as PDF or SVG' });
        } else if (/\.svg$/i.test(f)) {
          const svg = await readFile(f);
          result.media.push({ kind: kindOf(path), name: leaf.replace(/\.[^.]+$/, ''), file: `data:image/svg+xml;base64,${svg.toString('base64')}`,
            tags: tagsOf(path, brand, campaign, source) });
        } else if (WORD.test(f)) {
          const { stdout } = await run('textutil', ['-convert', 'txt', '-stdout', f], BIG);
          if (stdout.trim()) result.documents.push({ name: path, text: stdout.trim() });
        } else if (SHEET.test(f)) {
          const text = await sheetText(f);
          if (text.trim()) result.documents.push({ name: path, text });
        } else if (TEXT.test(f)) {
          result.documents.push({ name: path, text: (await readFile(f, 'utf8')).trim() });
        } else if (VIDEO.test(f)) {
          // Kept as a video in the library (MP4, MOV, WebM): a social's Video slot picks it.
          try {
            result.media.push({ kind: 'video', name: leaf.replace(/\.[^.]+$/, ''), file: storeFile(await readFile(f)).src,
              tags: [...tagsOf(path, brand, campaign, source), 'video'] });
          } catch {
            const mb = Math.round((await stat(f)).size / 1024 / 1024);
            result.skipped.push({ name: path, why: `video (${mb} MB) in a format the studio doesn\u2019t play (MP4, MOV and WebM are kept)` });
          }
        } else if (/\.pdf$/i.test(f)) {
          result.skipped.push({ name: path, why: 'a PDF document, not imported (a logo’s PDF is, when its name says logo)' });
        } else {
          result.skipped.push({ name: path, why: 'not a picture or a document this reads' });
        }
      } catch (e) {
        result.skipped.push({ name: path, why: e instanceof Error ? e.message.split('\n')[0].slice(0, 160) : String(e) });
      }
    }
  }
}
