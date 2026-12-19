/** Brief × template → a sheet covering every asset type the template carries.
 *
 *  The split the whole studio rests on: the TEMPLATE decides the look, the
 *  BRIEF decides the content and the count. Picking SC26_0047 does not change
 *  how many emails a seven-send brief wants, and a brief naming nine
 *  categories gets nine CPLP tiles whichever board it is grounded in.
 *
 *  Scope expansion is what turns 16 formats into an asset list: emails go per
 *  send, CPLP tiles per category, paid social per named concept, and any
 *  format whose board measured phases goes once per phase. Everything else is
 *  a single asset.
 */
import { readBrief, type Brief } from '../model/brief';
import { readSends, impliedSend, type Send } from '../model/sections';
import { copyFor, copyFromAi } from '../model/copy';
import { templateById, type Template, type FormatSpec } from '../templates/registry';
import { phaseOf, endsOf, phasesOf, namedCopy } from '../model/namedSale';
import { photoFor, pursuitOf } from '../model/compose';
import { assetId, type Sheet, type SheetAsset, type Scope, type Copy } from './types';
import { EMPTY } from '../edit/store';
import type { AiParse, AiSend } from '../ai/types';
import { readCdpBrief, type CdpBrief } from '../model/cdpBrief';
import { DESIGNS as CDP_DESIGNS } from '../render/templates/cdp-campaigns/designs';
import { cdpNotes, cdpBriefEmail, cdpEmailFor, cdpSecondaryTexts } from '../render/templates/cdp-campaigns/sections';
import { cleanCampaignNames, titleContentProducts } from '../model/productName';
import { cplpPageWords, cplpAbout } from '../render/templates/cdp-campaigns/cplpPage';
import { storyButton } from './cdpFill';

const PURSUIT_WORDS: [string, RegExp][] = [
  ['hike', /\bhiking\b|\bhike\b|\btrail\b/i], ['camp', /\bcamping\b|\bcamp\b/i],
  ['climb', /\bclimbing\b|\bclimb\b/i],
  ['water-swim', /\bfishing\b|\bswim\b|\bwater\b|\bpaddle\b/i],
  ['product-gear', /\bproduct\b|\bgear\b|\bapparel\b/i],
];

const sendPursuit = (s: Send, b: Brief) => {
  const hero = s.sections.find(x => x.kind === 'hero');
  const words = hero && hero.kind === 'hero' ? hero.design : '';
  return PURSUIT_WORDS.find(([, re]) => re.test(words))?.[0] ?? b.pursuit;
};

/** One asset's worth of scope. A format is expanded along exactly one of
 *  these axes, because expanding along two at once gives 7 sends x 9
 *  categories and nobody asked for 63 of anything. */
