/** A CDP brief as Wrike holds it: the project's description is the brief (the
 *  CDP form, as HTML), and its attachments -- the vendor's zips, copy decks,
 *  style lists -- hang off the project and its tasks. Read-only: nothing here
 *  writes to Wrike.
 *
 *  The token is WRIKE_TOKEN in the app's .env (a permanent token, read access
 *  is enough). It is sent only to www.wrike.com and never returned. */
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { ROOT } from './paths.ts';

for (const file of [join(ROOT, '.env'), join(ROOT, '..', '.env')]) {
  try { process.loadEnvFile(file); } catch { /* not there */ }
}

const HOST = 'www.wrike.com';
const token = () => {
  const t = process.env.WRIKE_TOKEN?.trim();
  if (!t) throw new Error('No Wrike token: add WRIKE_TOKEN=… to the app’s .env');
  return t;
};

async function api<T>(path: string): Promise<T[]> {
  const r = await fetch(`https://${HOST}/api/v4/${path}`, { headers: { Authorization: `Bearer ${token()}`, Accept: 'application/json' } });
  if (r.status === 401) throw new Error('Wrike turned the token down: check WRIKE_TOKEN in .env');
  if (r.status === 403 || r.status === 404) throw new Error('Wrike has no project at that link that this token can see');
  if (!r.ok) throw new Error(`Wrike said ${r.status}`);
  return (await r.json() as { data: T[] }).data;
}

export type Attachment = { id: string; name: string; size: number; type: string; task?: string };
export type WrikeBrief = { title: string; link: string; html: string; attachments: Attachment[] };

/** The project's numeric id from any link to it (open.htm?id=…, a workspace
 *  URL ending in the id), or its API id as pasted. */
function idOf(link: string): { v2?: string; v4?: string } {
  const s = link.trim();
  const n = /[?&]id=(\d{6,})/.exec(s)?.[1] ?? /\/(\d{6,})(?:[/?#]|$)/.exec(s)?.[1] ?? /^(\d{6,})$/.exec(s)?.[1];
  if (n) return { v2: n };
  if (/^[A-Z0-9]{8,16}$/.test(s)) return { v4: s };
  throw new Error('That isn’t a Wrike link (open the project in Wrike and copy its link)');
}

type Folder = { id: string; title: string; description?: string; permalink?: string };
type Task = { id: string; title: string; description?: string; permalink?: string; attachmentCount?: number };
type RawAttachment = { id: string; name: string; size?: number; contentType?: string };

/** The brief at a Wrike link: a project (or folder), else a task. */
export async function fetchBrief(link: string): Promise<WrikeBrief> {
  const { v2, v4 } = idOf(link);
  let folder: Folder | undefined, task: Task | undefined;
  if (v4) {
    folder = (await api<Folder>(`folders/${v4}`).catch(() => []))[0];
    if (!folder) task = (await api<Task>(`tasks/${v4}`))[0];
  } else {
    const asFolder = await api<{ id: string }>(`ids?ids=[${v2}]&type=ApiV2Folder`);
    if (asFolder[0]) folder = (await api<Folder>(`folders/${asFolder[0].id}`))[0];
    else {
      const asTask = await api<{ id: string }>(`ids?ids=[${v2}]&type=ApiV2Task`);
      if (!asTask[0]) throw new Error('Wrike has no project at that link that this token can see');
      task = (await api<Task>(`tasks/${asTask[0].id}`))[0];
    }
  }
  const attachments: Attachment[] = [];
  const seen = new Set<string>();
  const add = (list: RawAttachment[], from?: string) => {
    for (const a of list) if (!seen.has(a.id) && a.name) {
      seen.add(a.id);
      attachments.push({ id: a.id, name: a.name, size: a.size ?? 0, type: a.contentType ?? '', ...(from ? { task: from } : {}) });
    }
  };
  if (folder) {
    add(await api<RawAttachment>(`folders/${folder.id}/attachments`));
    // Finals, copy decks and vendor zips are often dropped on the project's tasks.
    const tasks = await api<Task>(`folders/${folder.id}/tasks?descendants=true&fields=["attachmentCount"]&pageSize=1000`);
    for (const t of tasks.filter(t => t.attachmentCount)) add(await api<RawAttachment>(`tasks/${t.id}/attachments`), t.title);
  } else if (task) add(await api<RawAttachment>(`tasks/${task.id}/attachments`));
  const it = (folder ?? task)!;
  return { title: it.title, link: it.permalink ?? link.trim(), html: it.description ?? '', attachments };
}

/** One attachment to a file, streamed (vendor zips run to gigabytes). */
export async function download(id: string, to: string) {
  if (!/^[A-Z0-9]{8,24}$/.test(id)) throw new Error('not a Wrike attachment id');
  const r = await fetch(`https://${HOST}/api/v4/attachments/${id}/download`, { headers: { Authorization: `Bearer ${token()}` } });
  if (!r.ok || !r.body) throw new Error(`Wrike said ${r.status} for that attachment`);
  await pipeline(Readable.fromWeb(r.body as import('node:stream/web').ReadableStream), createWriteStream(to));
}
