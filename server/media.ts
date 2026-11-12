/** User-added media is separate from the immutable design-system library.
 * The original data URL also stays in any campaign that uses it, so deleting
 * a library entry never breaks an already saved design or its Figma export. */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { serial, writeJson } from './jsonStore.ts';
import { join } from 'node:path';
import { DATA } from './paths.ts';

const FILE = join(DATA, 'media-library.json');
const KINDS = new Set(['photo', 'product', 'brand', 'wordmark', 'social', 'mark', 'texture', 'video']);

export type UserMedia = {
  id: string; kind: string; name: string; file: string; vector: boolean;
  tags: string[]; userAdded: true; addedAt: string; note?: string;
};

/** A picture the server has already put in the file store (a brief's zip, a
 *  catalogue image): its `/api/gif/file/` address, or an SVG as a data URL. */
export type Stored = { kind: 'photo' | 'product' | 'brand' | 'video'; name: string; file: string; tags: string[]; note?: string };

const cleanTags = (tags: unknown): string[] => Array.isArray(tags)
  ? [...new Set(tags.map(x => String(x).trim().toLowerCase()).filter(Boolean))].slice(0, 20)
  : [];

export async function list(): Promise<UserMedia[]> {
  try {
    const value = JSON.parse(await readFile(FILE, 'utf8'));
    return Array.isArray(value) ? value.filter(x => x?.userAdded === true) : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

async function save(items: UserMedia[]) {
  await writeJson(FILE, items);
}
/** Every change to the library, one at a time: each reads the library, changes it and writes it back. */
const change = <T,>(job: () => Promise<T>) => serial(FILE, job);

export async function add(input: unknown): Promise<UserMedia> {
  return change(async () => {
  const value = input as Partial<UserMedia> | null;
  if (!value || typeof value.file !== 'string' ||
      !/^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,/i.test(value.file))
    throw new Error('Upload an image file');
  const kind = KINDS.has(String(value.kind)) ? String(value.kind) : 'photo';
  const item: UserMedia = {
    id: `user-${randomUUID()}`, kind,
    name: String(value.name || 'Uploaded image').slice(0, 120),
    file: value.file, vector: value.file.startsWith('data:image/svg+xml;'),
    tags: cleanTags(value.tags), userAdded: true, addedAt: new Date().toISOString(),
  };
  const items = await list();
  await save([...items, item]);
  return item;
  });
}

/** Several stored pictures at once, each kept once: a file already in the
 *  library (the same zip pulled twice) gets the new tags, not a second entry. */
export async function addStored(entries: Stored[]): Promise<UserMedia[]> {
  return change(async () => {
  const items = await list();
  const byFile = new Map(items.map((item, i) => [item.file, i]));
  const added: UserMedia[] = [];
  for (const e of entries) {
    // A picture the file store keeps, an SVG, or (a video entry) a clip it keeps.
    const ok = /^\/api\/gif\/file\/[0-9a-f]{16}\.(png|jpg)$/.test(e.file) || e.file.startsWith('data:image/svg+xml;base64,')
      || e.kind === 'video' && /^\/api\/gif\/file\/[0-9a-f]{16}\.(mp4|mov|webm)$/.test(e.file);
    if (!ok) continue;
    const at = byFile.get(e.file);
    if (at !== undefined) { items[at] = { ...items[at], tags: cleanTags([...items[at].tags, ...e.tags]) }; added.push(items[at]); continue; }
    const item: UserMedia = {
      id: `user-${randomUUID()}`, kind: KINDS.has(e.kind) ? e.kind : 'photo', name: e.name.slice(0, 120),
      file: e.file, vector: e.file.startsWith('data:image/svg+xml;'), tags: cleanTags(e.tags),
      userAdded: true, addedAt: new Date().toISOString(), ...(e.note ? { note: e.note } : {}),
    };
    byFile.set(e.file, items.length); items.push(item); added.push(item);
  }
  await save(items);
  return added;
  });
}

export async function retag(id: string, tags: unknown): Promise<UserMedia | null> {
  return change(async () => {
  const items = await list();
  const at = items.findIndex(item => item.id === id);
  if (at < 0) return null;
  items[at] = { ...items[at], tags: cleanTags(tags) };
  await save(items);
  return items[at];
  });
}

export async function remove(id: string): Promise<boolean> {
  return change(async () => {
  const items = await list();
  const next = items.filter(item => item.id !== id);
  if (next.length === items.length) return false;
  await save(next);
  return true;
  });
}