function scopesFor(f: FormatSpec, b: Brief, sends: Send[],
                   plan?: Sheet['plan']): { scope: Scope; label: string }[] {
  // The BRIEF names the phases, not the board.
  //
  //   This read f.phases — what the REFERENCE measured — so two identical
  //   briefs got different asset counts purely from which board was picked:
  //   SC26_0060 publishes its hero in a Launch and an Ends Today phase, so a
  //   bump campaign silently built two heroes, two GTs and two CBs, while the
  //   same brief on SC26_0047 built one of each. The board says what a thing
  //   looks like. It does not say how many of them a campaign has.
  const named = plan?.phases ?? b.phases;
  const quantity = Math.max(1, plan?.quantities?.[f.format] ?? b.quantities[f.format] ?? 1);

  if (/^email-/.test(f.format) && sends.length) {
    // A designer asking for three emails where the brief named one gets three.
    // The extras are numbered on from the last the brief gave.
    const requested = b.quantities[f.format] ?? sends.length;
    // A full E1..En email plan needs a body for each send. A separate
    // "3 secondaries" line is not a reason to drop E4 and E5's email bodies.
    // Manual quantities remain an intentional override.
    const want = Math.max(1, plan?.quantities?.[f.format] ?? plan?.sends
      ?? (f.format === 'email-body' && b.formats.includes('email-hero')
        ? Math.max(requested, sends.length) : requested));
    const list = Array.from({ length: want }, (_, i) =>
      sends[i] ?? { ...sends[sends.length - 1], id: `E${i + 1}`,
                    label: `${sends[sends.length - 1].label} ${i + 1}` });
    return list.map(s => ({ scope: { send: s.id }, label: `${s.id} ${s.label}` }));
  }

  if (f.format === 'cplp-tile' && b.categories.length) {
    const want = plan?.quantities?.[f.format] ?? b.quantities[f.format] ?? b.categories.length;
    return Array.from({ length: Math.max(0, want) }, (_, i) => {
      const c = b.categories[i] ?? `Category ${i + 1}`;
      return { scope: { category: c }, label: c };
    });
  }

  if (/^paid-social-/.test(f.format)) {
    const want = plan?.quantities?.[f.format] ?? plan?.concepts ?? b.quantities[f.format]
      ?? (b.concepts.length > 1 ? b.concepts.length : 0);
    if (want > 1 || (want >= 1 && b.concepts.length))
      return Array.from({ length: Math.max(want, 1) }, (_, i) => {
        const c = b.concepts[i];
        return { scope: { concept: c?.name ?? `Concept ${i + 1}` },
                 label: c?.name ?? `Concept ${i + 1}` };
      });
  }

  // Reference boards often show Launch and Ends Today examples beside one
  // another. Those are evidence of possible treatments, not a request for two
  // deliverables. One asset is the default; only the brief-specific axes above
  // or an explicit manual quantity add more.
  // The AI's per-deliverable "messages" are usually just evidence of WHICH
  // instance a deliverable is (a hero noted as "Launch", a paid social noted
  // as "Flash Sale"), so a brief asking for several of one format can tell
  // them apart -- not a line meant to print verbatim. But one brief's single
  // paid social legitimately names a distinct concept ("Trail socks") that
  // drives both its copy and its photo match, and that IS meant to carry
  // through as scope.topic. The distinguishing test: does the message say
  // anything beyond the sale's own name or one of its phases? If it's just
  // restating "Launch" or "Flash Sale", it's a label, not content.
  const genericLabels = new Set([b.name, ...named].filter(Boolean).map(x => x!.trim().toLowerCase()));
  return Array.from({ length: quantity }, (_, i) => {
    const rawTopic = b.deliverableMessages?.[f.format]?.[i];
    const topic = rawTopic && !genericLabels.has(rawTopic.trim().toLowerCase()) ? rawTopic : undefined;
    const phase = (b.type === 'named-sale' && topic ? phaseFor(named, topic) : undefined)
      ?? (quantity > 1 ? named[i] : named.length === 1 ? named[0] : undefined);
    return {
      scope: { ...(topic ? { topic } : {}), ...(phase ? { phase } : {}),
        ...(i ? { instance: i + 1 } : {}) },
      label: topic ?? phase ?? (i ? `Version ${i + 1}` : 'All'),
    };
  });
}

/** A named sale's phase for a deliverable's topic, by its words, not its
 *  place in the list: "New Brands Added" is the refresh, "Bump - Ends Today"
 *  the last bump, "Flash Sale" the flash -- whatever order they're asked in. */
function phaseFor(named: string[], topic: string) {
  const same = named.filter(p => phaseOf(p) === phaseOf(topic));
  return endsOf(topic) ? same.at(-1) : same[0];
}

/** What this asset says. The brief supplies the numbers; the send's own angle
 *  supplies the rest where there is one. */
