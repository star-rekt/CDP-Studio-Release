/** The BuildSheet: every decision about one campaign, in one document.
 *
 *  The renderer, the PNG exporter and the Figma plugin all read this and none
 *  of them decides anything. That is the whole point -- two renderers that
 *  each make their own choices drift, and this repo already documents what
 *  that cost once. They cannot drift if neither is choosing.
 *
 *  It is also what a session saves, what Claude writes over MCP, and what gets
 *  stamped into the Figma document on export so a board can say where it came
 *  from.
 */
import type { Section } from '../model/sections';
import type { Edits } from '../edit/store';
import type { AiParse } from '../ai/types';

export type Scope = {
  topic?: string;     // exact offer/title for this requested instance
  send?: string;      // 'E1'
  category?: string;  // "Men's Apparel"
  concept?: string;   // "Summer's Last Call"
  phase?: string;     // 'Launch' | 'Ends Today'
  instance?: number;  // manual second/third copy of a one-off format
};

/** The named runs of type an asset can carry. A template says which of these
 *  its copy block actually uses; the brief says what they read. */
export type Copy = {
  title?: string;         // named campaign, separate from the offer or phase
  dates?: string;         // exact date range, for formats with room to show it
  subject?: string;
  preview?: string;
  eyebrow?: string;
  lead?: string;        // 'EXTRA' -- the word above the number
  offer?: string;       // '20% OFF'
  markdown?: string;    // 'UP TO 60% OFF' on a stacked lockup
  qualifier?: string;   // 'on 3+ items, no code'
  code?: string;
  cta?: string;
  /** A second button's words, where a design has two side by side (an LP hero). */
  cta2?: string;
  body?: string;
  marquee?: string;
  /** A send's phase as a short urgency line: 'ENDS TODAY', 'ENDS TOMORROW',
   *  else the campaign's duration ('4 DAYS ONLY'). */
  urgency?: string;
  /** The brief itself writes this send's body copy (not the offer line
   *  stood in for it). */
  bodyStated?: boolean;
};

export type SheetAsset = {
  /** Stable and derived, never random: re-building the same sheet reproduces
   *  the same ids, which is what lets a Figma frame stay matched to its asset
   *  after someone renames it. */
  id: string;
  format: string;
  /** A brief-requested type absent from the chosen board's format registry. */
  custom?: true;
  size: [number, number];
  scope: Scope;
  label: string;
  variant: string;              // the chosen design ('base' when the format has one)
  copy: Copy;
  media: { photo?: string; brands?: string[] };
  /** Only email-body carries these; everything else is a single composition. */
  sections?: Section[];
  /** An email built of its template's sections (Named Sale), top to bottom;
   *  unset, it's its design's own. */
  parts?: EmailPart[];
  /** A CDP email's subject band (its subject line and preview over the email) turned off in the Sections panel. */
  subjectOff?: true;
  /** What in the brief decided this, in words. */
  because: string;
};

/** One of an email's sections: a design's section (its index in designs.ts).
 *  Key '' is the email's own design's section, edited under the email's own
 *  id; any other key gives it ids of its own (a section from another design,
 *  or a second copy), so its edits are its own. Off: hidden, kept with its edits. */
export type EmailPart = { design: string; section: number; key: string; off?: true;
  /** Its title bar's words from the brief (a section's header), over the board's. */
  heading?: string;
  /** The brief product a product row is for (its SKU, else its name): set by the fill, kept when it's restyled. */
  product?: string };

export type Sheet = {
  v: 10;
  id: string;
  /** A base file (the CDP templates, every design): read-only. The server won't save over it; a change in the studio
   *  makes a new campaign from it (forkOf: the base it came from). */
  base?: true;
  forkOf?: string;
  /** What each of the campaign's files is (the file reader's), and the fill's picture for a slot (slot id -> file id). */
  reads?: Record<string, FileRead>;
  assign?: Record<string, string>;
  /** The order the feed deals lifestyle photos in: those the fill didn't place first (so the email's hero isn't every social's). */
  photoOrder?: string[];
  /** The brief's copy by role, as read at Create (briefContent.ts): what a design change refills the new design from. */
  content?: import('../model/briefContent').Content;
  /** Which picture goes where, as Claude classified it at Create (server/planCampaign.ts): file ids, checked by the fill. */
  aiPlan?: { email: { header: string; rows: string[][]; grid: boolean }; social: string; story: string[]; lp: string; plp: string; billboard: string };
  /** Lines Claude fitted to their contract (Copy panel): the words before, Claude's, whether it reworded, and whether
   *  the brief's original was put back (then it's never fitted again). */
  aiFit?: Record<string, { from: string; text: string; reworded?: boolean; declined?: boolean; tries?: number;
    /** Written by Claude from the brief (an asset the brief gives no copy of its own): `from` is empty. */
    written?: boolean }>;
  /** Copy the brief supplies that the fill placed in no asset: listed in the Copy panel of the asset it's for (every
   *  asset's, for the whole campaign's), so nothing the brief gave is dropped without anyone seeing it. */
  unplaced?: { text: string; for: string; role: string; part?: string }[];
  createdAt: string;
  updatedAt: string;
  name: string;
  /** The brief as it was given, and as it was read.
   *
   *  `html` is kept because brief.ts reads an author's own bold labels in
   *  preference to any pattern, and a paste that keeps its markup has already
   *  said which line is a label. `ai` is Claude's reading, kept so that
   *  switching template does not mean paying for the parse again. */
  brief: { text: string; html?: string; ai?: AiParse };
  templateId: string;
  /** What to build, when it differs from what the brief asked for.
   *
   *  A brief states its deliverables and the studio builds those. A designer
   *  then wants a second social concept, or three emails where the brief named
   *  one, and that is an ordinary request rather than a reason to edit the
   *  brief. Absent means 'whatever the brief asked for'. */
  plan?: { formats?: string[]; sends?: number; concepts?: number;
           /** Manual adds/removals by deliverable, independent of the board. */
           quantities?: Record<string, number>;
           customSizes?: Record<string, [number, number]>;
           /** Phases the designer set by hand, overriding the brief's. */
           phases?: string[] };
  /** Assets the designer confirmed in Build, each with what it
   *  was confirmed as -- a change since then asks for it again. */
  confirmed?: Record<string, string>;
  /** The brief's own files in the media library, by id: what its Wrike attachments, zips,
   *  dropped files and catalogue SKUs added. The studio feeds them into the slots (edit/feed.ts). */
  media?: string[];
  assets: SheetAsset[];
  edits: Edits;
};

const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** `email-hero/e1/base`, `hero-desktop/all/ends-today/base`.
 *  A segment that would be empty is dropped rather than left as '//' -- the
 *  id ends up in Figma as the frame's identity and in filenames on export. */
export const assetId = (format: string, scope: Scope, variant: string) =>
  [format,
   scope.send ?? scope.category ?? scope.concept ?? scope.topic ?? 'all',
   scope.phase,
   scope.instance ? `v${scope.instance}` : undefined,
   variant]
    .filter((x): x is string => !!x && !!slug(x))
    .map(slug)
    .join('/');

/** What one of the brief's files is, as Claude read it (server/understand.ts). */
export type FileKind = 'lifestyle' | 'product' | 'logo' | 'finished' | 'reference' | 'texture';
export type FileRead = { id: string; kind: FileKind; product?: string; variant?: string; tone?: 'white' | 'black' | 'colour';
  bakedText?: boolean; orientation?: 'portrait' | 'landscape' | 'square'; about?: string };
