/** A Figma-model template's picture, from disk or, the first time it's wanted, from Figma. A template's
 *  capture (src/render/figma-model/data/<slug>.json) names each image fill by Figma's own id (imageRef) and
 *  where it's kept (public/figma-model/<slug>/img/); the pictures themselves aren't in the repo. A missing one
 *  is fetched with the app's Figma token (figmaGallery's api), kept at 2400 px on its long side as the capture
 *  keeps it, and served from disk from then on. */
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { join, dirname } from 'node:path';
import { ROOT, PUBLIC } from './paths.ts';
import { api } from './figmaGallery.ts';

const fileImages = new Map<string, Promise<Record<string, string>>>();
const fetching = new Map<string, Promise<void>>();

/** The picture's path on disk, fetched first when it isn't there; null when the capture doesn't name it. */
export async function modelImage(slug: string, ref: string): Promise<string | null> {
  if (!/^[\w-]+$/.test(slug) || !/^[0-9a-f]{20,64}$/.test(ref)) return null;
  const cap = JSON.parse(await readFile(join(ROOT, 'src', 'render', 'figma-model', 'data', `${slug}.json`), 'utf8')) as
    { fileKey: string; images: Record<string, string> };
  const at = cap.images[ref]; if (!at) return null;
  const file = join(PUBLIC, at.replace(/^\//, ''));
  if (existsSync(file)) return file;
  if (!fetching.has(file)) fetching.set(file, (async () => {
    if (!fileImages.has(cap.fileKey)) fileImages.set(cap.fileKey,
      api<{ meta: { images: Record<string, string> } }>(`/files/${cap.fileKey}/images`).then(r => r.meta.images)
        .catch(e => { fileImages.delete(cap.fileKey); throw e; }));
    const url = (await fileImages.get(cap.fileKey)!)[ref];
    if (!url) throw new Error(`Figma has no image ${ref} in that file`);
    const res = await fetch(url); if (!res.ok) throw new Error(`image download ${res.status}`);
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, Buffer.from(await res.arrayBuffer()));
    if (!file.endsWith('.gif')) await new Promise<void>(ok => execFile('sips', ['-Z', '2400', tmp], () => ok()));
    await rename(tmp, file);
  })().finally(() => fetching.delete(file)));
  await fetching.get(file);
  return file;
}