function copyFor_(f: FormatSpec, scope: Scope, b: Brief, sends: Send[],
                  aiById: Map<string, AiSend>): { copy: Copy; because: string } {
  const send = scope.send ? sends.find(s => s.id === scope.send) : undefined;
  const pct = b.percent || '20';
  const code = b.noCode ? '' : b.code;

  if (send) {
    const read = aiById.get(send.id);
    const c = read ? copyFromAi(read, b) : copyFor(send, b);
    const t = c.ticket;
    // The brief's own last-chance wording ("LAST CHANCE", "FINAL HOURS") is
    // kept; otherwise the phase, or the campaign's duration.
    const urgency = c.angle === 'ends-today'
      ? /last\s+chance|final\s+hours/i.test(c.marquee) ? c.marquee.toUpperCase() : 'ENDS TODAY'
      : c.angle === 'ends-tomorrow' ? 'ENDS TOMORROW' : b.duration?.toUpperCase() || undefined;
    return {
      copy: {
        eyebrow: c.eyebrow, marquee: c.marquee, body: c.body, cta: c.cta,
        lead: t.kind === 'stacked' ? t.lead : t.lead,
        offer: t.kind === 'stacked' ? t.offer : t.offer,
        markdown: t.kind === 'stacked' ? t.markdown : undefined,
        qualifier: t.foot, code: code || undefined, urgency,
        bodyStated: !!(read?.copy?.body || (!read && send.assetCopy?.body)) || undefined,
        // The parsed headline replaces the offer only when it states one (a
        // figure: "Save an Extra 20%", "Up to 60% off"). A campaign name
        // ("Spooky Good Deals") is a headline, not the offer: the offer stays
        // the amount -- the line under EXTRA would otherwise read the name.
        ...(read?.copy?.headline && /\d/.test(read.copy.headline) ? { offer: read.copy.headline } : {}),
        ...(read?.copy?.body ? { body: read.copy.body } : {}),
        ...(read?.copy?.cta ? { cta: read.copy.cta } : {}),
        ...(read?.copy?.subject ? { subject: read.copy.subject } : {}),
        ...(read?.copy?.preview ? { preview: read.copy.preview } : {}),
        // Same pattern as the five above: a literal line the brief actually
        // stated overrides the angle-vocabulary table's stock word ('EXTRA',
        // '3 DAYS ONLY', 'NO CODE NEEDED') instead of being discarded.
        ...(read?.copy?.eyebrow ? { eyebrow: read.copy.eyebrow } : {}),
        ...(read?.copy?.marquee ? { marquee: read.copy.marquee } : {}),
        ...(read?.copy?.qualifier ? { qualifier: read.copy.qualifier } : {}),
      },
      because: c.because,
    };
  }

  if (scope.category)
    return {
      copy: { eyebrow: 'SHOP', offer: scope.category, cta: 'Shop Now',
              qualifier: b.offer || `EXTRA ${pct}% OFF` },
      because: `the brief lists ${scope.category} among its CPLP tiles`,
    };

  if (scope.concept) {
    const con = b.concepts.find(x => x.name === scope.concept);
    return {
      copy: { eyebrow: scope.concept, lead: 'EXTRA', offer: `${pct}% OFF`,
              body: con?.headline, cta: con?.cta || 'Shop Now',
              qualifier: con?.subhead || b.duration,
              marquee: b.duration, code: code || undefined },
      because: `the brief names this paid-social concept: ${con?.headline ?? scope.concept}`,
    };
  }

  if (scope.topic) return {
    copy: { eyebrow: b.name, lead: '', offer: scope.topic, body: scope.topic,
      marquee: b.duration, qualifier: b.noCode ? 'No code needed' : b.code,
      cta: 'Shop Now', code: code || undefined },
    because: `the brief requests this exact offer: ${scope.topic}`,
  };

  const urgent = scope.phase && /ends/i.test(scope.phase);
  // Every run falls back to something a campaign always has. A brief that
  // names no sale and states no date range left the eyebrow and the marquee
  // empty strings, so the artwork drew blank lines where its headings go.
  const offerLine = b.offer || `EXTRA ${pct}% OFF`;
  return {
    copy: {
      eyebrow: (scope.phase || b.name || offerLine).toUpperCase(),
      lead: 'EXTRA', offer: `${pct}% OFF`,
      cta: 'Shop Now', qualifier: b.noCode
        ? b.minimumItems ? `on ${b.minimumItems}+ eligible items · no code`
          : 'No code needed'
        // A brief with no code at all (neither "no code needed" nor a
        // stated one) fell through to the literal string "Code " with
        // nothing after it -- a label with no value, not a real qualifier.
        : b.code ? `Code ${b.code}` : '',
      marquee: (urgent ? scope.phase! : (b.duration || b.name || offerLine)).toUpperCase(),
      code: code || undefined, body: b.offer || offerLine,
    },
    because: scope.phase
      ? `the brief names a ${scope.phase} phase and this format carries one`
      : 'one of the standard deliverables, built for every campaign',
  };
}

/** A CDP asset's copy, as the brief scripts it: the hero's lines on every
 *  format, the email's subject and preview, and each story slide its own. */
function cdpCopy(format: string, i: number, c: CdpBrief): { copy: Copy; because: string } {
  const slide = format === 'paid-social-story' ? c.slides[i] : undefined;
  const said = (x: Copy) => Object.fromEntries(Object.entries(x).filter(([, v]) => v)) as Copy;
  const asked = c.deliverables.find(d => d.format === format)?.evidence;
  return {
    copy: said({
      title: slide?.headline || c.copy.headline, body: slide ? slide.body : c.copy.subheadline ?? c.copy.body,
      cta: slide?.cta ?? c.copy.cta, cta2: c.copy.cta2,
      ...(format === 'email-body' ? { subject: c.copy.subject, preview: c.copy.preview } : {}),
    }),
    because: slide ? `the brief scripts story slide ${i + 1}` : asked ? `the brief asks for it: ${asked}` : 'the brief asks for it',
  };
}

