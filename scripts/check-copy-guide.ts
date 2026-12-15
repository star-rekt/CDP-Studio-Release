// The copy style guide's rules (src/model/copyGuide.ts) held to cases: what each role's line becomes, and what is never
// touched -- a phone number, a SKU, a product's name, a name in a Title Case line, brand-approved verbatim copy.
//   node --import tsx scripts/check-copy-guide.ts
import { guideContext, guideLength, proofEnvelope, styleLine, keepsNames, nameCore, type GuideRole } from '../src/model/copyGuide.ts';

const brief = `Heat + Recovery for every athlete, and recovery that travels with you anywhere you go.
Problem solving is a creative pursuit that led Mountain Hardwear to the solution they call StretchDown™. Built using durable DoppleWeave™ construction.
Worn by freestyle pioneer Wayne Wong and skiing legend Jean-Claude Killy, the silhouette became a defining part of mountain style.
EMAIL - one send. Brand-approved copy, use verbatim:
Subject line: Patagonia Snow Is Here
Preview text: Classic Style, Maximum Performance

CPLP - other notes`;
const c = guideContext(brief, ["StretchDown Hooded Jacket - Men's", "Stretchdown Light Pant - Women's"], 'Mountain Hardwear');

const cases: [GuideRole, string, string][] = [
  // House rules
  ['offer', 'Save 20-30% off', 'Save 20–30% off'],
  ['offer', '$50 - $100 gifts', '$50–$100 gifts'],
  ['legal', 'Offer valid 11/16 - 1/16. Call 801-204-4655 for details.', 'Offer valid 11/16–1/16. Call 801-204-4655 for details.'],
  ['label', 'SKU 30005-B0SL and MHWZA63-010', 'SKU 30005-B0SL and MHWZA63-010'],
  ['body', 'Free 2-Day shipping on 3-in-1 jackets.', 'Free 2-Day shipping on 3-in-1 jackets.'],
  ['body', 'Sale ends October 9th.', 'Sale ends 10/9.'],
  ['body', 'Runs Oct 9–12, 2026 only.', 'Runs 10/9–10/12/2026 only.'],
  ['body', 'Doors open at 8 p.m. and close at 10:30PM.', 'Doors open at 8pm and close at 10:30pm.'],
  ['body', 'On select full price styles.', 'On select full-price styles.'],
  ['body', 'Earn cashback with Summit+.', 'Earn cash back with Summit+.'],
  ['header', 'Mid Layers & Base-Layers', 'Midlayers & Baselayers'],
  ['body', 'Built for camp, hike and bike days.', 'Built for camp, hike, and bike days.'],
  ['body', 'Save on gear, apparel, & more.', 'Save on gear, apparel & more.'],
  ['body', "If it's cold, layer up and go.", "If it's cold, layer up and go."],
  ['body', '“It rides like a dream.” - Alli', '“It rides like a dream.” —Alli'],
  // Case by role
  ['header', 'new arrivals for the trail', 'New Arrivals for the Trail'],
  ['header', 'all-new from salomon', 'All-New From Salomon'],
  ['header', 'Up To 70% Off', 'Up To 70% Off'],
  ['header', 'INTRODUCING VALLON', 'INTRODUCING VALLON'],
  ['button', 'Shop now', 'Shop Now'],
  ['button', "Shop men's", "Shop Men's"],
  ['email-button', 'Shop Now', 'SHOP NOW'],
  ['email-button', "Shop All StretchDown™", "SHOP ALL STRETCHDOWN™"],
  ['subheader', 'Built For The Coldest Days.', 'Built for the coldest days'],
  ['subheader', 'Three levels of down that move with you.', 'Three levels of down that move with you'],
  ['subheader', 'Hello. Goodbye.', 'Hello. Goodbye.'],
  ['body', 'For Everyday Winter. Medium baffles, balanced warmth and mobility.', 'For everyday winter. Medium baffles, balanced warmth and mobility.'],
  ['body', 'Meet The Mountain Hardwear StretchDown Hooded Jacket', 'Meet the Mountain Hardwear StretchDown Hooded Jacket'],
  ['body', 'Trusted By Wayne Wong On Every Run', 'Trusted by Wayne Wong on every run'],
  ['subject', 'DROP ALERT! POC’s latest helmet', 'DROP ALERT! POC’s latest helmet'],
  ['subject', 'Fresh Picks From Backcountry', 'Fresh picks from Backcountry'],
  ['body', 'The all-rounder. 120 flex. Golden Lime/Ultra Yellow.', 'The all-rounder. 120 flex. Golden Lime/Ultra Yellow.'],
  ['body', 'For Faster Recovery Anywhere', 'For faster recovery anywhere'],
  ['body', 'Doors open at 8 p.m.', 'Doors open at 8pm.'],
  ['subheader', 'light, medium or parka', 'Light, medium, or parka'],
  ['body', 'iPhone owners, rejoice.', 'iPhone owners, rejoice.'],
  ['body', 'Shop #theVALLONway at backcountry.com today.', 'Shop #theVALLONway at backcountry.com today.'],
  ['legal', 'Exclusions apply.', 'Exclusions apply'],
  ['legal', 'Prices as marked. Ends 12/1', 'Prices as marked. Ends 12/1.'],
  // Never touched
  ['name', 'Stretchdown light pant - 20-30', 'Stretchdown light pant - 20-30'],
  ['subject', 'Classic Style, Maximum Performance', 'Classic Style, Maximum Performance'],
  ['body', '[Terms and conditions]', '[Terms and conditions]'],
];
let bad = 0;
for (const [role, from, want] of cases) {
  const got = styleLine(from, role, c);
  if (got.text !== want) { bad++; console.log(`FAIL ${role}: ${JSON.stringify(from)}\n  got  ${JSON.stringify(got.text)} (${got.rules.join(', ')})\n  want ${JSON.stringify(want)}`); }
}
// Product names kept whole by any shorter version of a line.
const cores = ["StretchDown Hooded Jacket - Men's", 'Stretchdown Light Jacket'].map(n => nameCore(n, 'Mountain Hardwear'));
const names: [string, string, boolean][] = [
  ['StretchDown™ Hooded Jacket', 'StretchDown™', false],
  ['StretchDown™ Hooded Jacket', 'StretchDown™ Jacket', false],
  ['StretchDown™ Hooded Jacket', 'Stretchdown Hooded Jacket', true],
  ['Mountain Hardwear StretchDown Hooded Jacket', 'StretchDown Hooded Jacket', true],
  ['StretchDown™ Light Jacket & Pant', 'StretchDown™ Light', false],
  ['Three levels of down', 'Three levels', true],
];
for (const [s, v, want] of names) if (keepsNames(s, v, cores) !== want) { bad++; console.log(`FAIL names: ${s} -> ${v} should be ${want ? 'kept' : 'refused'}`); }
// Proofing: an email's envelope and the guide's lengths.
const env: [string, string, string[]][] = [
  ['Three levels of down, one range of motion', 'Light, medium, or parka', ['No emoji in the subject line or preview (the guide: try one)']],
  ['Fresh picks 🎿', 'Up to 40% off ❄️', ['An emoji in both the subject line and the preview (the guide: one, not both)']],
  ['Guess our favorite picks of the sale 🥸', 'Up to 40% off winter gear, apparel & more', []],
  ['A subject line that runs on well past the forty marks 🎿', 'Short', ["Subject line over the guide's ~40 characters (56)"]],
  ['DROP ALERT NEW HELMETS ARE HERE 🎿', 'x', ['Full caps in the subject line (the guide: sparingly)']],
];
for (const [s, p, want] of env) { const got = proofEnvelope(s, p); if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL envelope ${s}: ${JSON.stringify(got)}`); } }
if (guideLength('plp-card-desktop', 'header') !== 30 || guideLength('hp-card-4x3', 'subheader') !== 30 || guideLength('email-body', 'header') !== undefined) { bad++; console.log('FAIL lengths'); }
console.log(bad ? `check:copy-guide FAILED: ${bad} of ${cases.length + names.length + env.length + 1}` : `check:copy-guide: ${cases.length} lines styled as the guide writes them, ${names.length} name cases held, ${env.length} envelopes and the lengths proofed`);
process.exitCode = bad ? 1 : 0;
