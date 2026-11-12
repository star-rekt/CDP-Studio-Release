/** The Figma gallery: the pictures in a set of Figma files, one flat grid.
 *  It starts with the files the CDP templates were compiled from (their
 *  placeholder pictures), and any file can be added by its link.
 *
 *  Nothing is downloaded ahead: a file is read once (per version) for the
 *  layers with a picture fill and their sizes, and only that list is kept
 *  (DATA/figma-gallery/files/<key>.json). Thumbnails are Figma's own small
 *  renders, the browser sent straight to them; a picture's original is
 *  fetched only when it's picked, and then put in the file store. Each
 *  picture once (Figma names a picture by its content); icons and strips
 *  are left out by their size and shape.
 *
 *  The token comes from FIGMA_TOKEN: in the desktop app, a .env in the app's settings folder
 *  (written by the studio's Figma token dialog, or the app menu's Figma Token…); in development,
 *  a gitignored .env in sac-email-studio/ or the workspace above it. The studio can save or
 *  remove it (saveToken / removeToken) but never reads it back -- only whether one is saved
 *  and its last four characters. Without one, only the gallery is off. */
import { readFile, writeFile, mkdir, rename, chmod } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { DATA, ROOT } from './paths.ts';

/** Where the token is saved: in the desktop app, its settings folder (the
 *  shell names it in SAC_STUDIO_ENV; an older shell doesn't, but its
 *  settings folder is always <app data>/CDP Studio) -- outside the content
 *  clone that updates replace, and never in a repo. In development,
 *  sac-email-studio/.env. */
const appData = () => process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support')
  : process.platform === 'win32' ? process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming')
  : process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config');
const envFile = () => process.env.SAC_STUDIO_ENV
  ?? (process.env.SAC_STUDIO_DESKTOP === '1' ? join(appData(), 'CDP Studio', '.env') : join(ROOT, '.env'));

// The saved .env, then sac-email-studio/.env, then the workspace's own .env
// one level up. Any may hold FIGMA_TOKEN=…, or just the bare figd_… token on
// a line of its own.
for (const file of [...new Set([envFile(), join(ROOT, '.env'), join(ROOT, '..', '.env')])]) {
  try { process.loadEnvFile(file); } catch { /* not there: FIGMA_TOKEN may come from the shell */ }
  if (!process.env.FIGMA_TOKEN && existsSync(file)) {
    const bare = readFileSync(file, 'utf8').split(/\r?\n/).map(l => l.trim()).find(l => /^figd_[\w-]+$/.test(l));
    if (bare) process.env.FIGMA_TOKEN = bare;
  }
}

const DIR = join(DATA, 'figma-gallery');
const SOURCES = join(DIR, 'sources.json');
const THUMB = 240;
/** Figma's render links last 30 days; thumbnails are asked for again after 20. */
const THUMB_DAYS = 20;

export type Source = { key: string; name: string };
export type GalleryItem = { id: string; name: string; w: number; h: number };
type Kept = GalleryItem & { node: string; thumb?: string };
type Scraped = { version: string; name: string; at: number; items: Kept[] };

/** The CDP boards the templates were compiled from. */
const START: Source[] = [
  { key: 'DsjO8k1F6V8TlVRlTOPYpp', name: 'BC26_0377 Picture Organic' },
  { key: 'xNPucrwuCtBb08EGnj9oyZ', name: 'BC26_0394 Rossignol' },
  { key: 'ZZKkrRsq0jB9BuKC2Kcxvg', name: 'BC26_0400 Patagonia' },
  { key: 'uDK5kAghrXa082GSvIV3PB', name: 'BC26_0340 POC' },
  { key: 'JuqhP9UV4cA983FTRftsiG', name: 'BC26_0345 Cardiff' },
  { key: 'ZkUaL04Ik11hHEraogDiqH', name: 'MDF Template 2 (L.L.Bean)' },
];

export class NoToken extends Error {}

/** Whether a token is in use, and its last four characters -- never the token. */
export const tokenStatus = () => {
  const t = process.env.FIGMA_TOKEN?.trim();
  return { saved: !!t, tail: t ? t.slice(-4) : '' };
};

/** The .env's other lines, with FIGMA_TOKEN (or a bare token line) taken out. */
const othersIn = async (file: string) => (await readFile(file, 'utf8').catch(() => ''))
  .split(/\r?\n/).filter(l => l.trim() && !/^\s*FIGMA_TOKEN\s*=/.test(l) && !/^figd_[\w-]+$/.test(l.trim()));