/** Claude's reading, with the deterministic parse behind it.
 *
 *  The pattern parser is exact on anything with a shape and silent on anything
 *  phrased a way it has not seen. A real brief listed seven categories under
 *  'CPLP Text Links:' with a bracketed qualifier under each, and it returned
 *  none -- not wrongly, just blankly. That is the failure mode: not a bad
 *  answer, no answer, and a campaign of eighteen assets where there should
 *  have been forty.
 *
 *  So the model leads on everything that is written in prose -- what the sale
 *  is called, which categories, which sends, what each send is for -- and the
 *  parser leads on anything with a shape it can verify. Where only one of them
 *  found something, that one is used; where they disagree, the panel shows it
 *  and nobody is overruled quietly.
 */
function merge(code: Brief, ai?: AiParse, source = ''): Brief {
  if (!ai) return code;
  const pick = <T,>(a: T, b: T, empty: (x: T) => boolean) => (empty(a) ? b : a);
  const blank = (x: string) => !x || !x.trim();
  const none = (x: unknown[]) => !x?.length;
  const supportedExtra = !!ai?.percent && new RegExp(`\\bextra\\s+${ai.percent}\\s*%`, 'i').test(source);
  const claimed = (ai.deliverables ?? []).filter(d =>
    typeof d?.format === 'string' && /^[a-z][a-z0-9-]*$/.test(d.format)
    && Number.isInteger(d.count) && d.count > 0 && d.count <= 50
    && typeof d.evidence === 'string' && !!d.evidence.trim());
  // UNION with the regex parser's own formats, not AI-replaces-code. A real
  // brief mixes a labeled "Site Assets Requested" list with separately
  // detailed Email/CPLP/Paid Social/Badging sections elsewhere in the same
  // document, and the model has repeatedly anchored on the labeled list and
  // dropped the rest -- different sections dropped on different briefs, so
  // no prompt wording has made this reliable. The regex parser's own
  // keyword patterns already catch the standard ones correctly every time
  // (confirmed against several real briefs); the model still contributes
  // whatever custom deliverable it names that the parser has no pattern
  // for. Losing code.formats entirely over an incomplete AI list is a much
  // worse failure than occasionally keeping a format the brief did not ask
  // for, so union, never replace.
  const aiFormats = claimed.length ? claimed.map(d => d.format)
    : ai.assets?.length ? ai.assets.filter(x => /^[a-z][a-z0-9-]*$/.test(x)) : [];
  const formats = [...new Set([...code.formats, ...aiFormats])];
  const quantities = { ...code.quantities };
  const deliverableMessages: Record<string, string[]> = {};
  for (const d of claimed) {
    quantities[d.format] = d.count;
    if (Array.isArray(d.messages)) deliverableMessages[d.format] = d.messages
      .filter(x => typeof x === 'string' && !!x.trim()).slice(0, d.count);
  }
  return {
    ...code,
    formats, quantities, deliverableMessages,
    // Written in prose: the model leads.
    name: pick(ai.name, code.name, blank),
    categories: pick(ai.categories, code.categories, none),
    concepts: pick(ai.concepts, code.concepts, none).map((c,i) => ({ ...c,
      subhead: (code.concepts.find(x => x.name === c.name) ?? code.concepts[i])?.subhead,
      cta: (code.concepts.find(x => x.name === c.name) ?? code.concepts[i])?.cta })),
    phases: pick(ai.phases, code.phases, none),
    offer: pick(ai.offer, code.offer, blank),
    pursuit: pick(ai.pursuit, code.pursuit, blank),
    dates: pick(ai.dates ?? '', code.dates ?? '', blank),
    creativeDirection: pick(ai.creativeDirection ?? '', code.creativeDirection ?? '', blank),
    imageryDirection: pick(ai.imageryDirection ?? '', code.imageryDirection ?? '', blank),
    brands: pick(ai.brands ?? [], code.brands ?? [], none),
    keyMessages: pick(ai.keyMessages ?? [], code.keyMessages ?? [], none),
    // Shaped, and checkable: the parser leads, and the model fills a blank.
    // A card's "up to 50%" is not the campaign's "extra 20%". Claude's
    // number wins only when the brief itself says "extra 20%".
    percent: supportedExtra ? ai.percent : pick(code.percent, ai.percent, blank),
    code: pick(code.code, ai.code, blank),
    duration: pick(code.duration, ai.duration, blank),
    // A literal keyword match ("no code", "without a code", "automatically in
    // cart") -- the regex parser is authoritative here, not a fact the model
    // ever needs to supply. OR-ing in ai.noCode meant one hallucinated true
    // (confirmed: asserted on a brief that never mentions a code at all)
    // permanently forced every "No code needed" qualifier campaign-wide.
    noCode: code.noCode,
    type: code.type,
  };
}

/** One canonical campaign reading for building AND rendering. */
export function resolveBrief(text: string, html?: string, ai?: AiParse): Brief {
  return merge(readBrief(html || text, '', text), ai, text);
}

