/** A product's name, clean. The campaign reader (server/campaign.ts) sometimes fills a product's name with its research
 *  notes -- every source's version, each tagged with where it came from: "Dynafit Radical Pro Boot - 2027 (Backcountry
 *  title); 'Radical Pro Ski Touring Boot Men' (dynafit.com); 'RADICAL PRO BOOT' (brief)". A name shown anywhere is one
 *  name: the brief's own where the notes tag it, else the first version, never the sources. */
const SOURCE = /\s*\((?:brief|[^()]*\btitle|[^()]*\.(?:com|net|org|co)\b[^()]*|backcountry|site|web|page|catalogue|catalog)\)\s*$/i;
const unquote = (s: string) => s.trim().replace(/^(['"‘“])(.*)(['"’”])$/, '$2').trim();

export function cleanProductName(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  const parts = raw.split(/\s*;\s*/).filter(Boolean);
  const tagged = parts.some(p => SOURCE.test(p));
  if (parts.length < 2 && !tagged) return raw;
  const mine = parts.find(p => /\(\s*brief\s*\)\s*$/i.test(p)) ?? parts[0];
  const name = unquote(mine.replace(SOURCE, ''));
  return name || raw;
}

// ---- One naming pattern for every product of a campaign ----
const genderOf = (g?: string) => !g ? undefined : /^women/i.test(g.trim()) ? "Women's" : /^men/i.test(g.trim()) ? "Men's" : undefined;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** All capitals ("RADICAL PRO BOOT") read as words: each word capitalised (™ ® & digits as they are). */
const sentenceOfCaps = (s: string) => /\p{L}/u.test(s) && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : s;

/** The titles of a campaign's products, by one rule from the brief's own names (the source of truth), the same for every
 *  product, whatever the brief:
 *   - The brand in front stays only where every name carries it; a year or edition after the name ("- 2027") only where every name does.
 *   - A name set in all capitals is read as words ("RADICAL PRO BOOT" -> "Radical Pro Boot"); mixed case is the brief's.
 *   - Gender is one trailing " - Men's" / " - Women's": where the name states it (a "W" or "Women's" in it, however placed),
 *     and for the product's recorded gender wherever another product has the same name for the other gender (so a title is
 *     never the same as another's).
 *  Never shortens a name: every word of it stays. */
export function productTitles(items: { name?: string; gender?: string }[], brand = ''): (string | undefined)[] {
  const parts = items.map(it => {
    let n = (it.name ?? '').trim(), g: string | undefined;
    if (!n) return undefined;
    n = n.replace(/\s*[-–—|,]\s*(men'?s|women'?s|mens|womens)\s*$/i, (m, w) => { g = genderOf(w); return ''; });
    n = n.replace(/^(men'?s|women'?s)\s+/i, (m, w) => { g = genderOf(w) ?? g; return ''; });
    n = n.replace(/\s+(?:W|WMNS|Women'?s|Womens)\s+(?=\S)/, () => { g = "Women's"; return ' '; }).replace(/\s+(?:W|WMNS)$/, () => { g = "Women's"; return ''; });
    return { n: n.trim(), g, rec: genderOf(it.gender) };
  });
  const live = parts.filter((p): p is NonNullable<typeof p> => !!p);
  const year = /\s*(?:[-–—]\s*|\(\s*)(?:19|20)\d\d\s*\)?\s*$/;
  const dropYear = !live.every(p => year.test(p.n)), b = brand.trim();
  const brandRe = b ? new RegExp(`^${esc(b)}\\s+`, 'i') : undefined;
  const dropBrand = !!brandRe && !live.every(p => brandRe.test(p.n));
  const bases = live.map(p => { let n = p.n; if (dropYear) n = n.replace(year, ''); if (dropBrand) n = n.replace(brandRe!, ''); return sentenceOfCaps(n.trim()); });
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const dup = (i: number) => bases.some((o, j) => j !== i && key(o) === key(bases[i]));
  let at = 0;
  return parts.map(p => {
    if (!p) return undefined;
    const i = at++, g = p.g ?? (dup(i) ? p.rec : undefined);
    return g ? `${bases[i]} - ${g}` : bases[i];
  });
}

/** A campaign document with its product names cleaned of research notes (cleanProductName) and set in one pattern
 *  (productTitles). A stored one is repaired when read. */
/** A researched line written as a quote and its source ("\"The lightest, most packable …\" (mountainhardwear.com)") is just
 *  the line. Text with no source tag and no wrapping quotes is returned as it is. */
export function cleanResearchLine(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return raw;
  let s = raw.trim(), was = '';
  while (s !== was) { was = s; s = s.replace(SOURCE, '').trim(); }
  const bare = unquote(s);
  return bare !== raw.trim() ? bare : raw;
}

export function cleanCampaignNames<T extends { brand?: Record<string, unknown>; products?: { name?: string; gender?: string }[] }>(c: T): T {
  if (!c?.products?.length) return c;
  const named = c.products.map(p => ({ ...p, name: cleanProductName(p.name) }));
  const titles = productTitles(named, String(c.brand?.name ?? ''));
  // (Its shown lines too -- a product's line and callout -- without their research notes.)
  type Lines = { line?: string; callout?: string };
  const next = c.products.map((p, i) => ({ ...p, name: titles[i] ?? p.name,
    ...((p as Lines).line !== undefined ? { line: cleanResearchLine((p as Lines).line) } : {}),
    ...((p as Lines).callout !== undefined ? { callout: cleanResearchLine((p as Lines).callout) } : {}) }));
  return next.every((p, i) => p.name === c.products![i].name && (p as Lines).line === (c.products![i] as Lines).line
    && (p as Lines).callout === (c.products![i] as Lines).callout) ? c : { ...c, products: next };
}

/** A brief's products (the brief's own names) in the same pattern as the campaign document's: its gender, for a name that
 *  has twins, from the document's product of the same SKU. */
export function titleContentProducts<P extends { name: string; sku?: string }>(products: P[], campaign: { products?: { sku?: string; gender?: string }[] } | undefined, brand = ''): P[] {
  const gender = (p: P) => campaign?.products?.find(x => p.sku && x.sku === p.sku)?.gender;
  const titles = productTitles(products.map(p => ({ name: cleanProductName(p.name), gender: gender(p) })), brand);
  return products.map((p, i) => titles[i] && titles[i] !== p.name ? { ...p, name: titles[i]! } : p);
}