/** Saves the token (owner-only), uses it at once, and asks Figma whose it is:
 *  a wrong one is still saved, but the studio says so. */
export async function saveToken(value: string) {
  const token = value.trim();
  if (!/^[\w-]{20,}$/.test(token)) return { saved: false, valid: false, message: 'That doesn\u2019t look like a Figma token (figd_…).' };
  const file = envFile();
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, [...await othersIn(file), `FIGMA_TOKEN=${token}`].join('\n') + '\n', { mode: 0o600 });
  await chmod(file, 0o600); // `mode` only applies to a new file
  process.env.FIGMA_TOKEN = token;
  const me = await fetch('https://api.figma.com/v1/me', { headers: { 'X-Figma-Token': token } })
    .then(r => r.ok ? r.json() as Promise<{ handle?: string; email?: string }> : null, () => undefined);
  if (me === undefined) return { saved: true, valid: null, message: 'Saved. Figma couldn\u2019t be reached to check it; it\u2019ll be used when you\u2019re online.' };
  if (!me) return { saved: true, valid: false, message: 'Saved, but Figma rejected it. Check the token and save again.' };
  return { saved: true, valid: true, message: `Saved: connected to Figma as ${me.handle || me.email}.` };
}

export async function removeToken() {
  const file = envFile(), others = await othersIn(file);
  if (existsSync(file)) await writeFile(file, others.length ? others.join('\n') + '\n' : '', { mode: 0o600 });
  delete process.env.FIGMA_TOKEN;
}

const token = () => {
  const t = process.env.FIGMA_TOKEN?.trim();
  if (!t) throw new NoToken('The Figma gallery needs a Figma token. The default library and your own uploads work without it.');
  return t;
};

export async function api<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.figma.com/v1${path}`, { headers: { 'X-Figma-Token': token() } });
  if (!res.ok) throw new Error(`Figma ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

export const validId = (id: string) => /^[0-9A-Za-z]{10,40}-[0-9a-f]{20,64}$/.test(id);

export async function save(path: string, data: Buffer | string) {
  await mkdir(join(path, '..'), { recursive: true });
  const pending = `${path}.${process.pid}.tmp`;
  await writeFile(pending, data);
  await rename(pending, path);
}

const filesOf = (key: string) => join(DIR, 'files', `${key}.json`);

/** A file's key from its link (design, file, proto or board), or as pasted. */
export const keyOf = (link: string) =>
  /figma\.com\/(?:design|file|proto|board)\/([0-9A-Za-z]{10,40})/.exec(link)?.[1]
  ?? (/^[0-9A-Za-z]{10,40}$/.test(link.trim()) ? link.trim() : null);

export async function sources(): Promise<Source[]> {
  return readFile(SOURCES, 'utf8').then(JSON.parse, () => START);
}

export async function addSource(link: string): Promise<Source[]> {
  const key = keyOf(link);
  if (!key) throw new Error('That isn’t a Figma file link');
  const now = await sources();
  if (now.some(x => x.key === key)) return now;
  const { name } = await api<{ name: string }>(`/files/${key}?depth=1`);
  const next = [...now, { key, name }];
  await save(SOURCES, JSON.stringify(next));
  checked.delete(key);
  return next;
}

export async function removeSource(key: string): Promise<Source[]> {
  const next = (await sources()).filter(x => x.key !== key);
  await save(SOURCES, JSON.stringify(next));
  return next;
}

type Node = { id: string; name: string; visible?: boolean; children?: Node[];
  fills?: { type: string; visible?: boolean; imageRef?: string }[]; absoluteBoundingBox?: { width: number; height: number } };

/** Each picture fill once, on the first layer that shows it, with that layer's size. */
function picturesIn(node: Node, out: Map<string, { node: string; w: number; h: number }>) {
  if (node.visible === false) return;
  const fill = node.fills?.find(f => f.type === 'IMAGE' && f.visible !== false && f.imageRef);
  const box = node.absoluteBoundingBox;
  // Big enough to be a picture someone would place, and not a strip or a lockup.
  if (fill && box && !out.has(fill.imageRef!) && Math.min(box.width, box.height) >= 150
      && Math.max(box.width / box.height, box.height / box.width) <= 3)
    out.set(fill.imageRef!, { node: node.id, w: Math.round(box.width), h: Math.round(box.height) });
  for (const child of node.children ?? []) picturesIn(child, out);
}

