/** A CDP brief's way in: the brief from Wrike, the vendor's files into the
 *  media library (server/intake.ts), and the brief's SKUs from the catalogue
 *  (server/catalogue.ts). */
import type { UserMedia } from './userMedia';

export type Attachment = { id: string; name: string; size: number; type: string; task?: string };
export type WrikeBrief = { title: string; link: string; html: string; attachments: Attachment[] };
export type Taken = { added: UserMedia[]; documents: { name: string; text: string }[]; skipped: { name: string; why: string }[] };

const read = async <T,>(r: Response): Promise<T> => {
  const json = await r.json().catch(() => ({ error: `the server said ${r.status}` }));
  if (!r.ok) throw new Error(json.error || `the server said ${r.status}`);
  return json as T;
};

export const fetchWrikeBrief = async (link: string) =>
  read<WrikeBrief>(await fetch(`/api/wrike/brief?link=${encodeURIComponent(link)}`));

export const takeWrikeFile = async (a: Attachment, brand: string, campaign: string) =>
  read<Taken>(await fetch('/api/intake/wrike', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: a.id, name: a.name, brand, campaign }) }));

export const takeLocalFile = async (file: File, brand: string, campaign: string) =>
  read<Taken>(await fetch(`/api/intake/file?${new URLSearchParams({ name: file.name, brand, campaign })}`,
    { method: 'POST', body: file }));

export const fetchCatalogue = async (skus: { sku: string; label?: string }[], brand: string, campaign: string) =>
  read<{ added: UserMedia[]; missing: { sku: string; why: string }[] }>(await fetch('/api/catalogue', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ skus, brand, campaign }) }));

/** Wrike's description as markup the brief field can hold: its bold labels and
 *  line breaks kept (the brief reader uses them), everything else dropped. */
export function briefMarkup(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const keep = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'P', 'DIV', 'UL', 'OL', 'LI', 'SPAN']);
  const clean = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    if (n.nodeType !== Node.ELEMENT_NODE) return '';
    const el = n as Element, inner = [...el.childNodes].map(clean).join('');
    if (!keep.has(el.tagName)) return inner;
    const tag = el.tagName.toLowerCase();
    return tag === 'br' ? '<br>' : `<${tag}>${inner}</${tag}>`;
  };
  return [...doc.body.childNodes].map(clean).join('');
}

export const megabytes = (bytes: number) => bytes >= 1024 * 1024 * 1024
  ? `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB` : `${Math.max(0.1, bytes / 1024 / 1024).toFixed(1)} MB`;
