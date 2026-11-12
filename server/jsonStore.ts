/** Writing the server's JSON files safely when several requests touch one at once (several briefs run together):
 *  each file's read-change-write runs one at a time (`serial`), and each write goes to a temporary file of its own
 *  before it replaces the file (`writeJson`). Two saves sharing one temporary name wrote over each other and left the
 *  media library unreadable -- every campaign after that came out as the bare template. */
import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const queues = new Map<string, Promise<unknown>>();

/** Runs `job` after every earlier job on the same file has finished (an error doesn't stop the queue). */
export function serial<T>(file: string, job: () => Promise<T>): Promise<T> {
  const next = (queues.get(file) ?? Promise.resolve()).catch(() => {}).then(job);
  queues.set(file, next);
  return next;
}

/** The file replaced whole, through a temporary file no other write shares. */
export async function writeJson(file: string, value: unknown, space?: number) {
  await mkdir(dirname(file), { recursive: true });
  const pending = `${file}.${randomUUID()}.tmp`;
  await writeFile(pending, JSON.stringify(value, null, space));
  await rename(pending, file);
}
