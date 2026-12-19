/** The brief's brand's logo, found in the Figma vendor logo library (server/figmaLogos.ts) when the brief brings none:
 *  a white variant (for dark grounds, tagged `reversed`) and a dark one, added to the media library as the campaign's
 *  logos -- every logo slot then opens on the right one (edit/feed.ts). The logo panel's Figma search opens on the same
 *  brand, every variant there to pick by hand. */
import { addUserMedia, type UserMedia } from './userMedia';

type LogoItem = { id: string; brand: string; variant: string; light: boolean };
/** Letters and digits only: "arcteryx" finds Arc'teryx. */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

export async function logosForBrand(brand: string, tags: string[]): Promise<{ added: UserMedia[]; said: string }> {
  if (!brand.trim()) return { added: [], said: '' };
  const r = await fetch('/api/figma-logos');
  const json = await r.json();
  if (!r.ok) throw new Error(json.error || `Figma logos failed (${r.status})`);
  const want = norm(brand);
  const all = (json.items as LogoItem[]).filter(i => norm(i.brand) === want);
  const mine = all.length ? all : (json.items as LogoItem[]).filter(i => norm(i.brand).startsWith(want) || want.startsWith(norm(i.brand)));
  if (!mine.length) return { added: [], said: `No ${brand} logo in the Figma logo library: the logo slots keep the board's until one is picked.` };
  // One for dark grounds, one for light: the plain "White" and "Black" variants before lockups and colours.
  const plain = (i: LogoItem) => /^(property 1=)?(white|black)$/i.test(i.variant.trim()) ? 0 : 1;
  const light = mine.filter(i => i.light).sort((a, b) => plain(a) - plain(b))[0];
  const dark = mine.filter(i => !i.light).sort((a, b) => plain(a) - plain(b))[0];
  const added: UserMedia[] = [];
  for (const i of [light, dark].filter((x): x is LogoItem => !!x)) {
    const res = await fetch(`/api/figma-logos/full/${encodeURIComponent(i.id)}`);
    if (!res.ok) continue;
    const svg = await res.text();
    const file = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
    added.push(await addUserMedia({ name: `${i.brand} logo · ${i.variant.replace(/^property 1=/i, '')}`, kind: 'brand', file,
      tags: [...tags, 'logo', 'from:figma-logos', ...(i.light ? ['reversed'] : [])] }));
  }
  return { added, said: `${brand}'s logo from the Figma logo library (${added.length} variant${added.length === 1 ? '' : 's'}): every logo slot uses it; another variant can be picked in the logo panel.` };
}

/** The brand's name as a wordmark (white and dark), when neither the brief nor the Figma library has its logo: never
 *  another brand's logo left in the slots. Said, so the real logo goes in before anything ships. */
export function wordmarkSvg(brand: string, white: boolean) {
  const name = brand.toUpperCase().replace(/[<&>"]/g, ''), w = Math.max(200, Math.round(name.length * 62 + 40));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 110" width="${w}" height="110"><text x="${w / 2}" y="80" text-anchor="middle"
    font-family="Flama, 'Aktiv Grotesk', Helvetica, Arial, sans-serif" font-weight="800" font-size="84" letter-spacing="4" fill="${white ? '#FFFFFF' : '#121212'}">${name}</text></svg>`;
}
export async function wordmarkLogos(brand: string, tags: string[]): Promise<UserMedia[]> {
  const out: UserMedia[] = [];
  for (const white of [true, false]) {
    const file = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(wordmarkSvg(brand, white))))}`;
    out.push(await addUserMedia({ name: `${brand} wordmark${white ? ' · white' : ''}`, kind: 'brand', file,
      tags: [...tags, 'logo', 'wordmark', ...(white ? ['reversed'] : [])] }));
  }
  return out;
}

/** A stand-in for a logo nobody has supplied, naming the brand and what's wanted -- shown in a logo slot in place of the
 *  template's own brand (a board's Rossignol in a Kavu campaign). Never exported (toLayers.ts reads the marker). A
 *  data URL for the slot, so a logo picked by hand replaces it like any other. */
export const logoNeeded = (brand: string) => {
  const name = brand.replace(/[<&>"]/g, ''), w = Math.max(360, Math.round((name.length + 12) * 26));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" data-logo-needed="1" viewBox="0 0 ${w} 80" width="${w}" height="80"><rect x="3" y="3" width="${w - 6}" height="74" rx="10" fill="none" stroke="#8A8A8A" stroke-width="4" stroke-dasharray="14 8"/>`
    + `<text x="${w / 2}" y="52" text-anchor="middle" font-family="Flama, 'Aktiv Grotesk', Helvetica, Arial, sans-serif" font-weight="700" font-size="38" fill="#8A8A8A">${name} logo needed</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

export type Library = { black?: string; white?: string; /** Why the library gave nothing (said under the placeholder), else undefined. */ why?: string };
const figma = new Map<string, Promise<Library>>();
/** The brand's solid black and white logos from the Figma logo library (server/figmaLogos.ts), as files: its variants
 *  named black and white (a lockup's colour after "·"), once per brand. A failure is said (`why`) and never kept: the
 *  library asked again next time (a token added since, the network back). */
export function figmaLogos(brand: string) {
  const key = norm(brand);
  if (!figma.has(key)) figma.set(key, (async (): Promise<Library> => {
    const r = await fetch('/api/figma-logos');
    if (!r.ok) {
      const said = await r.json().then((j: { error?: string }) => j.error).catch(() => undefined);
      return { why: r.status === 503 ? 'the Figma logo library needs a Figma token' : `the Figma logo library failed (${said ?? r.status})` };
    }
    const items = ((await r.json()).items ?? []) as LogoItem[];
    const mine = items.filter(i => norm(i.brand) === key);
    if (!mine.length) return { why: `no ${brand} in the Figma logo library` };
    const out: Library = {};
    // (Both tones at once: the server fetches a logo from Figma the first time it's asked for, which can take a while.)
    await Promise.all((['black', 'white'] as const).map(async tone => {
      const i = mine.find(x => new RegExp(`(^|[=·\\s])${tone}$`, 'i').test(x.variant.trim()));
      if (!i) return;
      const res = await fetch(`/api/figma-logos/full/${encodeURIComponent(i.id)}`);
      if (res.ok) out[tone] = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(await res.text())))}`;
    }));
    return out;
  })().catch((e: unknown): Library => ({ why: `the Figma logo library could not be reached (${e instanceof Error ? e.message : String(e)})` }))
    .then(x => { if (x.why) figma.delete(key); return x; }));
  return figma.get(key)!;
}