export function buildSheet(briefText: string, templateId: string, name?: string,
                           html?: string, ai?: AiParse, plan?: Sheet['plan']): Sheet {
  const t: Template | undefined = templateById(templateId);
  if (!t) throw new Error(`unknown template: ${templateId}`);
  const resolved = resolveBrief(briefText, html, ai);
  // A CDP brief says what it wants in its own form (src/model/cdpBrief.ts):
  // its deliverables replace the sale vocabulary's guesses, and its emails are
  // its sends. Nothing it doesn't state is changed.
  const cdp = t.id === 'cdp_campaigns' ? readCdpBrief(briefText, name) : undefined;
  // A CDP brief's copy written into its emails' sections (cdpBriefEmail): edits.text, by slot.
  const briefTexts: Record<string, string> = {};
  const brief: Brief = cdp?.deliverables.length ? {
    ...resolved,
    name: name || (cdp.brand ? `${cdp.brand} campaign` : resolved.name),
    brands: cdp.brand ? [cdp.brand] : resolved.brands,
    formats: cdp.deliverables.map(d => d.format),
    quantities: Object.fromEntries(cdp.deliverables.map(d => [d.format, d.count])),
    deliverableMessages: cdp.slides.length ? { 'paid-social-story': cdp.slides.map(x => x.headline) } : {},
  } : resolved;
  const emails = cdp?.deliverables.length ? brief.quantities['email-body'] ?? 0 : 0;
  const parsed = emails ? Array.from({ length: emails }, (_, i): Send =>
    ({ id: `E${i + 1}`, date: '', label: emails > 1 ? `Email ${i + 1}` : 'Email', tb: '', sections: [] }))
    : readSends(briefText);
  // The model decides how many sends there are and what each is for; the
  // section stack still comes from the brief's own structure where it has one,
  // because that is a list of parts, not a reading of intent.
  const sends: Send[] = ai?.sends?.length && !emails
    ? ai.sends.map(a => {
        const found = parsed.find(x => x.id === a.id);
        return { id: a.id, date: found?.date ?? '', label: a.label || found?.label || a.id,
          tb: a.tb || found?.tb || '', sections: found?.sections ?? [] };
      })
    : parsed.length ? parsed
    // A brief asking for email without numbering sends still wants an email.
    : [impliedSend(brief.name)];
  const aiById = new Map((ai?.sends ?? []).map(a => [a.id, a]));

  // A real brief numbered two different sends E3 (10/4 Ends Tmr and 10/5 Ends
  // Tdy). Asset ids are derived from the scope, so a typo like that collides
  // two deliverables onto one id -- which React drops one of, and which would
  // land two Figma frames on the same stamp. The ids are made unique and the
  // card says why, rather than one of the two quietly disappearing.
  const twice = new Set(sends.map(s => s.id)
    .filter((id, i, all) => all.indexOf(id) !== i));
  const used = new Set<string>();

  // Only what was asked for. A brief requesting a hero, a banner and email
  // does not want a logo strip and two badging mocks as well -- that was
  // fifteen formats for every campaign whatever it said.
  // An email header is its email's top, so asking for headers is asking for
  // their emails: a brief that lists only "Launch Hero, Sustain Hero…" under
  // Email came back as five headers and no emails. Not the other way round:
  // lifecycle secondaries are emails without a header.
  const listed = plan?.formats?.length ? plan.formats : brief.formats;
  const asked = listed.includes('email-hero') ? [...new Set([...listed, 'email-body'])] : listed;
  const wanted = new Set(asked);
  const building = t.formats.filter(f => wanted.has(f.format));
  // Requested formats absent from the selected board are *custom boards*,
  // never a fourth visual template and never a borrowed campaign composition.
  for (const format of asked.filter(format => !t.formats.some(f => f.format === format))) {
    if (!/^[a-z][a-z0-9-]*$/.test(format)) continue;
    building.push({ format, size: [1200, 900], measured: { assets: 0, sizes: 0 },
      ground: { role: 'custom' }, elements: [], phases: [], basis: 'standard' });
  }

  // A named sale's phases, each with its own offer (src/model/namedSale.ts).
  const phases = brief.type === 'named-sale' ? phasesOf(briefText, brief) : undefined;

  const assets: SheetAsset[] = [];
  for (const f of building) {
    const scopes = scopesFor(f, brief, sends, plan);
    scopes.forEach((s, i) => {
      const made = cdp?.deliverables.length ? cdpCopy(f.format, i, cdp) : copyFor_(f, s.scope, brief, sends, aiById), why = made.because;
      const sentBy = s.scope.send ? sends.find(x => x.id === s.scope.send) : undefined;
      // What this asset is about, for a named sale's phase: its topic, phase,
      // concept, or its send's angle. A category tile keeps its own copy.
      const words = [s.scope.topic, s.scope.phase, s.scope.concept, sentBy && `${sentBy.label} ${sentBy.tb}`].filter(Boolean).join(' ');
      const copy = phases && !s.scope.category ? { ...made.copy, ...namedCopy(words, phases, brief) } : made.copy;
      const because = s.scope.send && twice.has(s.scope.send)
        ? `${why} (the brief gives this number to more than one send)`
        : why;
      const send = s.scope.send ? sends.find(x => x.id === s.scope.send) : undefined;
      // The model reads the imagery direction per send; the keyword scan is
      // the fallback for a brief it did not see.
      const pursuit = send
        ? (aiById.get(send.id)?.pursuit || sendPursuit(send, brief))
        : brief.pursuit;
      // A CPLP tile's picture IS its category, so it keeps the one the board
      // published; everything else spreads across the cluster by index.
      const photo = f.format === 'cplp-tile'
        ? undefined
        : photoFor(pursuit, i).id;
      let id = assetId(f.format, s.scope, 'base');
      let note = '';
      if (used.has(id)) {
        let n = 2;
        while (used.has(`${id}-${n}`)) n++;
        note = ` — the brief numbers more than one send ${s.scope.send}, `
             + `so this one is kept apart as ${id}-${n}`;
        id = `${id}-${n}`;
      }
      used.add(id);

      // A CDP email with copy blocks is built from the design with the most product sections.
      const cdpEmail = cdp?.deliverables.length && f.format === 'email-body' ? cdpEmailFor(cdp.blocks.filter(b => !/^shop\s+all\b/i.test(b.title)).length) : undefined;
      const variant = cdpEmail ?? 'base';
      const cdpDesignId = variant === 'base' ? CDP_DESIGNS.find(d => d.format === 'email-body')?.id ?? '' : variant;
      const built = cdp?.deliverables.length && f.format === 'email-body'
        ? cdpBriefEmail(cdpDesignId, id, { blocks: cdp.blocks, theme: cdp.theme, copy: cdp.copy }) : undefined;
      if (built) Object.assign(briefTexts, built.texts);
      assets.push({
        id,
        format: f.format, size: plan?.customSizes?.[id] ?? f.size,
        custom: t.formats.some(known => known.format === f.format) ? undefined : true,
        scope: s.scope, label: s.label,
        variant,
        // A CDP email's subject and preview: the brief's, else what its design's notes say.
        copy: { ...(t.id === 'cdp_campaigns' && f.format === 'email-body'
            ? cdpNotes(cdpDesignId) : {}),
          ...copy, title: (cdp?.deliverables.length && copy.title) || brief.name, dates: brief.dates },
        media: { ...(photo ? { photo } : {}), brands: brief.brands },
        sections: f.format === 'email-body' ? send?.sections : undefined,
        parts: built?.parts,
        because: because + note,
      });
      // A CDP PLP card's header and subhead (every board's names them so): the brief's headline and line.
      const card = assets[assets.length - 1];
      // (The mocks only: the files asset's words are the desktop card's own -- PlpFiles.tsx -- never a header of its own.)
      if (cdp?.deliverables.length && /^plp-card-(desktop|mobile)$/.test(f.format)) {
        if (card.copy.title) briefTexts[`${id}/header`] = card.copy.title;
        if (card.copy.body) briefTexts[`${id}/subhead`] = card.copy.body;
      }
      // A secondary email: the brief's copy in its block's lines and button.
      if (cdp?.deliverables.length && f.format === 'secondary-email') Object.assign(briefTexts, cdpSecondaryTexts(undefined, id, card.copy));
    });
  }

  const now = new Date().toISOString();
  return {
    v: 10, id: `s${Date.now().toString(36)}`, createdAt: now, updatedAt: now,
    name: name || brief.name || 'Untitled campaign',
    brief: { text: briefText, html, ai }, templateId: t.id, plan, assets,
    edits: Object.keys(briefTexts).length ? { ...EMPTY, text: briefTexts } : EMPTY,
  };
}