/** Small renders of these layers: Figma's links, grouped by scale, 50 a call. */
async function thumbs(key: string, items: Kept[]) {
  const groups = new Map<number, Kept[]>();
  for (const i of items) {
    const scale = [0.05, 0.1, 0.2, 0.3, 0.5, 1].find(x => x * Math.max(i.w, i.h) >= THUMB) ?? 1;
    groups.set(scale, [...(groups.get(scale) ?? []), i]);
  }
  for (const [scale, group] of groups)
    for (let n = 0; n < group.length; n += 50) {
      const part = group.slice(n, n + 50);
      const { images } = await api<{ images: Record<string, string | null> }>(
        `/images/${key}?ids=${encodeURIComponent(part.map(i => i.node).join(','))}&format=jpg&scale=${scale}`);
      for (const i of part) i.thumb = images[i.node] ?? undefined;
    }
}

/** One file's pictures: read again when its version changed, thumbnails asked for again when old. */
async function scrape(key: string): Promise<Scraped> {
  const { version, name } = await api<{ version: string; name: string }>(`/files/${key}?depth=1`);
  const kept: Scraped | null = await readFile(filesOf(key), 'utf8').then(JSON.parse, () => null);
  if (kept?.version === version && Date.now() - kept.at < THUMB_DAYS * 86_400_000) return kept;
  let items = kept?.version === version ? kept.items : null;
  if (!items) {
    const { document } = await api<{ document: Node }>(`/files/${key}`);
    const found = new Map<string, { node: string; w: number; h: number }>();
    picturesIn(document, found);
    items = [...found].map(([ref, x]) => ({ id: `${key}-${ref}`, name, ...x }));
  }
  await thumbs(key, items);
  const done = { version, name, at: Date.now(), items };
  await save(filesOf(key), JSON.stringify(done));
  return done;
}

/** When each file's version was last checked, and what's being scraped. */
const checked = new Map<string, number>();
const scraping = new Map<string, Promise<Scraped>>();
const failed = new Map<string, string>();

/** Every kept picture now, and which files are still being scraped (started
 *  here, in the background, for files not checked in the last ten minutes). */
export async function list() {
  token();
  const all = await sources();
  const items: GalleryItem[] = [], refs = new Set<string>();
  for (const { key } of all) {
    const kept: Scraped | null = await readFile(filesOf(key), 'utf8').then(JSON.parse, () => null);
    // The same picture in several files (Figma names a picture by its content) is shown once.
    for (const { node: _, thumb: __, ...i } of kept?.items.filter(x => x.thumb) ?? [])
      if (!refs.has(i.id.split('-')[1])) { refs.add(i.id.split('-')[1]); items.push(i); }
    if (!scraping.has(key) && Date.now() - (checked.get(key) ?? 0) > 10 * 60_000) {
      checked.set(key, Date.now());
      scraping.set(key, scrape(key).then(x => { failed.delete(key); return x; },
        e => { failed.set(key, e instanceof Error ? e.message : String(e)); throw e; })
        .finally(() => scraping.delete(key)));
      scraping.get(key)!.catch(() => {});
    }
  }
  return { items, sources: all, pending: [...scraping.keys()], failed: Object.fromEntries(failed) };
}

/** Where a picture's thumbnail is (Figma's render link), or null. */
export async function thumbOf(id: string): Promise<string | null> {
  if (!validId(id)) return null;
  const kept: Scraped | null = await readFile(filesOf(id.split('-')[0]), 'utf8').then(JSON.parse, () => null);
  return kept?.items.find(i => i.id === id)?.thumb ?? null;
}

/** A picture's original, fetched from Figma now (a file's picture links, kept for an hour). */
const links = new Map<string, { at: number; images: Record<string, string> }>();
export async function original(id: string): Promise<Buffer | null> {
  if (!validId(id)) return null;
  const [key, ref] = id.split('-');
  let got = links.get(key);
  if (!got || Date.now() - got.at > 3_600_000) {
    got = { at: Date.now(), images: (await api<{ meta: { images: Record<string, string> } }>(`/files/${key}/images`)).meta.images ?? {} };
    links.set(key, got);
  }
  const url = got.images[ref];
  const res = url ? await fetch(url) : null;
  return res?.ok ? Buffer.from(await res.arrayBuffer()) : null;
}
