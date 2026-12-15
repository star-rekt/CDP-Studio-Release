/** Stage 2 -- the email composed: Claude, once per campaign, writes the email as a story of blocks from the campaign's
 *  document (layer 1) -- what the brief needs said, in its order, each block's words (the brief's or the product
 *  page's, in versions from longest to shortest: its own shortened or completed ones say what they came from) and
 *  pictures (best first) -- and recommends a section style for each from the style library. It isn't given a template
 *  to fill: the styles are only ways of showing a block, and code fits the blocks into whichever the designer picks
 *  (src/sheet/compose.ts). Given only what composing needs: the document trimmed to the products, copy, files' readings
 *  and the brief's requests; the styles by their containers.  Kept by its inputs; violations go back once. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ask, firstJson } from './claude.ts';
import { DATA } from './paths.ts';
import type { Campaign } from './campaign.ts';
import type { Composition } from '../src/sheet/compose.ts';
import { GUIDE_LENGTHS, GUIDE_RULES } from '../src/model/copyGuide.ts';

/** What composing needs of the document, and no more. */
export function trimmed(c: Campaign) {
  return {
    brand: c.brand?.name, campaign: { name: c.campaign?.name, what: c.campaign?.what, goal: c.campaign?.goal, deliverables: c.campaign?.deliverables },
    offer: c.offer, requests: c.requests,
    products: (c.products ?? []).map(p => ({ n: p.n, name: p.name, family: p.family ?? p.kind, colour: p.colour, line: p.line, features: p.features, main: p.main, files: p.files })),
    files: (c.files ?? []).map(f => ({ n: f.n, kind: f.kind, product: f.product, view: f.view, orientation: f.orientation, shows: f.shows, goodFor: f.goodFor, avoidFor: f.avoidFor })),
    groups: (c.groups ?? []).filter(g => /gif|hero|story|vertical|candidate/i.test(g.name)),
  };
}

const PROMPT = (c: Campaign, styles: string, rules: string[], fix?: { previous: Composition; problems: string[] }, assets = '') => `You are the designer composing a brand's campaign at Backcountry: its marketing email${assets ? ' and every other asset the brief asks for' : ''}. Start from the brief, not a template: work out what each asset has to say, then pick the design that shows it best.

THE CAMPAIGN (what the brief and its files say; "requests" are the brief's own instructions -- follow them):
${JSON.stringify(trimmed(c))}

COPY, by id (the brief's own words):
${(c.copy ?? []).map((x, k) => `c${k} [${x.what}${x.for ? ` -> ${x.for}` : ''}] ${JSON.stringify(x.text)} (${x.text.length} chars)`).join('\n')}
Products' facts by reference: p<i>.name, p<i>.line, p<i>.f<k>. "brand" is the brand's name; "house:<label>" a store label (Shop Now, Shop All, Learn More).

SECTION STYLES (every way a part of the email can be shown, from every design; each by its containers: kind, room in characters or shape):
${styles}

RULES:
${rules.map(r => `- ${r}`).join('\n')}
- Text roles: headline (a product block's: its product's name), line, paragraph, eyebrow, offer, legal (the offer's terms, verbatim), button, callouts.
- Words: each role's versions LONGEST FIRST, so a style with less room shows a shorter one. A version is a reference (c3, p0.name, ...) or your own {"text": "...", "from": "c3"} -- only ever the brief's or the product page's words shortened, completed or tightened (the brand's name dropped from in front of a product's, an unfinished line finished from the brief's own story), never a new claim. A product's name itself is never shortened -- every word and its ™ or ® stay ("StretchDown™ Hooded Jacket", never "StretchDown™" or "StretchDown™ Jacket"): give no shorter version of it; a style with less room steps the type down or wraps. Offers, prices, codes and legal lines only verbatim.
- Your own versions follow the copy style guide below; the brief's own words (references) are held to it in code.
- Pictures: file numbers, best first -- every kind a block could use in ANY style, not only the one you recommend (a product block: its shots, its GIF frames and its own lifestyle photos as background/photos), so it can be restyled without losing pictures. A product block's shots and GIF are its own product's (main first); a header's GIF one family's main shots; backgrounds and photos lifestyle photos the document doesn't say to avoid here.

${GUIDE_RULES}
${GUIDE_LENGTHS}
${assets ? `\nTHE OTHER ASSETS (each: its id, type and label; then its type's designs by their containers). For each, decide its content once -- its words by role (versions longest first, as for the email), its pictures by kind, its product if it shows one -- and the design you recommend; the designer may pick another design and the content is fitted into it. Follow the brief's requests for each asset (its copy, its image). The paid sizes (1x1, 4x5, 9x16) are one ad: give its content once, under the 1x1.\n${assets}\n` : ''}${fix ? `\nYOUR PREVIOUS COMPOSITION had these problems -- fix exactly these, keep the rest:\n${fix.problems.map(p => `- ${p}`).join('\n')}\n${JSON.stringify(fix.previous)}\n` : ''}
${assets.includes('EMAILS (') ? 'The campaign has more than one email (listed under EMAILS): give each its own story -- its own angle, as the brief asks for each -- the first under "blocks"/"styles", every other under "emails": {"<email asset id>": {"why": "...", "blocks": [...], "styles": {...}}}.\n' : ''}Everything you need is above: don't look anything up or write any file -- reply directly.
Reply with ONLY this JSON:
{"why":"the email's story in one sentence","assets":{"<asset id>":{"design":"<design id>","why":"...","product":null,"text":{"headline":["c0"],"line":[...],"paragraph":[...],"eyebrow":[...],"legal":[...],"button":[...]},"pics":{"background":[5],"photos":[...],"shots":[...]}}},"blocks":[{"id":"b1","kind":"header | body-copy | product-row | product-spec | product-grid | banner | button","why":"what this part says","product":0,"products":[2,3],"text":{"headline":["c0"],"line":[...],"paragraph":[...],"eyebrow":[...],"offer":[...],"button":["house:Shop Now"],"callouts":["p0.f0","p0.f1"]},"pics":{"background":[7,2],"photos":[...],"shots":[8,14,15],"gif":[8,16]}}],"styles":{"b1":"design-4:2"},"notes":"anything the designer should know"}`;

const DIR = join(DATA, 'campaigns');
export async function composeCampaign(c: Campaign, styles: string, rules: string[], fix?: { previous: Composition; problems: string[] }, assets = '') {
  const prompt = PROMPT(c, styles, rules, fix, assets);
  const key = createHash('sha256').update(prompt).digest('hex').slice(0, 20), path = join(DIR, `composition-${key}.json`);
  try { return { composition: JSON.parse(await readFile(path, 'utf8')) as Composition, calls: 0, chars: prompt.length }; } catch { /* not yet */ }
  // (Turns to spare: a long composition that reaches for a tool must not end without its answer. A brief is untrusted
  // text, so the one tool it may use reads nothing on this machine but the campaigns' contact sheets.)
  const r = await ask(prompt, `Read(/${DIR}/*-sheets/**)`, 20, 30 * 60_000);
  if (!r.ok) return { error: r.error, calls: 1, chars: prompt.length };
  const composition = firstJson<Composition>(r.text);
  if (!composition?.blocks) return { error: 'no composition in the reply', calls: 1, chars: prompt.length };
  await mkdir(DIR, { recursive: true }); await writeFile(path, JSON.stringify(composition, null, 1));
  return { composition, calls: 1, chars: prompt.length };
}