export { pursuitOf };

/** Re-derive old saved campaigns once when build/count rules change.
 * Designer edits, identity and manual planning survive; only derived assets are
 * rebuilt. This is what removes reference-board phase duplicates from existing
 * campaigns as well as from newly created ones. */
/** A CDP callout saved before it was the CPLP page (a 1400 x 700 Card Hero on its own): the page's size, from the spec
 *  (cplpPage.ts) -- the canvas is as wide as the asset. */
function cplpSized(s: Sheet): Sheet {
  if (s.templateId !== 'cdp_campaigns') return s;
  const spec = (f: string) => templateById(s.templateId)?.formats.find(x => x.format === f)?.size;
  const stale = (a: Sheet['assets'][number]) => /^cplp-callout(-mobile)?$/.test(a.format) && !a.custom && !!spec(a.format)
    && (a.size[0] !== spec(a.format)![0] || a.size[1] !== spec(a.format)![1]);
  return s.assets.some(stale) ? { ...s, assets: s.assets.map(a => stale(a) ? { ...a, size: spec(a.format)! } : a) } : s;
}

/** A CDP callout's page words (cplpPageWords) its fill never wrote -- a campaign filled before the page had them, or a
 *  callout that missed the fill -- else the LP board's own show ("Cardiff" for the page title); and an About the old
 *  fill left blank (the brief had no About, so desktop and mobile both showed an empty strip). Typed words stay. */
