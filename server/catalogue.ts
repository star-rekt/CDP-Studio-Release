/** Product pictures from the Backcountry catalogue, by SKU.
 *
 *  The site's image server answers without a login at
 *  content.backcountry.com/images/items/1200/<first 3>/<style>/<colour>.jpg;
 *  1200 px is its largest size, and product pages turn scripts away, so this is
 *  the one way in. A SKU is STYLE-COLOUR-SIZE (ROSZ8HR-ONECOL-S180); a style
 *  alone (POCZ1RB) is tried as ONECOL. A vendor's own code (RAPMR03) looks
 *  the same and simply isn't there: those come back as missing, for Merch to
 *  turn into Backcountry SKUs.
 *
 *  Beside the main shot (COLOUR.jpg) the server keeps detail angles,
 *  COLOUR_D1.jpg on, as many as the product has (six for a ski, thirteen for a
 *  jacket): all are taken, tagged `angle`, the main shot `main`. */
import { storeFile } from './gif/files.ts';
import type { Stored } from './media.ts';

export type Wanted = { sku: string; label?: string };

const parts = (sku: string) => {
  const [style, colour] = sku.trim().toUpperCase().split('-');
  return /^[A-Z]{3}[A-Z0-9]{4}$/.test(style ?? '') ? { style, colour: colour && /^[A-Z0-9]{2,10}$/.test(colour) ? colour : undefined } : null;
};

/** Detail angles are asked for this many at a time, up to the first one missing, and no more than MOST. */
const BATCH = 8, MOST = 32;

async function picture(style: string, colour: string): Promise<Buffer | null> {
  const r = await fetch(`https://content.backcountry.com/images/items/1200/${style.slice(0, 3)}/${style}/${colour}.jpg`,
    { headers: { 'user-agent': 'Mozilla/5.0 (CDP Studio)' } }).catch(() => null);
  if (!r?.ok || !/image\//.test(r.headers.get('content-type') ?? '')) return null;
  return Buffer.from(await r.arrayBuffer());
}

/** Whether each SKU is in the catalogue -- its main picture asked for, nothing kept: what the brief screen lists before
 *  Create (found, with the picture's address to show; or why not). */
export async function checkProducts(wanted: Wanted[]) {
  return Promise.all(wanted.slice(0, 60).map(async ({ sku, label }) => {
    const p = parts(sku);
    if (!p) return { sku, label, found: false, why: 'not a Backcountry style code' };
    const colour = p.colour ?? 'ONECOL';
    const src = `https://content.backcountry.com/images/items/1200/${p.style.slice(0, 3)}/${p.style}/${colour}.jpg`;
    const r = await fetch(src, { method: 'HEAD', headers: { 'user-agent': 'Mozilla/5.0 (CDP Studio)' } }).catch(() => null);
    return r?.ok ? { sku, label, found: true, src }
      : { sku, label, found: false, why: p.colour ? 'not in the catalogue (a vendor code, or a colour not on the site yet)' : 'no colour given: add it (STYLE-COLOUR)' };
  }));
}

/** Each SKU's picture into the store, or why not. */
export async function fetchProducts(wanted: Wanted[], brand: string, campaign: string) {
  const found: Stored[] = [], missing: { sku: string; why: string }[] = [];
  const seen = new Set<string>();
  for (const { sku, label } of wanted.slice(0, 200)) {
    const p = parts(sku);
    if (!p) { missing.push({ sku, why: 'not a Backcountry style code' }); continue; }
    const colour = p.colour ?? 'ONECOL', key = `${p.style}-${colour}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const bytes = await picture(p.style, colour);
    if (!bytes) {
      missing.push({ sku, why: p.colour ? 'not in the catalogue (a vendor code, or a colour not on the site yet)'
        : 'no colour given, and none under ONECOL: add the colour code (STYLE-COLOUR)' });
      continue;
    }
    const tags = [brand, campaign, 'sku', p.style.toLowerCase(), colour.toLowerCase(), 'from:catalogue'].filter(Boolean);
    const name = label ? `${label} (${key})` : key;
    found.push({ kind: 'product', name, file: storeFile(bytes).src, tags: [...tags, 'main'] });
    // The angles, asked for together; kept in order up to the first one the product doesn't have.
    for (let from = 1, more = true; more && from <= MOST; from += BATCH) {
      const batch = await Promise.all(Array.from({ length: BATCH }, (_, n) => picture(p.style, `${colour}_D${from + n}`)));
      for (const [n, a] of batch.entries()) {
        if (!a) { more = false; break; }
        found.push({ kind: 'product', name: `${name} · angle ${from + n}`, file: storeFile(a).src, tags: [...tags, 'angle'] });
      }
    }
  }
  return { found, missing };
}
