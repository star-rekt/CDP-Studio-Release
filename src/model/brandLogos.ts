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