function cplpWords(s: Sheet): Sheet {
  const brand = s.content?.brand;
  if (s.templateId !== 'cdp_campaigns' || !brand) return s;
  const about = cplpAbout(s.content!), text = { ...(s.edits?.text ?? {}) }, fillText = { ...(s.fillText ?? {}) };
  let changed = false;
  for (const a of s.assets) if (/^cplp-callout(-mobile)?$/.test(a.format)) for (const w of cplpPageWords(a.format, brand, about)) {
    const key = `${a.id}/${w.field}`, shown = text[key];
    const unset = shown === undefined, blank = shown === '' && (fillText[key] ?? '') === '' && w.text !== brand;
    if ((unset || blank) && w.text) { text[key] = w.text; fillText[key] = w.text; changed = true; }
  }
  return changed ? { ...s, edits: { ...s.edits, text }, fillText } : s;
}

/** A story frame's link sticker words an earlier first pass wrote from the email's button ("Shop All StretchDown", the closer's)
 *  -- in the frame's copy, or as a text edit no fill record names -- follow the current rule now (storyButton: the brief's words
 *  for the frame, else for its stories, else "Shop Now"). Only words the app could have written stand replaced: those equal to a
 *  button of the campaign (its CTA, its closer's, "Shop All <brand>", or a button the brief or another asset has -- the brief's lines for any part but the story, other assets' saved button words); any other words were typed. */
function storyWords(s: Sheet): Sheet {
  if (s.templateId !== 'cdp_campaigns' || !s.content) return s;
  const stories = s.assets.filter(a => a.format === 'paid-social-story');
  if (!stories.length) return s;
  const norm = (t?: string) => (t ?? '').replace(/^🔗\s*/, '').trim().replace(/\s+/g, ' ').toUpperCase();
  const email = new Set<string>([s.content.cta, s.content.closer?.cta, s.content.brand ? `Shop All ${s.content.brand}` : undefined,
    ...(s.content.copy ?? []).filter(l => l.role === 'cta' && l.for !== 'story').map(l => l.text),
    ...Object.entries(s.edits?.text ?? {}).filter(([k]) => /\/cta(-[\w-]+)?$/.test(k) && !k.startsWith('paid-social-story/')).map(([, v]) => v)].map(norm).filter(Boolean));
  let text = s.edits?.text, aiFit = s.aiFit, changed = false;
  const assets = s.assets.map(a => {
    if (a.format !== 'paid-social-story') return a;
    const key = `${a.id}/cta`, want = storyButton(s.brief.text, s.content!, stories.indexOf(a)), typed = text?.[key];
    let next = a, dropped = false;
    if (typed !== undefined && email.has(norm(typed)) && norm(typed) !== norm(want)) {
      text = { ...text }; delete text[key]; changed = true; dropped = true;
      if (aiFit?.[key]) { aiFit = { ...aiFit }; delete aiFit[key]; }
    }
    const kept = text?.[key] !== undefined;
    if (!kept && (dropped || email.has(norm(a.copy.cta))) && norm(a.copy.cta) !== norm(want)) { next = { ...a, copy: { ...a.copy, cta: want } }; changed = true; }
    return next;
  });
  return changed ? { ...s, assets, edits: { ...s.edits, text: text ?? {} }, aiFit } : s;
}

/** A product's name written as its research notes ("... (Backcountry title); '...' (dynafit.com); '...' (brief)") -- by an
 *  older campaign reading -- is the brief's own name where it is read: the campaign document's, the brief's words kept for
 *  the Copy panel, and any fill still showing the notes. Words typed by hand are never touched (only the notes themselves
 *  are replaced). */
