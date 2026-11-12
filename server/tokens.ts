/** A token saved from the studio itself (the brief screen asks for Wrike's when a fetch needs it): checked with its
 *  service, written as its own line in the app's .env -- the desktop app's settings folder (SAC_STUDIO_ENV), else the
 *  project's .env in development -- every other line kept, and used at once. Never sent anywhere but its service. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ROOT } from './paths.ts';
import { serial } from './jsonStore.ts';

const KEYS = { wrike: 'WRIKE_TOKEN', figma: 'FIGMA_TOKEN' } as const;
export type TokenKind = keyof typeof KEYS;
const envFile = () => process.env.SAC_STUDIO_ENV ?? join(ROOT, '.env');

async function check(kind: TokenKind, token: string): Promise<boolean | null> {
  const r = await (kind === 'wrike'
    ? fetch('https://www.wrike.com/api/v4/contacts?me=true', { headers: { Authorization: `Bearer ${token}` } })
    : fetch('https://api.figma.com/v1/me', { headers: { 'X-Figma-Token': token } })).catch(() => null);
  return r ? r.ok : null;
}

export async function saveToken(kind: TokenKind, value: string): Promise<{ saved: boolean; valid: boolean | null; message: string }> {
  const token = value.trim(), key = KEYS[kind];
  if (!key || !/^[\w.-]{20,}$/.test(token)) return { saved: false, valid: false, message: 'That doesn’t look like a token.' };
  const valid = await check(kind, token);
  if (valid === false) return { saved: false, valid, message: `${kind === 'wrike' ? 'Wrike' : 'Figma'} turned that token down. Check it and paste it again.` };
  const file = envFile();
  await serial(file, async () => {
    const lines = (await readFile(file, 'utf8').catch(() => '')).split(/\r?\n/).filter(l => l.trim() && !l.startsWith(`${key}=`));
    lines.push(`${key}=${token}`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, `${lines.join('\n')}\n`, { mode: 0o600 });
  });
  process.env[key] = token;
  return { saved: true, valid, message: valid ? 'Saved and connected.' : 'Saved. It couldn’t be checked (offline?); it’s used when you’re online.' };
}
