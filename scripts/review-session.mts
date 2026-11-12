// One campaign with every CDP design, to review the templates: each format the CDP template has, once per
// design choice the Studio offers for it (flips included), built by the app's own buildSheet so sizes, ids
// and copy are what a real campaign gets. Paid social: each layout's 1x1, 4x5 and 9x16 share one content.
//
//   node scripts/vite-run.mjs scripts/review-session.mts      -> data/sessions/cdp-base.json
//
// It's the CDP base file: read-only (`base`); a change made to it in the studio makes a new campaign.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSheet } from '../src/sheet/build';
import { templateById } from '../src/templates/registry';
import { SITE_VARIANTS, EMAIL_VARIANTS } from '../src/templates/variants';
import { assetId } from '../src/sheet/types';
import { DESIGNS } from '../src/render/templates/cdp-campaigns/designs';
import { SOCIAL_FORMATS } from '../src/render/templates/cdp-campaigns/socialLayouts';
import { CPLP_FORMATS } from '../src/render/templates/cdp-campaigns/cplpIds';
import { BANNER_FORMATS } from '../src/render/templates/cdp-campaigns/Banners';

const T = 'cdp_campaigns';
// The formats CDP draws (Cdp.tsx): the lab's designs, the coded socials, brand-page modules, banners, HP card and
// secondary email -- not the formats inherited from the template it was forked from.
const CDP = new Set([...DESIGNS.map(d => d.format).filter(f => f !== 'email-section'), ...SOCIAL_FORMATS, ...CPLP_FORMATS,
  ...BANNER_FORMATS, 'hp-card', 'secondary-email']);
const formats = templateById(T)!.formats.map(f => f.format).filter(f => CDP.has(f));
const base = buildSheet('', T, 'CDP review · every design', '', undefined, { formats, quantities: {} });
const choices = (format: string) => format === 'email-body'
  ? (EMAIL_VARIANTS[T] ?? []).map(d => d.id) : (SITE_VARIANTS[T]?.[format] ?? []).map(d => d.id);

const assets = [];
for (const format of formats) {
  const a = base.assets.find(x => x.format === format);
  if (!a) { console.warn(`  ${format}: buildSheet made none`); continue; }
  const list = choices(format);
  for (const [i, variant] of (list.length ? list : [a.variant]).entries()) {
    // Each design its own scope (an email its own send), so ids never collide; a paid layout's three sizes
    // share theirs (paidRoot), as one ad.
    const scope = format === 'email-body' ? { ...a.scope, send: `E${i + 1}` } : { ...a.scope, topic: variant.replace('~flip', '-flip') };
    const name = SITE_VARIANTS[T]?.[format]?.find(d => d.id === variant)?.name ?? (EMAIL_VARIANTS[T] ?? []).find(d => d.id === variant)?.name ?? variant;
    assets.push({ ...a, id: assetId(format, scope, a.variant), scope, variant, label: name });
  }
}
const sheet = { ...base, id: 'cdp-base', name: 'CDP base · every design', base: true, assets };
writeFileSync(join(process.cwd(), 'data', 'sessions', 'cdp-base.json'), JSON.stringify(sheet));
const by: Record<string, number> = {};
for (const a of assets) by[a.format] = (by[a.format] ?? 0) + 1;
console.log(`${assets.length} assets:`, Object.entries(by).map(([f, n]) => `${f} ${n}`).join(', '));