function cleanNames(s: Sheet): Sheet {
  const camp = s.layout?.campaign && cleanCampaignNames(s.layout.campaign), brand = String(camp?.brand?.name ?? s.content?.brand ?? '');
  const content = s.content && { ...s.content, products: titleContentProducts(s.content.products, camp, brand) };
  // What each name was (the notes, the brief's version, Claude's versions of the name a composition wrote): now the title.
  const notes = new Map<string, string>();
  const note = (was: string | undefined, now: string | undefined) => { if (was && now && was !== now) notes.set(was, now); };
  s.layout?.campaign?.products?.forEach((p, i) => note(p.name, camp?.products?.[i]?.name));
  s.content?.products.forEach((p, i) => note(p.name, content?.products[i]?.name));
  const comp = s.layout?.composition;
  for (const blocks of [comp?.blocks, ...Object.values(comp?.emails ?? {}).map(e => e.blocks)])
    for (const b of blocks ?? []) for (const w of [...(b.text?.headline ?? []), ...(((b.text ?? {}) as { name?: unknown[] }).name ?? []) as typeof b.text.headline & object]) {
      const m = typeof w === 'object' && w.from.match(/^p(\d+)\.name$/); if (m) note(w.text, camp?.products?.[+m[1]]?.name);
    }
  if (!notes.size && camp === s.layout?.campaign) return s;
  const fix = (v: string) => notes.get(v) ?? v;
  const map = (o?: Record<string, string>) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fix(v)]));
  return { ...s, content,
    layout: s.layout && { ...s.layout, campaign: camp!, briefText: map(s.layout.briefText) },
    fillText: map(s.fillText),
    edits: s.edits && { ...s.edits, text: map(s.edits.text) ?? s.edits.text },
    aiFit: s.aiFit && Object.fromEntries(Object.entries(s.aiFit).map(([k, v]) => [k, { ...v, from: fix(v.from), text: fix(v.text) }])) };
}

export function migrateSheet(old: Sheet | (Omit<Sheet, 'v'> & { v: number })): Sheet {
  // v9: a parsed headline with no figure no longer replaces the offer.
  // v10: a send's urgency line, and whether the brief writes its body copy.
  if (old.v >= 10) return storyWords(cleanNames(cplpWords(cplpSized(old as Sheet))));
  const next = buildSheet(old.brief.text, old.templateId, old.name,
                          old.brief.html, old.brief.ai, old.plan);
  const variants = new Map(old.assets.map(a => [a.id, a.variant]));
  return { ...next, id: old.id, createdAt: old.createdAt, updatedAt: old.updatedAt,
           edits: old.edits,
           assets: next.assets.map(a => ({ ...a,
             variant: variants.get(a.id) && variants.get(a.id) !== 'base'
               ? variants.get(a.id)! : a.variant })) };
}


/** The sends a sheet actually has, rebuilt from its own assets.
 *
 *  The renderer looks a send up by the id the asset carries, so the two have
 *  to agree on the list. They did not: when Claude read seven sends out of a
 *  brief whose shape `readSends` could not follow, the sheet scoped seven
 *  emails and `compose` -- reading the brief again on its own -- produced one.
 *  Six emails then failed the lookup and fell through to the generic composer.
 *
 *  Reading them off the sheet removes the second opinion. The sheet is the
 *  record of what was decided; nothing downstream should be deciding it again.
 */
export function sendsOf(sheet: Sheet): Send[] {
  const out = new Map<string, Send>();
  const authored = new Map(readSends(sheet.brief.text).map(send => [send.id, send]));
  const ai = new Map((sheet.brief.ai?.sends ?? []).map(send => [send.id, send]));
  for (const a of sheet.assets) {
    const id = a.scope.send;
    if (!id || out.has(id)) continue;
    const fromBrief = authored.get(id);
    out.set(id, { id, date: fromBrief?.date ?? '', label: fromBrief?.label ?? a.label,
                  tb: ai.get(id)?.tb || fromBrief?.tb || '',
                  assetCopy: a.copy,
                  sections: (a.sections?.length ? a.sections : fromBrief?.sections ?? []) as Send['sections'] });
  }
  // email-body carries the section stack; email-hero does not. Prefer whichever
  // asset actually has one.
  for (const a of sheet.assets) {
    const id = a.scope.send;
    if (id && a.sections?.length) out.set(id, { ...out.get(id)!,
      sections: a.sections,
      assetCopy: a.format === 'email-body' ? a.copy : out.get(id)!.assetCopy,
      tb: out.get(id)!.tb });
  }
  return [...out.values()];
}
