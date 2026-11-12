# CDP Campaigns — template notes

Backcountry brand campaigns (CDP). Unlike Bump, Flash and Named Sale, where the brief picks one
template, a CDP board carries **several designs per asset type** in one file: the designs are
the template's options, not separate templates. Dev server only for now; being compiled in the
template lab (`template-lab/work/<frame>--<node>`). A gif lab (`SAC_Sale_Template_Automation/gif-lab/`,
outside git; its engine is in `server/gif/`) packages with this template and is to join the brief build later.

## Where it lives
CDP Studio is **its own app and repo** (since 2026-11-10), `~/BC-Workspaces/CDP-Studio`, branch
`main`, with the app at the root. It was split from SAC's `cdp-campaigns` branch with its history;
the SAC repo is the local remote `sac`, fetch only (push is disabled), for cherry-picking SAC
features. It ships on its own and bundles nothing from SAC.
- **Run:** `cd ~/BC-Workspaces/CDP-Studio && npm run dev` → http://localhost:5188 (connector :5189,
  the defaults now, so it runs beside the SAC app on :5178).
- **Its own copies:** `public/photos`, `data/figma-gallery`, `data/figma-logos` and `.env` (the Figma
  token) are real files now, not links into SAC. All are git-ignored.
- **Templates:** still made in SAC's template lab, pointed here:
  `SAC_STUDIO_SRC=~/BC-Workspaces/CDP-Studio ./run.sh`.
- **The old worktree** is kept at `~/BC-Workspaces/CDP-Studio.worktree-old` until this repo is
  trusted; then `git -C ~/BC-Workspaces/SAC_Sale_Template_Automation worktree remove
  ~/BC-Workspaces/CDP-Studio.worktree-old`.

## In the app (Phase 1, 2026-11-03)
- **Template `cdp_campaigns`** (`src/templates/specs/cdp_campaigns.ts`): Bump 2's vocabulary for
  the formats the boards don't have (as Named Sale), plus **its own formats**: `lp-desktop`,
  `lp-mobile`, `plp-card-desktop`, `plp-card-mobile` and `paid-social-story`, each at its board
  size. These come from a new spec field, `own`, which no other template uses. Its board record is in
  `src/data/references.json` (no measured assets, type `cdp`).
- **Frames:** `src/render/templates/cdp-campaigns/` (`designs.ts`, `components.ts`, `frames/`,
  router `Cdp.tsx`), 27 designs (26 on 2026-11-03, L.L.Bean's MDF Template 2 on 2026-11-11); images in `public/figma-assets/cdp-campaigns/` (62 MB), 50 marks
  `cdp-campaigns-*`. Routed by one line in `src/render/One.tsx`; designs offered in Build via
  `EMAIL_VARIANTS` / `SITE_VARIANTS` (`src/templates/variants.ts`). Emails are whole designs for
  now (modules: Phase 2).
- **Integrated** by the lab: `node integrate.mjs --template cdp-campaigns --formats cdp-formats.json <every project in cdp-formats.json>`,
  with `SAC_STUDIO_SRC=~/BC-Workspaces/CDP-Studio`. It clears and rewrites every frame, so it's
  always given the whole list (in zsh, split it into words: a single string fails after the clear) (`../template-lab.md`).
- **Checked:** a campaign with every design (26 assets, `data/sessions/cdptest01.json`) exported as
  PNGs and compared with the lab's own render of each frame:
  - 22 of 26 match at 96–99.9%;
  - the 4×5 and 9×16 feeds and Cardiff Story 2 match at 90–93%, as they score in the lab;
  - four emails are 2–5 px wider in the lab's render (content past the frame) and match at
    97–99.8% over the 1200 width.

  The gap to the board on the Cardiff socials (a texture's blend and halftone) is the lab's, not
  the integration's.
- **Pending:** the Rossignol desktop card (`2:277`) still renders without its photo: its roles are
  fixed (`"edited": true`), and it needs a **Run again** in the lab, then a re-integration.

## Boards
| Board | Figma file | Brand, campaign |
|---|---|---|
| BC26_0377 | `DsjO8k1F6V8TlVRlTOPYpp` | Picture Organic, "Winter Is Better Shared" |
| BC26_0394 | `xNPucrwuCtBb08EGnj9oyZ` | Rossignol FW26-27 ski and snow, "For Every Turn" |
| BC26_0400 | `ZZKkrRsq0jB9BuKC2Kcxvg` | Patagonia, "We've Got This Down" |
| BC26_0340 | `uDK5kAghrXa082GSvIV3PB` | POC: Goggles email, Arcus helmet email |
| BC26_0345 | `JuqhP9UV4cA983FTRftsiG` | Cardiff Snowcraft, "The HAWK Has Landed" |
| (MDF_Template_2) | `ZkUaL04Ik11hHEraogDiqH` | L.L.Bean, "Fall lives here: new arrivals" (added 2026-11-11) |

## Asset types, by bucket
Every frame the lab has compiled (2026-11-03), by bucket, then by design. Score is the lab's
match to the board (target 98%).

### Email (1200 wide)
Every email has the same frame: subject line and preview text above it, Backcountry header and
nav, the campaign body, footer. The body is what differs: these are the designs.

| Design | Board | Frame | Node | Height | Score | Body |
|---|---|---|---|---|---|---|
| MDF Template 1 | Picture | MDF_Template_1 | `1:5327` | 3718 | 99.38% | Hero photo with the brand logo, body copy, Shop Now, 2 × 3 product grid, Shop All. |
| MDF Template 1 | Patagonia | MDF_Template_1 | `1:10070` | 8774 | 97.67% | The same design, longer (48 images): more product rows. |
| MDF Template 2 | Rossignol | MDF_Template_2 | `2:9769` | 5619 | 92.20% | The second MDF design. |
| MDF Template 2 | L.L.Bean | MDF_Template_2 | `1:898` | 11101 | 99.37% | "Fall lives here": nav (Men's, Women's, Sale), hero, Fall New Arrivals, five products each with copy and Shop Now, More New Arrivals grid, Shop All (11 photos). Design 7. |
| BC Basic Email | Cardiff | BC_Basic_Email_Template | `2094:5656` | 5799 | 94.51% | Product launch: "Sender Name / SL" above, product story. |
| Product launch, goggles | POC | Goggles email - SKUs TBC | `2015:14558` | 7573 | 97.78% | 24 images; a goggle carousel (the gif lab's `goggles-carousel` fixture). |
| Product launch, hero style | POC | Arcus helmet email - hero style is the new Arcus helmet, SKUs TBC | `2001:4135` | 6590 | 78.55% | "DROP ALERT"; uses Bright Topic. Low score: to look at. |

### Landing pages (LP)
Desktop and mobile LPs use **one fixed template**. The only thing a campaign changes is the **LP
image**, with the brand logo centred on it. Everything else (site header, filters, product grid,
footer, T&Cs) stays as the board draws it.

| Board | Frame | Node | Size | Score |
|---|---|---|---|---|
| Picture | Desktop | `1:4554` | 1280 × 5528 | 98.56% |
| Cardiff | Desktop | `2094:4458` | 1280 × 6625 | 98.32% |
| Cardiff | Mobile | `2094:4089` | 360 × 7042 | 96.91% (has a carousel) |

### PLP card
The listing page's brand card: photo; logo, headline, subhead, Shop Now.

| Board | Frame | Node | Size | Score |
|---|---|---|---|---|
| Picture | BC_PLP Card Desktop | `1:4466` | 1757 × 657 | 99.66% |
| Picture | BC_PLP Card Mobile | `1:4481` | 879 × 1314 | 99.37% |
| Rossignol | BC_PLP Card Desktop | `2:277` | 1757 × 657 | 57.26% (photo dropped, see Integration checks) |
| Rossignol | BC_PLP Card Mobile | `2:322` | 879 × 1314 | 99.36% |

### Paid social: stories (1080 × 1920, with Instagram's story chrome)
Three-frame sequences. Reference only since 2026-11-11: socials are drawn by the five layouts (see History).

| Board | Frame | Node | Score | Copy |
|---|---|---|---|---|
| Picture | Story_1 | `24:4103` | 99.61% | "All-new from" + logo, "Winter is better shared", Shop Now sticker |
| Picture | Story_2 | `24:4115` | 99.57% | "Organic gear for shared adventures" |
| Picture | Story_3 | `24:4124` | 99.66% | "Explore the latest from Picture Organic", Shop Now |
| Rossignol | Story 1_1 | `2:635` | 87.95% | "Perfect your agility across every terrain", "For Every Turn", "GRIP, FLOAT, GO" |
| Rossignol | Story 1_1 (another version) | `122:1902` | 88.93% | "Now Available At", "For Every Turn", "GRIP, FLOAT, GO" |
| Rossignol | Story 1_2 | `29:19499` | 99.76% | "Find your flow with our new faves from Rossignol" |
| Rossignol | Story 1_3 | `2:615` | 99.54% | "Explore more on Rossignol skis and boots", Shop Now |
| Cardiff | Story 1 | `2094:5644` | 98.17% | "All-mountain freeride, built to charge", "The HAWK Has Landed" |
| Cardiff | Story 2 | `2094:5615` | 91.50% | Spec callouts (ENDUROedge, AMERIcore, HALF camber) |
| Cardiff | Story 3 | `2094:5600` | 99.84% | "Now available" |

### Paid social: feed ads
| Board | Frame | Node | Size | Score |
|---|---|---|---|---|
| Cardiff | Paid Social 1x1 | `2094:5943` | 1080 × 1080 | 95.59% |
| Cardiff | Paid Social 4x5 | `2094:5964` | 1080 × 1350 | 92.40% |
| Cardiff | Paid Social 9x16 | `2094:5988` | 1080 × 1920 | 88.11% |

## GIFs
Most GIFs are in the emails (your list, 2026-11-03): Cardiff's BC Basic Email, POC's Arcus
and Goggles emails, Patagonia's and Picture's MDF Template 1. Socials are images, GIFs or video.
In Figma a GIF is drawn as **its frames stacked at one position**: BC Basic's Hero holds
"Hero_Full Price - 1" to "- 5" at the same place; the Goggles email has two frames overlapping
at y 907; the Arcus email two Heroes. Figma's API exports each frame as a still.

## Integration checks
Before a frame is integrated, its photo slots must be there. No lab code change for these (your
call, 2026-11-03): the frame's `code/roles.json` is corrected instead, with `"edited": true` so a
regenerate keeps it.
- **Rossignol BC_PLP Card Desktop (`2:277`):** the photo ("BC_PLP Card Image", `24:17105`) came
  out as `role: "remove"`. The lab's Named Sale rule for a cut-out over the copy
  (`codegen.mjs`) takes out a PNG covering at least half the frame and stacked above text. This
  photo is 50.03% of the card and sits beside the copy, not over it. Picture Organic's card is
  878 px wide (49.9%), so it stayed a photo, and the mobile cards are below the line too. At
  integration it must be `role: "photo"` (a swappable slot, as on the other cards), not removed.
- **Under 90%:** Rossignol's desktop card (above), the Arcus helmet email (78.55%), Rossignol's
  Story 1_1 (both versions, ~88%) and Cardiff's 9x16 (88.11%): to look at before integrating.

## Fonts
Flama, Flama Condensed, Aktiv Grotesk, Tiempos Headline and Bright Topic: all in the app and the
lab since 2026-11-03 (`../studio-log.md`, Org fonts). Open:
- **Flama 625** (Patagonia's and POC's emails) is between Basic (600) and Medium (650): which
  cut Figma means is unknown.
- **Flama 700** is used, but which style Figma gives 700 is a guess (Semibold).
- **Dosis 500** (the stories' Shop Now sticker) isn't among the app's fonts.
- **Figma export:** the plugin needs Flama's style names first (550 → Book, not Semibold).

## Build plan and catalog coverage (2026-11-11)
Every asset type in `CDP Asset Catalog (Aug–Nov 2026).md` (28 briefs), and where it's built.
CDP Studio holds **unique building blocks**, not one frame per campaign: the lab frames reviewed on
2026-11-11 were mostly the same few layouts with different words and photos.

**Order:** 1 Emails as sections · 2 CPLP, HP Card and A+ as ContentStack modules · 3 Social layouts
· 4 One-off lab frames · 5 Outputs. Status: ✅ done · 1–5 the phase · — outside the studio.

**Across the phases**
- **GIF placements are templated:** a section or module says which of its picture slots can be a GIF
  (an email hero, a header's product), rather than any slot anywhere.
- **Product cut-outs:** a slot can be a cut-out (a product as the second or third element on a hero or
  section). Catalogue pictures (on white) are keyed out on this machine as they're placed
  (`src/gif/key.ts`); photographs wait for the on-device background model.
- **Meta safe zones:** social text and logos stay inside the Template for Brands bases' guides
  (9x16: 285 top, 297 bottom, 105 each side, of 1080 × 1920; the Backcountry stacked logo at bottom
  centre on 1x1 and 4x5). Instagram's own UI isn't drawn at all.

| Catalog asset (briefs) | Variants and notes | Phase |
|---|---|---|
| **Email** (28) | Primary | 1: sections (2 navs, 5 heroes incl. text-only, copy block, 4 product blocks, product grid, promo banner, 2 footers) |
| | Secondary email (Gearhead Picks) | 1: 2 secondary layouts, also as sections |
| | Paid dedicated (FORM: hero with logo, comparison chart, offer image) | 1: sections |
| | Two sends under one brief | ✅ counted from the brief |
| | Video-led hero (GORE-TEX, Columbia) | 1: GIF-capable hero slot (email can't play video) |
| | Theme emails (New Arrivals, Bestsellers, Gearhead Picks, New Gear) | 1: text-only hero section, badge optional |
| | Product round-up; system graphic (PEARL "1-2-3"); pairing story | 1: hero + product blocks / graphic section + grid |
| | Copy: subject, preview, button, hero headline/sub/body, intro, mandated copy | ✅ read from the brief; 1: into the sections' text |
| **CPLP** (~24) | Full brand page with modules | 2: module stack, responsive (one content, desktop and mobile) |
| | Hero only, boosted styles; hero 3x1 (min 1440×480); looping video hero 4x3 | 2: Card Hero (Left/Right/Centred, text style, size, colour), Hero Overlay; video in the hero |
| | Modules: Brand Billboard, Callout Full-width Left/Right, Collection 1, Social Widget | 2: Callouts = Card Hero Left/Right; Collection = Curated Collection; Billboard = the full-width hero (the older, fixed one) with the brand logo centred |
| | Category tiles 1x1 (min 1440×1440), order matters | 2: Grid of Cards |
| | Brand intro / About, featured product, product grid, viz nav, text links, footer | 2: Expanding Text, Product List/Grid, Anchor Nav |
| | "No tiles" rules-page version | — site configuration |
| **PLP Card** (~23) | Content Stack card; grid ad; one per gender | ✅ designs (desktop, mobile); ✅ per-gender counts |
| | Category targeting, start/end flight | ✅ read; 5: carried on the asset and its export |
| **IG Story** (~20) | 3 frames, 4 on TNF; link sticker; 9:16 | ✅ slide count and lines read; 3: 5 story layouts in the safe zone, sticker placed |
| | Vendor 4:5 art to 9:16 | 3: reframed (auto-frame) |
| **HP Card** (14) | 1x full width, 2x, 3x; 2x1 hero still card | 2: Grid and Card modules |
| **Brand Billboard** (14) | WHERE option and CPLP module | 2: full-width hero, brand logo centred (the user, 2026-11-11) |
| **PDP A+ Content** (6) | Several per brief (TNF men's and women's) | 2: A+ modules (the A+ Layout v2 page: hero, product row, icon grid, image gallery, feature story, brand story, attribute grid) |
| **Video** (3) | Columbia, GORE-TEX, GTX | ✅ socials take a video; CPLP video hero in 2; the rest routes to creative (—) |
| **Brand logo** | 320×150 PNG, transparent, white and black | 4: export preset from the library's logo |
| **Flyouts** (Men, Women) | | 4: 1 flyout layout (lab) |
| **GT, Text Banner, HR banners** | | 4: CDP-look GT and Text Banner, desktop and mobile (lab), replacing Bump 2's |
| **Narvar** (desktop 312×520, mobile 360×280) | | 4: lab frames from Template for Brands |
| **Badge Curation**, curated GTX PLP | | — merchandising and rules pages |
| **Paid Social** (1 lifestyle + copy, logo visible) | Feed 1x1, 4x5, 9x16 | 3: the same layouts at feed sizes |
| **Social x3, Reels :15, YouTube 16:9** | Columbia | ✅ video on socials; reels and YouTube to creative (—) |
| **Organic Social Pitchbacks** | Slide-by-slide copy | ✅ read as story slide lines |
| **Rules pages, PLC, planogram, LP properties, search terms** | | — site build (Mark Ops) |
| **SKU verification, SKUs for email** | | ✅ SKUs read and fetched from the catalogue |
| **Copy doc (page, email, banner, social)** | | 5: exported from the campaign |
| **File naming** | Promo IDs `YearMonth_Campaign_Placement_Asset`; CPLP module names as the Site Assets task | 5: export names |

## History
Newest first.
- **2026-11-12 (branch `cdp-email-sections`), product row styles 4 and 5.** Style 4 (design 4's Ciasma row): its top
  photo was drawn turned -7.42 degrees over its gradient panel; now straight, filling the panel with a 24px border of
  the panel showing (lab: `roles.dictionary.json` cdp.overrides `set` on 2036:2604 -- rotation and turn 0, 90/2483,
  1020x664 -- a new per-layer `set` in codegen; the panel is then a movable card, `headers/card`). Style 5 (design 4's
  Tarsal row) is taken out: not offered in the Sections panel, and design 4's own email draws its second product as a
  second Style 4 row (`RETIRED` in `sections.ts`).
- **2026-11-12 (branch `cdp-email-sections`), featured SKUs taken in and shown.** Columbia's Featured SKUs
  (COLZDPT-BLA-M, COLZDPS-POPRED-M, COLZDS9-DARSTO-XS) came in as one: the SKU reader wanted a digit in the style code
  (RAPMR03) and a size of two or more characters, so the all-letter codes with a one-letter size were dropped and only
  COLZDS9's pictures were downloaded. Now an all-letter style code counts when its colour and size follow it, and a
  size may be one character. And the list is used: the brief's Featured SKUs for the email (`featured`, the field
  alone, not the comments) make a product grid after the product rows and before the closer -- the design's own grid,
  else design 7's (a header and a button) -- its pictures the SKUs' catalogue shots, one SKU after another; its button
  Shop Now when the email has its own Shop All.
- **2026-11-12 (branch `cdp-email-sections`), product rows, product grids, sections.** The lab labelled design 2's and
  design 7's product rows "sections" and three picture grids "product feeds", so the Sections panel showed two
  overlapping lists (Product feed, 7 styles; Section, 14) and a row could only restyle within its label. One rule now
  (`sections.ts`): a **product row** is a picture, a 60-90 title, a sentence under it and a button, however labelled (13
  styles: design 2's three, design 4's two, Arcus's "Build the foundation", design 6's two, design 7's five); a
  **product grid** is three or more pictures that aren't a row (design 1's, Arcus's, design 7's "More New Arrivals"); the
  rest keep their kind (5 Section styles: Product with arrows, Up To, Shop All POC, ALL NEW FROM, SHOP THE Arcus
  HELMET). The panel groups and restyles by it, and names a row by its title as it reads now. The fill uses the same
  rule: Create's design choice counts product rows; each takes one brief product; a grid takes the products' own shots
  across its pictures, one product after another (before, a grid took one product's name).
- **2026-11-12 (branch `cdp-email-sections`), an LP's hero filled under its headline.** Columbia's LP desktop (Design 2,
  the HAWK board) kept only its headline: the line under it and its paragraph named Cardiff, so the fill emptied them
  with nothing of the brief's put in (the subhead rule wanted a layer named "subhead"; a paragraph took only an About).
  Now, read by size: the line under the headline (not a bare brand name) takes the brief's subhead, and a paragraph the
  brief's About, else its intro, else its first product's body, cut to whole sentences that fit. In the Sections
  panel, a style with no words of its own (design 1's and design 5's product grids) says "pictures only".
- **2026-11-12 (branch `cdp-email-sections`), a restyled section keeps its copy.** Each section style names its words
  for its own layers, so restyling a section in the Sections panel showed the new style's template words and dropped
  the brief's. Now what was written into the old style (filled or typed) goes to the new one by what it is -- lines
  largest first (title to title, line to line), buttons to buttons; the old style's own words never travel. A product
  row whose product the brief describes takes the brief's line, else its body cut to a sentence that fits, for any line
  still the new style's own (`Sections.tsx`, the session's `content`). Also: a brief product with no tagline gets its
  body as its line in the fill (`cdpBriefEmail`), never the board's line left under it (Columbia's jackets showed
  Rossignol's "Spirited and sporty…").
- **2026-11-12 (branch `cdp-email-sections`), buttons hold a few words.** Rossignol's brief gives "Button copy:
  Discover Rossignol's new range." (the email's). The fill's 18-character button guard only kept it from writing the
  line; the brief reader had already put it on every asset, so story pills read "🔗 DISCOVER ROSSIGNOL'S NEW RANGE.".
  Now a button line over 18 characters is replaced by Shop Now on every asset (the note says why). The social and
  story button had no text contract -- the Copy panel measured it as a wrapping block (about 64 characters) against its
  own long default -- and now carries one measured against the pill (one line, its font, its width).
- **2026-11-12 (branch `cdp-email-sections`), a design change refills the email from the brief.** Switching an email's
  design re-ran the old size-ranked copy (`cdpBriefEmail` alone), so design 2 kept Patagonia's three product rows and
  borrowed product rows from another design. Now the Design menu refills that one email through the brief's own fill
  (`cdpFill(..., { asset, design })`): the brand, each product's name and line in its own row, product buttons, the
  closer, another brand's words replaced, product pictures assigned. The brief's read copy is kept on the session
  (`sheet.content`) at Create; an older session reads it again (the cached read). What was typed for the old design is
  kept for it. A product row is now also a section drawn as one (`isProductRow`: a picture, a 60-90 title, a sentence
  under it, a button -- design 2's and design 7's rows), and the Sections panel names a row by its title as it reads now.
- **2026-11-12 (branch `cdp-email-sections`), a photo's card is a part of its own.** Design 2's hero product sits on a
  white card with a soft gradient (its drop shadow, `29:3286`), drawn as fixed board art: moving or resizing the photo
  left a white block nothing could select. Codegen (`template-lab/codegen.mjs`, CDP rule): a plain rectangle drawn just
  under a photo slot and framing it (each margin within a quarter of the card) is a movable part (`<photo>/card`,
  `CdpMove`): selected, dragged and sized like a button; the panel calls it Card. Also picks up design 4's four
  gradient panels under its goggle photos.
- **2026-11-12 (branch `cdp-email-sections`), Remove background is only a switch; zoom goes below 0.** Nothing is cut
  out by itself any more: a picture chosen for a cut-out slot (library grid, upload, or the slot's own swap) goes in as
  it is, and the panel's Remove background (now also in the library panel for cut-out layers) cuts it when pressed. The
  Zoom slider reads 0 at the design's fit and runs -0.75 to +2 (scroll too): below 0 the picture shrinks inside its
  frame, Pan places it there, copy-follow measures the same, and the frame keeps the board's ground (the grey card)
  behind it rather than going white.
- **2026-11-12 (branch `cdp-email-sections`), a slot keeps its own ground.** Rossignol's product cards had their grey
  gradient baked into the picture with the board's skis: any product put in (fill or swap) replaced the card too and
  the section went white. A whole product now sits on the slot's own ground -- the board's picture sampled down its
  left edge, top to bottom, painted behind it -- and an uncut packshot is multiplied onto it (its studio white melts
  into the card; a cut-out is drawn as is). Rossignol: the three cards grey again; a packshot on its own grey studio
  backdrop (Soul 102's) still shows a faint box until Remove background.
- **2026-11-12 (branch `cdp-email-sections`), picture editing: swaps, Remove background, rotation.**
  - A product shot swapped into a picture (library kind product, or tagged `product` -- Create tags what the reader
    saw as a packshot) goes in whole, in the room the section's words leave (the measured band), so tall skis under a
    centred name stand clear of it; a photo fills the slot, smart placement only where its section has a copy block
    (it re-framed a product section's picture under the designer's hand).
  - Remove background shows the whole cut-out fitted in its slot (`Pic.whole`), crop reset -- it kept the photo's
    zoomed crop and showed mostly emptied background. A whole picture still zooms, pans (and drags) by hand.
  - Rotate in the picture panel, beside Zoom and Pan (the `/rot` edit logos already had); the picture turns in its
    frame. (Asked for on the Figma-model editor, lost when that was reverted.)
  Checked in Studio on Rossignol's Soul 102: a ski shot swapped in sits whole between the name and Shop Now (0 lines
  over it), Rotate present, Remove background keeps it whole and clear.
- **2026-11-12 (branch `cdp-email-sections`), first real brief (Rossignol): fixes.**
  - Product pictures: numbers count in a product's name ("Soul 92 W" isn't "Soul 102"; tokens under 3 letters were
    dropped), every word must match (else the closest, said), a file the reader names exactly scores highest, and
    product shots always come before photos, the brief's own before the catalogue's, a main shot before its angles
    (an angle that matches brings its main view). Rossignol's Soul sections had both taken one action photo.
  - Remove background is the user's call: nothing is cut out automatically (a lifestyle hero in a board's cut-out
    slot was cut out of its photo). Picture's and the GIF panel's Remove background both use BiRefNet.
  - Lifestyle photos spread: each placement the fill makes takes one not yet used; the feed deals the rest in an
    order the fill gives (unplaced first, then the placed latest-first, the email's hero last), each shared set (a
    paid set's three sizes) one turn, counted among the assets the fill didn't place. Rossignol: email hero, LP pair,
    PLP pair, paid set and the stories on different photos until the six ran out; no social repeats the email hero.
  - Video: intake keeps MP4, MOV and WebM (zipped too) in the media library as a `video` (the library dropped them:
    it only took stored PNG/JPEG); a social's Video slot lists them under From the brief. Not looked at by the reader.
  - Create runs once at a time (a second press while it works does nothing).
- **2026-11-12 (branch `cdp-email-sections`), background remover: BiRefNet lite, on this machine.** The colour keyer
  (gif/key.ts) flooded out whatever matched the backdrop -- the white of VALLON's white glasses -- and stepped its
  edges. Products are now cut out by BiRefNet lite (MIT; half precision, 115 MB; ONNX Runtime and sharp in the
  studio's server, `server/cutout.ts`): found by what the subject is, a soft real edge, worked at up to 2400 px,
  cropped to the product with a margin. Checked on VALLON's Heron Glacier (side shield whole; the keyer speckled
  it), the aviators (no pink fringe), the Vizion boot, and Rossignol's 5000 px Soul skis (the keyer couldn't cut them).
  - Not bundled: the model is fetched once as a step of setting up (desktop/setup.html step 4, with progress; in
    development `npm run model:cutout`), pinned to one revision and checked against its SHA-256, kept in the data
    folder (`server/cutoutModel.ts`); app updates don't fetch it again.
  - Each cut-out is kept by its source (`/api/cutout`, data/cutouts.json): made once, ever (8-12 s on the CPU the
    first time, instant after). Until the model is in, the page cuts by colour as before, not kept.
  - A product shot the fill puts in a photo slot is cut out too (it sat on its studio grey).
  - Desktop: the two native modules ship in the app, unpacked from the archive (electron-builder `asarUnpack`), found
    through SAC_STUDIO_NATIVE; missing, cut-outs fall back to colour. Not yet tried in a packaged build; a Windows
    package needs sharp's Windows binaries installed when it's built.
- **2026-11-12 (branch `cdp-email-sections`), intake: the brief decides the edits.** Creating a CDP campaign now
  reads the brief's copy once (`/ai/content`, cached per brief, `checkContent` keeps only the brief's own words; the
  label reader if Claude can't be reached), reads what each file is (`/ai/understand`, cached per file: lifestyle,
  product and which, logo, finished, reference, texture), finds the brand's logo when the brief has none (the Figma
  vendor logo library, white and dark; else the brand's name as a wordmark, said), then fills the campaign by rules
  (`src/sheet/cdpFill.ts`), written as its own copy, section texts and picture choices (`Sheet.reads`, `Sheet.assign`):
  - email: the design whose product sections ask for no more pictures than each product has shots (VALLON's one shot
    each -> design 6, not POC's three-picture sections); products into product sections by place, a button's label a
    button's (never a product's copy: `isButtonField`), the product's CTA or Shop Now; Shop All <brand>; another
    brand's name in campaign copy replaced; the email's copy line takes the brief's intro, keeps the brand's own board
    words, or is turned off;
  - PLP cards and LPs from the frame's own slot map and layout (drawn layers only): an LP's hero block (its large
    pictures' band) takes the headline and line, a PLP card all its words; a line that is only another brand's name
    becomes the brief's, another brand's product line is emptied, a paragraph about it takes the brief's About; a
    desktop and its mobile show one lifestyle photo in their hero picture (largest, topmost);
  - buttons take the brief's call to action only when it fits one (18 characters), else Shop Now, said;
  - pictures: a product section's own product shots (SKU, else name), a hero or banner a lifestyle photo; finished
    creatives, references and textures go in no slot (the feed skips them); a product shot is shown whole in the room
    its words leave (the measured band, back in Picture), in any slot the fill puts it.
  Checked on VALLON and Rossignol (scripts/fill-test.mts, saved readings, sessions filltest-vallon / filltest-rossignol).
- **2026-11-12 (branch `cdp-email-sections`), the CDP base file: read-only, a change makes a campaign.** Every CDP
  design in one campaign (`scripts/review-session.mts` -> `data/sessions/cdp-base.json`, `base: true`). The server
  refuses to save over or delete a base file (409). In the studio the first change made by hand -- a click or key just
  before it, never smart placement settling by itself -- copies the base into a new campaign with that change
  (`forkOf: 'cdp-base'`, named with the date and time) and opens it; the base is never autosaved, and export and
  Review with AI read it as it is on disk. Its header says "Base file, read-only". Checked: a save to it is refused;
  viewing the HP card and socials made no copy; a drag on a social button made one, with the move, and left the
  base byte-identical.
- **2026-11-12 (branch `cdp-email-sections`), paid social: one content, placed per size.** The set's three sizes share
  their first render and design choice (layout, words, picture and logo chosen, look) under `paid/...`, but a move, a
  size, a turn, a photo's crop and smart placement's own are each size's (`src/edit/placeLens.tsx`, over each paid
  size in Social.tsx and over Studio's panel when a paid size is edited). Moving the 1x1's button moved it there only:
  the 4x5 and 9x16 stayed put.
- **2026-11-12 (branch `cdp-email-sections`), copy follows the photo in email sections, LP logos, social buttons.**
  - Follow (copy re-placed round the subject as a photo is cropped by hand) did nothing in an email's sections: each
    line's edges are measured from the whole email (`alignShifts` edges, its `.sheet`), but autoPlace placed them from
    the photo's section (`.band`), so copy in a lower section landed far below itself and never met the subject.
    Placed from the lines' own canvas now (`autoPlace.tsx`). Email 3's "Ski n Snow on sale": zoomed 2.5x and panned
    so the skier sits under the copy, the copy (offer, mark, button as one) moved clear; it didn't before.
  - Social (and any) buttons whose words fill the pill: a press on the words that drags past 4 px moves and selects the
    whole button; a click still edits the words. A selected label inside a button offers "Select the whole button".
  - LP desktop and mobile: the Cardiff tree mark (loose vectors) is one logo slot, as email 3's: codegen's vector-logo
    rule takes, where a board has no listed hero, its first top-level row with a large photo. Renders unchanged.
- **2026-11-12 (branch `cdp-email-sections`), buttons movable everywhere, email 3's hero, SAC templates hidden.**
  - Start screen offers CDP Campaigns only: the four SAC templates stay registered (CDP borrows their formats) with
    `exposed: false`.
  - Buttons: `CdpMove` (a button's pill, label and arrow as one) was a zero-size wrapper over layers that take no
    clicks, so nothing but its label could be pressed. It now measures what it draws (not its frame's empty box or
    ground) and lays a hit area under the words: a press on the pill or arrow selects the button (panel: Button --
    Size, Position), drags it, scales it about its centre; the words stay editable. In-flow buttons of the coded
    formats (CPLP callouts and cards, text banners, GT) use `CdpButton`, the same in flow. The lab's codegen makes
    a call to action drawn as words with shapes ("SHOP NOW" + underline + arrow) a button (Rossignol 3, L.L.Bean 5,
    LP desktop, a secondary); PLP card design 2's hand-edited roles gain its Button. Checked on all 51 review
    assets: every campaign call to action is a movable button but one text-only link ("Shop Tahoe Sun Hoodie",
    editable as text); the store's own links (Summit Club, Gearhead, LP site header) stay fixed. In Studio: a
    press on design 6's SHOP NOW arrow selected the button and a drag saved its move.
  - Email 3 (basic template): its hero is drawn four times stacked ("Hero_Full Price - 1..5"); codegen keeps the top
    one and takes out the alternates (every pick landed on a hidden copy). Its Cardiff tree mark, seven loose
    vectors, is one logo slot (Figma's SVG of the group, swappable). Render unchanged (0.43% of pixels: text edges
    no longer drawn four times).
- **2026-11-12 (branch `cdp-email-sections`), review fixes: HP card copy, swatches, Arcus hero, editability.**
  One review campaign replaces every old session (`scripts/review-session.mts` -> `data/sessions/review.json`: each CDP
  format once per design choice, 51 assets; all render).
  - HP card: smart placement moved each line of its copy block on its own, the button's label again inside its moved
    group (off the card, x 4606 of 2628) and the group itself as a point (its white ground thrown to the edge). Copy
    movement now moves the block's own layers only (`autoPlace.tsx`), and a zero-size group wrapper measures as what
    it holds (`align.ts` `inkBox`). Logo, headline, line and button align on one margin. `PLACEMENT_VERSION` 8.
  - Colour swatches out of the emails: the lab's codegen takes out a row of same-size square tiles (40-140 px, a
    picture or colour each, no words) with the group that holds only them and their hairline dividers ("Color
    Swatches Vertical"). POC email: 2 groups; Patagonia: 3. Their room stays (the templates keep the board's positions).
  - Arcus's hero photo is a slot: a photo in a stack of fills (black, the photo screened, hard-light and burn layers)
    is now swappable with the stack drawn round it in order (codegen `stack`, `Paint` exported from FigmaLayers);
    the hero renders pixel-identical. Rossignol's hero photo, drawn the same way, now has its white fade at the foot
    as Figma does (it was dropped).
  - Editability checked on all 51 assets (every visible text, picture and logo inside an editable slot): 48 clean;
    the rest are textures blended into a design (buttons' grain, the basic email's ground, Arcus's overlays) and
    the store's 47x70 icon -- not content.
- **2026-11-12 (branch `cdp-email-sections`), design pick, review score, template pictures on demand.**
  - Design pick (`figma-model/facts.ts`, `pick.ts`, `server/concepts.ts`, `scripts/figma-model-pick.mts <session>`):
    deterministic facts per captured template (family, product rows, picture slots and what each wants,
    GIF slots, copy room, logos); a hard filter drops every design a brief can't fill without forcing (more
    product rows than products, cut-out slots without product shots, photo slots without photos, copy past
    whole-sentence cuts); the rest rank by concept tags (one batched Claude call for all templates, cached in
    `data/figma-model-concepts.json`) and fit. LP desktop design 2 stays the default; design 1 is a
    placeholder, never picked. Socials are out (the 5 coded layouts, decided).
  - Review (`figma-model/review.ts`, printed by the brief script, `runs/<run>.review.json`): a score from
    100 down by flag -- Missing 25, Cropped/Overlap/Spill 15, Rotated/Forced 10, Cut/Wordmark 5. Measured in
    the page: copy over a picture or a face, text spilling, a picture drawn turned, a head not wholly in
    frame or a subject under half in, an empty slot. Forced needs assembly to record weak matches.
  - Cover photos are framed with heads wholly in and clear of the words, above everything else (VALLON: a
    head 2% in frame is now 85%).
  - Template pictures aren't in git: `/api/figma-model/img/<slug>/<ref>` serves them from disk or fetches
    them from Figma with the app's token the first time (`server/figmaModelImages.ts`); `img/` is ignored.
  - MDF_Template_2 (L.L.Bean) is `167:4668` (its frame moved; `1:898` is gone): compiled and integrated
    from the new node, sections and hero (`heroes.json`) carried across. The lab's integrate now checks every
    frame before deleting anything (it used to fail half-way with the frames and pictures already removed).
- **2026-11-12 (branch `cdp-email-sections`), socials checked: all 5 layouts x story/1x1/4x5/9x16.** Socials stay
  on the coded layouts (decided: 5 for paid social, one design across its 3 sizes; 5 for story). All 20 drawn
  from the VALLON brief through the export page; the paid sizes share one photo and copy per layout. Two fixes:
  a product fed into a cut-out slot is shown whole and centred (`Picture`; the whole-product fit had left
  with the render plan, so layout 4 sliced the glasses at the slot's edge); smart placement never frames a
  head out (`composeCard`: when no crop keeps heads clear of the copy, the fallback was every crop, and a
  head out of frame covers nothing, so it won -- 1x1/4x5 showed the jacket, no face). `PLACEMENT_VERSION` 7.
  Left: on a close-up portrait, layouts 3 (1x1, 4x5) and 5 (story, 9x16) put the headline across the
  face or hood; no crop of that photo clears it.
- **2026-11-12 (branch `cdp-email-sections`), picture slots, one treatment a row.** Figma-model assembly
  fills slots, not layers: a slot is a panel (the largest filled layer a picture lies on, under 60% of its row,
  no words on it) with everything drawn on it (cut-out, fold, inset). A row with photos fills every slot
  whole and removes what was on the panels (no borders, no notch); a row with only product shots cuts each
  out (`cutOut`, on this machine) and lays it on its panel as drawn; a slot carrying the row's words (a card,
  as Rossignol's) takes a product shot in the room the words leave, nothing on it hidden. A picture can now
  go on a layer with no image fill of its own. The brief check measures the picture itself (`data-picture`),
  not the edit wrapper (it reported overlaps that were not there). VALLON/POC and Rossignol: 0 copy over a
  picture, 0 text spilling.
- **2026-11-12 (branch `cdp-email-sections`), the render plan removed; brief pictures upright and framed
  around their subject.** The render plan (`/ai/plan`, `server/planner.ts`, `planCampaign`, `sheet/plan.ts`,
  the Plan screen `PlanReview`, `RenderPlan` on sheets, `planFeed`/plan text, `check:plan`) is gone: a CDP
  brief is built, saved and opened as before the plan (`buildSheet`, `saveSession`), its files dealt by
  `briefFeed`; saved sessions with a `renderPlan` field load and ignore it. The Lego pilot
  (`sheet/assemble.ts`, `sheet/roles.ts`, `scripts/pilot-email.mts`) and `cdp-campaigns/slots.ts` went with it
  (superseded by `src/render/figma-model/assemble.ts`). Figma-model assembly: every picture it places is
  upright (a template's turned cut-out no longer turns a brief's photo); a cover photo is framed by its
  subject analysis (`analysisFor`), every offset and zooms 1-1.5 tried, so the subject stays whole and off the
  row's words and buttons; a user's own zoom or pan overrides it. VALLON in the POC email: 9 pictures, all
  upright; the closer's face clears "SHOP ALL VALLON", but the button, two-thirds of the banner's width,
  still covers the subject's chest -- no framing of that photo clears it.
- **2026-11-12 (branch `cdp-email-sections`), the Figma-model renderer on every CDP board.** All 35 lab
  frames captured whole (`scripts/figma-capture.mjs`, node ids from each lab `source.json`) and scored
  against Figma's own render (`scripts/figma-model-score.mjs`). 34 of 35 now score 96.75%-99.84% (lowest:
  LP mobile 96.75, basic email 97.42, POC 97.90). Renderer rules added, each Figma semantics, none per board:
  a frame without auto layout keeps its fixed height (the root had none, so plain frames drew 0 px tall);
  linear burn (invert the backdrop, add the inverted paint, invert back) and linear dodge (`plus-lighter`);
  radial gradients from all three handles (rotated/skewed ellipses); a flipped layer in auto layout keeps
  its flip; a turned layer in auto layout takes its turned bounds; a turned or flipped vector is placed
  upright (Figma's SVG is already turned); U+2028/2029 break lines; image-paint exposure, contrast and
  saturation (highlights, shadows, temperature, tint not yet); percent and intrinsic line heights rounded
  to whole px as Figma does; an empty hugging auto-layout frame keeps its stored size; text never shrinks
  below its lines in a fixed row; a drop shadow on a cut-out image follows its alpha. Flama Condensed 600
  maps to the Book cut (no Basic cut on hand). Image edits: an image override takes `rotate`, `zoom`,
  `pan`, `upright` (cancels the layer's Figma turn, centre kept); `?model=<slug>&run=<run>&edit=1` edits
  them and saves via `PUT /api/figma-model/:slug/runs/:run`. MDF_Template_2's frame moved to `167:4668`
  (`1:898` is gone from the L.L.Bean file). Picture Story_3 (`24:4124`) scores 12.8%: Figma's render of it
  is now 96.7% transparent (it scored 99.66% in the lab earlier), so the board changed in Figma.
- **2026-11-12 (branch `cdp-email-sections`), the Figma-model renderer: gate 3, VALLON into the POC email**
  (captured whole: untouched 97.18% to Figma's render; the lab's copy 97.78%). The labeller, still with
  nothing per template: a product row is a later row with a product-name heading, copy and a sizeable
  picture; its biggest picture is the product's, the others its further views; pictures under 2% of the
  row are swatches (hidden); same-size pictures stacked in one place are one (a GIF's frames). Another
  brand's logo (a layer named as a logo or a brand) becomes the brief's logo file, else the brand's name as
  a wordmark; the brief brand's own logo stays. A button naming the template's product becomes the brief's
  button or "Shop Now"; the closer's "Shop All POC" becomes "Shop All VALLON". The hero's line is the
  subheadline. Fixed: a layer named "Rectangle" read as a button ("re-cta-ngle"), so image rectangles were
  never pictures. Checks judge only the words the brief placed. Both runs: 0 overlaps, 0 spills.
- **2026-11-12 (branch `cdp-email-sections`), the Figma-model renderer: gate 2, a brief rendered**.
  `src/render/figma-model/assemble.ts` fills a captured frame from a brief by the frame's own structure
  (rows = sections; hero / products / closer by their image and words; text roles by type size; buttons
  by name; a picture is a layer's topmost image fill), with no hand labels. A replaced product picture
  covers its layer as the board's did, the product whole on a ground of its own edge colour, in the room
  measured on the page under its copy; over-long words are cut to their opening whole sentences (said in
  "needs a look"). `scripts/figma-model-brief.mts` renders a session's brief into it and checks in the
  page (copy over a product picture, text spilling or clipped).
  - Rossignol brief into the Rossignol email: 0 overlaps, 0 spills; sections, copy and closer right.
    Not yet the board: the product shots are smaller (whole packshots, not the board's cropped close-ups)
    and Soul 102 took the purple/teal ski.
- **2026-11-12 (branch `cdp-email-sections`), the Figma-model renderer: gate 1** (plan: the app's
  templates follow Figma's own rules, drawn from the boards' real node trees, no Figma-open dependency).
  `scripts/figma-capture.mjs` keeps a frame whole from Figma's REST API (auto layout, constraints, fill
  stacks, text styles and auto-resize, instances; images; each vector as Figma's SVG; Figma's own render
  as the answer key). `src/render/figma-model/FigmaModel.tsx` draws it by Figma's rules: auto layout as
  flex (hug / fill / fixed, gap, padding, wrap, alignment), constraints, fills as a stack (each with its
  opacity and blend; an image fill by its scale mode and transform), strokes, radii, effects, text that
  grows as its auto-resize says, runs by their overrides. `?model=<slug>` shows a captured frame;
  `scripts/figma-model-score.mjs` scores it against Figma's render with the lab's scorer.
  - **Rossignol email (MDF_Template_2, 2:9769), untouched: 96.94%** to Figma's render (drawn 1200 x 6184,
    Figma 1200 x 6183); the lab's flattened copy of it scores 92.2%. Left: the torn paper edges sit
    slightly off, the heritage paragraph wraps one word differently, photo resampling.
  - Gate 2 (the brief's content swapped in) is next.
- **2026-11-12 (branch `cdp-email-sections`), HP card auto-placed; image left or right; PLP lifestyle**:
  - **HP card:** its copy (logo, headline, line, button) is one copy block; smart placement crops the
    brief's photo round its subject and moves the copy clear of it. The left shade gave way to a light one
    over the whole photo. The export page now runs the real edit api over unsaved edits (`Shot.tsx`), so
    what the page does on its own (placing a photo, moving its copy) is in the shot for an asset nobody
    opened; the export waits for placements as for cut-outs (`pending`, cutout.ts). Known: on the VALLON
    card the button was moved past the right edge -- to fix.
  - **Image left or right:** the PLP desktop card (both designs) and the LP's header (design 2's Card
    Hero) can be mirrored: `<design>~flip` in the picker ("image right" / "header image left"), drawn by
    `FlipCtx` (FigmaLayers): the picture and the copy trade places, each laid out inside as the board has it.
  - **PLP card:** its picture is a lifestyle photo, not a product packshot (the planner is told; the slot
    wants lifestyle).
- **2026-11-12 (branch `cdp-email-sections`), Brand logo removed as an asset** (the user: "we do not
  need Brand logo; these are just PNGs"). The brand's logo files are its own PNGs, not a design: no
  `brand-logo` format, design, picker or planner entry; a brief's "logo 320x150 PNG" adds nothing. Taken
  out of the sessions that had one (the golden runs).
- **2026-11-12 (branch `cdp-email-sections`), paid social is one ad in three sizes** (the user: "paid
  social is 1 umbrella, 3 sizes, 5-6 design choices; the story is a bucket of its own, sometimes a
  video"). The 1x1, 4x5 and 9x16 share one design and one content (`paid/<scope>/…`, `cplpIds.ts`
  `paidRoot`): a picture, words, a logo, a GIF changed on one size is changed on all three; a design
  chosen on one is the set's. The planner plans the set once, on the 1x1 (told it is drawn at all three
  sizes); the 4x5 and 9x16 take that plan, and the Plan screen shows them as "the same as the 1x1". The
  IG Story frames stay their own, each planned on its own. An asset's edits include its shared content's
  (status, Reset), and the PNG zip finds a shared slot's GIF or MP4 for every size it's on.
- **2026-11-12 (branch `cdp-email-sections`), the coded LP page removed** (the user: "delete this").
  The page preview drawn in code (Cplp.tsx: a black bar, the billboard, About, the cards, grey product
  boxes) was not a design from any board: gone. The LP is the boards' own page again: **LP desktop
  defaults to design 2** (the Cardiff page); design 1 stays as a placeholder (last in the picker, named
  so, not offered to the planner) and may be removed later. LP mobile is its one design. The CPLP
  modules (billboard, callouts, cards, logos) stay as their own assets.
- **2026-11-12 (branch `cdp-email-sections`), the planned render: the VALLON golden run**. A second
  brief (no logo file sent; 11 files, all read right) showed two leaks of the boards' own content:
  - **No logo file: a wordmark.** A planned campaign's logo slot with no logo planned shows the brand's
    name set as a wordmark (`wordmark()`, edit/feed.ts) -- not the board's own logo (Picture Organic,
    Rossignol) nor Backcountry's. Its tone follows the slot's: drawn white, or, on a lab frame, white
    when the board's own logo is.
  - **Product slots the plan gives nothing are left empty** (`empty`, plan.ts) -- not the board's
    products (another brand's hoodies under a sunglasses launch).
  - The Rossignol board's desktop PLP card had no logo slot (its roles were hand-edited in the lab, so the
    brand rule never ran): given one (lab `roles.json`), as its mobile card has.
  - `data/media-understanding.json` (the file readings) is a per-machine cache: git-ignored.
- **2026-11-12 (branch `cdp-email-sections`), the planned render, step 7: the golden run**. The
  Rossignol brief and its 35 files, built fresh, planned by Claude and drawn
  (`node scripts/vite-run.mjs scripts/golden-plan.mts <session> <origin> --new <id>`; `vite-run.mjs`
  runs a script through Vite's loader, so the app's own imports load). Against the Figma board: the email
  is the board's (lifestyle hero + wordmark, intro, Soul 102 / Soul W 92 / Vizion with their products,
  Shop All); stories 1-3 as the board (lifestyle, then the skis, then the boot); the PLP card leads with
  Soul 102; the brand page is the billboard with the wordmark, the verbatim About Rossignol, a card per viz
  nav category, the callouts, logos white and black. Fixes found on the way: a product shot stands in a
  clear band **measured on the page** (under the copy as laid out, above its button; copy counts when it
  overlaps by a quarter of its width), and the export waits for cut-outs still being made
  (`window.__cutting`, `server/shot.ts`). Plan warnings flag words longer than their slot's room.
- **2026-11-12 (branch `cdp-email-sections`), the planned render, step 6: the CPLP as its modules**
  (`Cplp.tsx`), each an asset: Brand Billboard (`brand-billboard`, 1440 x 480: lifestyle photo, wordmark
  centred, optional line), Callouts (`cplp-callout` 1400 x 700 and `cplp-callout-mobile` 360 x 568: the
  Card Hero, image right or left), category cards (`cplp-card`, 1440 x 480: a label on Sandstone, as the
  Rossignol board, or on a photo), the brand logo (`brand-logo`, 320 x 150, white and black). The page
  (`lp-desktop`/`lp-mobile`) is their **preview** in Backcountry's page: chrome, billboard, About, cards,
  callouts, the site's product grid [removed the same day: the LP is the boards' page]. Modules and page draw one content (`cplp/<scope>/<module>/…`,
  `cplpIds.ts`); the plan of whichever asset is that module fills it (`planFeed`). A brief's CPLP brings
  the modules it names: the billboard; a callout per side ("Callout Full-width Left / Right"), desktop
  and mobile; a card per viz nav category; the logo PNGs when asked. The PNG of a brand logo is on a
  ground (white logo on dark grey); a transparent PNG is still to do. Note: the brief's spec says CPLP
  cards are 1x1 (1440 x 1440); the Rossignol board drew them 3x1 (1440 x 480) -- built as the board.
- **2026-11-12 (branch `cdp-email-sections`), the planned render, step 5: the Plan screen**. A new
  CDP campaign is planned as it's created (`src/sheet/planCampaign.ts`: files read, plan asked, checked,
  applied; if Claude can't be reached the brief's files are dealt as before, and the report says so).
  The campaign opens on the **Plan screen** (`PlanReview.tsx`): Claude's warnings and the brief's open
  questions; the brief's files with their kinds (a wrong kind corrected here is kept for next time);
  and every asset -- its design (changeable), each picture slot (a thumbnail; any of the brief's files of
  a fitting kind, or the design's own), each text slot (editable; red when the words aren't in the
  brief), Claude's reason. Re-plan asks again; "Looks right" folds it away.
- **2026-11-12 (branch `cdp-email-sections`), the planned render, steps 2-4: understand, plan, draw**:
  - **Understanding the brief's files** (`server/understand.ts`, `/ai/understand`): one `claude -p` call
    (Read, on 512 px thumbnails) says what each file is -- lifestyle, product (and which product, men's or
    women's), logo (its tone), finished creative from an earlier round, reference, texture -- kept per file
    in `data/media-understanding.json`. On Rossignol: 13 finished, 2 references, 10 products, 6 lifestyle,
    4 wordmarks, all right; the finished ones are never placed.
  - **The plan** (`server/planner.ts`, `/ai/plan`): one call, no tools: the brief, the assets, every
    format's designs with their slots (`slots.ts`), the files. It says each asset's design and every slot's
    picture and words. **Checked** (`src/sheet/plan.ts`): words not in the brief (nor the design's own, nor
    a stock "Shop Now") are dropped and said; a picture of the wrong kind, finished creative, a missing slot
    -- dropped and said. A product shot gets its clear band in the slot (under the copy, above the button).
  - **Drawn from the plan** (`edit/feed.ts` `planFeed`): picture, logo and text slots read the plan at
    render time (a hand edit wins, a reset returns to it); the lab's text runs too (`FigmaText`). A planned
    product shot is shown whole, cut out, in its band -- not cropped to fill.
  - On Rossignol the email is the board's own (Design 6: lifestyle hero + wordmark, intro, Soul 102, Soul
    92 W, Vizion, Shop All), stories 2 and 3 are the products as on the board, the PLP leads with Soul 102.
  - `scripts/golden-plan.mts <session>` runs it for a saved campaign; `npm run check:plan` tests the check.
- **2026-11-12 (branch `cdp-email-sections`), the planned render, step 1: slot contracts**. The plan
  (Claude plans a campaign; the studio draws the plan) needs every design to say what each slot
  wants. The lab's integrate now writes `slots` into each CDP design (`designs.ts`, CDP only): each
  picture slot's want (lifestyle, product, logo, texture), each text slot's board words and room, its
  box. `slots.ts` is the planner's catalogue: every format's designs or layouts (the coded ones
  declared there), email slots named by their section ("products: Soul 102"), strips and copy boxes
  left out as decoration, an LP board's site chrome left out.
- **2026-11-12 (branch `cdp-email-sections`), MP4 output (G12, built in the main session)**:
  - **`encodeMp4` / `inspectMp4`** (`server/gif/encode.mjs`): H.264, yuv420p, CRF 18, 30 fps, no audio,
    `+faststart`; an odd side padded by one pixel (a copy of the edge), never scaled.
  - **A slot with a clip** (a Video, or a GIF with a clip in it) is photographed every 1/30 s over the
    same length rule and comes out as an `.mp4` (`gifOfSlot` returns `mp4` in place of `gif`). A slot of
    stills is the same `.gif` as before; asked for `as: 'mp4'` it is an `.mp4` too.
  - **PNG zip:** a slot with a clip is `<stem>.mp4`; on a social (`paid-social-*`) a GIF of stills gets
    an `.mp4` beside its `.gif`; an email's GIF stays a `.gif` only. The slot is captured as the page
    shows it, so a full-bleed background's MP4 carries the copy, logo and button over it.
  - Checked: 5 new tests (`server/gif/tests/mp4.test.mjs`, a real Chrome page with a `<video>` among them;
    102 in all), and a real export through the studio (a 2 s clip: 1080 x 1920, 60 frames; a 2-still
    GIF on a 1x1: its `.gif` and a 2.4 s `.mp4`).
  - **The studio's server doesn't reload on change:** restart `npm run dev` after a server change (the
    catalogue's angles weren't live until this restart).
- **2026-11-12 (branch `cdp-email-sections`), text banners, GT, secondary email**:
  - **Text Banner** in the CDP look (`Banners.tsx`, replacing Bump 2's): a light strip, a line and an
    underlined link, desktop 1378 x 78 and mobile 388 x 72; a brief's Text Banner brings both.
  - **GT** (1414 x 164): the logo, a Tiempos headline and a link on one row; a brief's "GT Banner" is
    the GT now, not a text banner.
  - **Secondary email** (`secondary-email`, 1200 x 665): one of the lab's four secondary blocks (GH
    hike, GH bike, Tahoe, bike sale), drawn whole; the brief's headline in its largest line, its line in
    the next, its CTA on the button -- "GEARHEAD TOP PICKS" kept. Changing block re-places the copy.
- **2026-11-12 (branch `cdp-email-sections`), the brand page (CPLP) as ContentStack modules**
  (`Cplp.tsx`): one content, drawn at the page's width -- desktop and mobile share their slots
  (`cplp/<scope>/...`), so a line or a picture changed on one changes on both. Top to bottom: the hero
  (a Card Hero, copy panel beside the picture, image right or left -- 232:14663 / 232:14698 -- or the
  Brand Billboard, picture full width with the logo centred); About (the brief's intro and its heading,
  now read: "Intro copy (ABOUT VALLON): ..."); a Grid of Cards (three tiles); a Card Full Width (the
  story); a Product Grid (the brief's SKUs, cut out, named from the brief's product lines). The brief's
  photos are dealt to the hero, story and tiles, the same on both widths. The pickers list the three
  layouts first; the boards' whole pages stay as "Board · ...". A new campaign's LP is the module page.
  - **Brand Billboard** as its own asset (`brand-billboard`, 1440 x 480): picture full width, logo centred.
- **2026-11-12 (branch `cdp-email-sections`), no brief photos in the LPs' decorative lines**: the LP
  boards' "Decorative Line" pictures (1232 x 55, above and below the copy) are photo slots, and as PNGs
  read as cut-out slots, so the feeder put the brief's products in them. A strip (longer than six
  times its width) and the box behind a block of copy (`/text-container/`) keep their own picture.
- **2026-11-12 (branch `cdp-email-sections`), the VALLON run's gaps closed**:
  - **Changing an email's design keeps its copy and pictures:** the brief's copy is written into the
    new design's text slots (`cdpBriefEmail`), and each picture or GIF placed by hand moves, top to
    bottom, to the new design's photo slots. Nothing else carries over (the user, 2026-11-12).
  - **Stacked photos are one slot** (lab `codegen.mjs`, CDP rule): a board's GIF frames laid one over
    another (Design 2's hero: image 5, image 6, the cardigan) were three slots, the lower two showing
    round whatever the top one was given. The top one is the slot now; those under it aren't drawn.
    Five frames changed (emails 2 and 5, the Cardiff story 2 and paid 1x1 and 9x16). Named Sale
    regenerates byte-identical.
  - **An IG Story (or Organic Social) brings the paid set:** one each of 1x1, 4x5 and 9x16 beside the
    story's frames.
  - **PLP cards take the brief's copy:** the headline in the header, the line in the subhead.
  - **HP card** (`HpCard.tsx`): coded, 2628 x 1314 (the Template for Brands card frame, a blank
    placeholder on the board): a full-bleed photo slot (fed from the brief), the logo, headline, line
    and a button, over a shade on the left. It was a blank custom board.
  - **The social layouts' pictures** live in `public/cdp-social/`: an integrate clears figma-assets of
    what no frame uses, and took layout 3's.
- **2026-11-11 (branch `cdp-email-sections`), first brief run (VALLON) fixes**:
  - **The brief's files survive a change of plan:** adding a type or changing a count rebuilds the
    campaign from the brief, and that dropped `Sheet.media`, so nothing was fed. Kept now; the VALLON
    session's eleven files were put back on it.
  - **A GIF slot moves:** once selected, the GIF's own placement box took every press, Alt-drag too, so
    the slot couldn't be moved. Alt-drag now moves the slot; a plain drag still places the GIF in it.
- **2026-11-11 (branch `cdp-email-sections`), the brief feeds the slots; every catalogue angle**:
  - **Auto image feeder** (`src/edit/feed.ts`): a campaign records the brief's own files in the media
    library (`Sheet.media`: its Wrike attachments, zips, dropped files and catalogue SKUs), and its slots
    open on them: photo slots (backgrounds, framed photos, heroes) on the brief's photos, dealt across
    the assets in order (an asset's second photo slot takes the next one); cut-out slots on the SKUs'
    main shots, cut out on this machine; logo slots on the brief's logo, the reversed one on a dark
    ground. Read at render time, never written into the edits: a pick by hand wins, a reset goes back
    to the brief's picture. Decorative panels and a layout's light ground (`/panel/`, `/ground/`) keep
    their own. Campaigns made before this have no list, so nothing is fed into them.
  - **Catalogue:** each SKU's main shot and every detail angle (`COLOUR_D1.jpg` on, up to the first
    missing; thirteen for PATZAY9-BLA), tagged `main` and `angle`. A STYLE-COLOUR-SIZE SKU drops the size
    (pictures are per colour).
  - **Products box** on the Start screen (CDP): SKUs or product page links, any separator. Product pages
    turn scripts away, so a link is read for the SKU in it (`?skid=ROSZ8HR-ONECOL-S180`); a link without
    one is listed in the report.
- **2026-11-11 (branch `cdp-email-sections`), social logos, layouts 2 and 4**:
  - **Logos keep their shape:** a logo is drawn stretched to its box (a mask, so it can be
    recoloured), and the boxes were wider and taller than the logos, so every logo was skewed. Each
    logo's box now takes the logo's own proportions (an SVG's viewBox, a picture's natural size),
    centred where the layout puts it -- a logo picked later too.
  - **Layout 2** covers the frame as Picture's Story_2 (`24:4115`) does: the framed photo 88 px in at
    the sides and 111 at the top, 904 x 1699 of 1080 x 1920 (the board's own crop at 9:16), no border;
    the background photo is the margin round it.
  - **Layout 4's ground** is an image slot (the board's white paper until another picture), not a
    solid colour; renamed "Product on a light photo".
- **2026-11-11 (branch `cdp-email-sections`), socials as five layouts**:
  - **Socials are coded layouts** (`Social.tsx`), not the boards' frames: five layouts, each drawn at
    every size (IG Story, paid 1x1, 4x5, 9x16) from one set of content. Layout 1 is a full-bleed photo
    with a caption and link (Picture stories 1 and 3), 2 a framed photo on a photo (Picture story 2),
    3 a headline over a photo (Rossignol 1_1, Cardiff story 1), 4 a product on Sandstone (Rossignol
    1_2 and 1_3), 5 a product on torn paper (Cardiff HAWK).
  - **Layers, each a slot:** the background (a full-bleed photo slot), the logo (the brief's brand,
    else Backcountry's), headline, line, the CTA (a button moved as one; a link sticker on a story)
    and, where the layout has one, a product cut-out, a framed photo or the paper panel.
  - **Meta safe zones:** on 9:16, 285 px top, 297 bottom and 105 each side kept clear (Template for
    Brands); on 1x1 and 4x5, 7% all round, the logo at the bottom centre. Instagram's chrome isn't drawn.
  - **Pickers:** the four social formats list Layouts 1 to 5; the boards' 13 social frames are no
    longer offered (still compiled, in `designs.ts`). An asset on an old `design-N` shows Layout 1.
- **2026-11-11 (branch `cdp-email-sections`), email 4, nav, body copy**:
  - **Email 4's hero background** is an image: the hero frame's own gradient and texture composed
    into one picture (from its fills: the radial gradient, the texture multiplied at 41%), at the back
    of the hero as a photo slot; the fill taken off the frame (lab `cdp.overrides` `heroImage`).
  - **Nav:** every email's nav is Backcountry's standard one (email 3's, the dark nav with the Summit
    Club strip; was style 2); the MDF navs (styles 1 and 3) are no longer offered.
  - **Body copy:** the intros (styles 5 and 6) are no longer offered in the Sections list; a theme
    brief still adds its intro.
- **2026-11-11 (branch `cdp-email-sections`), email 3 instructions and buttons**:
  - **Email 3's hero** (lab `cdp.overrides`, the frame still plain otherwise): its background is a
    full-bleed image slot (starting with Figma's render of the board's texture); a click on the
    hero's bare art selects it.
  - **"Product with arrows":** the callout section's name. Its arrows (graphics) now move, rotate
    and size (see undo and transforms).
  - **"Up" (style 5):** its copy group (the brush stroke, the lines, the button) is a copy block that
    smart placement moves clear of its photo's subject -- on a new photo, or Auto-place -- this
    section only. Placement now looks for the copy in the photo's own section of an email
    (`autoPlace.tsx`). Its card is centred in its band (15 px above and below; it sat flush at the
    top with 30 px over the footer).
  - **The brush stroke** is one mark: its two texture overlays follow its move, size and turn (they
    stayed put, so it seemed to come apart in three layers).
  - **Buttons move as one** (every CDP frame, 95 of them): a button's pill or picture, its label
    and an arrow beside it (the SHOP NOW arrow didn't move) -- a drag on it, not on its words.
- **2026-11-11 (branch `cdp-email-sections`), undo and transforms**:
  - **Undo:** Cmd+Z / Cmd+Shift+Z (Ctrl on Windows) take the campaign a step back or forward -- any
    change; a run of changes (a drag, a slider) is one step; up to 100. A text field or a line of
    copy being typed in keeps its own undo (`src/studio/undo.ts`).
  - **Move after a turn:** a graphic, logo or cut-out is moved in the page's axes, then turned (it
    was moved the turned way and pivoted, "only went in circles").
  - **Rotate:** graphics, logos and cut-outs have Rotate (a slider, ±15°, 0°), about their centre.
  - **Drag:** a selected graphic, logo or cut-out moves with a plain drag (Alt-drag still works).
  - **Free transform:** a selected photo slot (a product cut-out, a photo, a GIF, a video) has corner
    handles: width and height apart, Shift in proportion, the opposite corner kept; the picture
    re-fits the box.
- **2026-11-11 (branch `cdp-email-sections`), email 3 restored** (the user: "all over the place … restore
  that to default"): Cardiff's BC Basic Email (`2094:5656`) is drawn as compiled from its board again
  -- no background slots, logo slots or hero clicks -- keeping its sections (lab:
  `roles.dictionary.json` `cdp.plain`; the CDP rules stay on for the other frames). Email 3 in the
  test campaign was reset (its 23 edits and its sections).
- **2026-11-11 (branch `cdp-email-sections`), round 4** (the user: graphics and colours were SAC's;
  email 3's background a placeholder image; emails 1 and 2's nav; a bigger cut-out box kept its crop):
  - **Colours:** the Type and Fill swatches are Backcountry's (Style Guide 2026, BC26_0001, p. 9):
    Hilo Black #121212, White, Gearhead Green #36827F, Burnt Orange #DB6626, Sandstone #F4EDE1,
    Moab Red #9E4026, Goat Gold #D68C26, Sale Red #B20000 (the guide's hex; its RGB says #EF3B28 and
    the email boards use #D30909 -- to confirm), Dark Grey #333333, Medium Grey #CACACA, Light Grey
    #E8E5E5. The print-only Gearhead Green #39A8A4 is left out.
  - **Graphics:** the library offers Backcountry's components cut from the CDP boards (the white
    Backcountry logo, Gearhead Pick, the Summit Club gold pill, buttons, a bar, a product shadow, a
    torn-paper edge, the four social icons); SAC's design-system and Named Sale marks are gone from it.
  - **Background placeholders:** a section background that is a layer of its own (Cardiff's hero
    texture, its torn-paper spec section) is rendered by Figma as a PNG (lab: `cdp-logos.mjs`,
    `backgrounds.json`) and is an ordinary photo slot starting with it.
  - **Nav:** emails 1 and 2 (Picture, Patagonia) take Backcountry's standard nav, as emails 3 to 5
    have it (`sections.ts` `NAV_FROM`).
  - **Box size:** a photo slot's size changes its box's width and height (the picture re-fits),
    not a scale of the box and its crop.
- **2026-11-11 (branch `cdp-email-sections`), round 3** (the user: email 3's background still a
  graphic; email 1's header as a regular image with the lockup as placeholders; cut-outs not
  automatic, containers not movable or sizable):
  - **Section backgrounds:** every CDP email section, not only the hero, has its background as a slot
    where no photo fills it -- a textured fill, or a big shape at the back (Cardiff's torn-paper
    spec section was a 1131×1355 vector made a library graphic: what was clicked). A click on the
    section's bare art selects it.
  - **Email 1's hero** (lab override, `roles.dictionary.json` `cdp.overrides`): a regular photo
    slot (the clean photo of the same shoot, from Picture's story frame) with "All-new from" as an
    editable text layer and the Picture Organic logo as a logo slot, copied from the story frame
    (its type and logo) at the email's lockup position.
  - **Photo slots move and size:** Alt-drag moves a photo slot's box (photo, GIF or video), and the
    panel's Position & size scales and nudges it; the picture and its crop go with it
    (`<slot>/box` edits).
  - **Auto cut-out:** a slot whose board picture is a transparent PNG (a product cut-out) cuts out
    any picture put in it, from the galleries or an upload.
- **2026-11-11 (branch `cdp-email-sections`), Phase 1 step 5, emails from the brief**:
  - **Copy blocks** (`cdpBrief.ts` `blocksIn`): the Featured SKUs field's blocks -- a short title,
    its line, its paragraph -- after the brief's "Email copy" marker where it has one; product-code
    lines, labels and subject/preview lines are skipped. A "Shop All …" block is the closer.
    Checked on Rossignol, Hyperice, Arva, TNF and PEARL iZUMi.
  - **The email** (`cdp-campaigns/sections.ts` `cdpBriefEmail`, `cdpEmailFor`): built from the
    design with the fewest product sections that holds every block (Rossignol's brief: Rossignol's
    own email); one product section per block, the design's own then repeated (another email's
    where it has none); a theme email (its title: New Arrivals, Bestsellers, Gearhead Picks, New
    Gear) gets that intro under the hero.
  - **Copy in the artwork**: each section lists its text slots (lab: `texts`, field, role, size,
    the board's words); the brief's copy is written into them as edits -- the hero's headline,
    subheadline and body, each block's title, line and paragraph, the closer in the CTA section --
    by size, largest first, every copy of a line (a GIF's frames) the same.
  - **Nav kept**: an MDF email's notes block also held its nav (Shop, Men's, Women's, Sale), dropped
    with the notes since step 2; the lab now cuts such a block in two, notes and nav.
- **2026-11-11 (branch `cdp-email-sections`), Phase 1 step 4, cut-outs and GIF places**:
  - **+ Product cut-out** (Build's Add panel): the newest product in the library (the brief's SKUs,
    its zip's product shots) cut out of its background on this machine (`src/edit/cutout.ts`, the
    GIF panel's key), as a layer over the asset, right of the hero, to move and size. Selected, it's
    a product slot (`…/graphic/<id>/product/0`): any product picked or uploaded is cut out as it's
    placed. A picture with no flat background to key is kept as shot.
  - **Remove background** on any photo slot: the product in it cut out where it is.
  - **GIF places:** the GIF panel's "Place in the slot" has presets (Left half, Right half, Centre,
    Bottom band) beside Fill the slot and the numbers.
- **2026-11-11 (branch `cdp-email-sections`), Phase 1 step 3, intros and secondaries**: the four
  theme heroes (text only) and the four Gearhead Picks secondaries are section sources (format
  `email-section` in `cdp-formats.json`, one whole-frame section each, never planned as assets):
  "Body copy" intros in 2 looks (plain; with the Gearhead Picks badge) and "Secondary" in 2 looks
  (Gearhead panel; plain panel) -- looks set in `roles.dictionary.json` `cdp.sourceLooks`, as the
  same layout with other words. Any CDP email can add them (`section:<id>` parts); they go just
  below the hero. A CDP board's "{brand}" draws the campaign's brand.
- **2026-11-11 (branch `cdp-email-sections`), + Logo** (the user: email headers carry a logo and
  text, and Picture's are part of its photo): Build's Add panel has **+ Logo** beside + Text: a logo
  layer over any asset, top centre (an email's hero), movable and sizable, starting with the
  brand's own file from the brief's zip (else the library's), named for the brand. Selected, it's a
  brand slot (`graphicSlot`: `…/graphic/<id>/brand/0`), so the Logo gallery offers the library's
  logos, Figma's vendor-logo search (by its brand) and upload. + Text adds a text layer the same way.
- **2026-11-11 (branch `cdp-email-sections`), hero fixes, round 2** (the user: email 3's and 4's
  backgrounds still graphics; a "Background" pill on the hero; emails 1 and 7's logos part of the image):
  - **No pill:** a click on any bare part of a hero (not a photo, logo, line or button) selects its
    background (`CdpHeroClick`), on the hero frame itself, so it reaches a background under GIF
    frames (Cardiff) as well as a hero's own fill (POC).
  - **Loose letters:** a logo drawn as loose letter shapes in a group with other things (L.L.Bean's
    wordmark over "Fall New Arrivals") is gathered by the lab into a "Wordmark" group, a logo slot
    whose SVG is built from the letters' outlines.
  - **Email 1 (Picture):** its hero is one flattened picture in Figma (a frame filled with an image,
    no layers in it): the logo and lines are pixels. Needs separating in Figma, then a lab re-run.
- **2026-11-11 (branch `cdp-email-sections`), hero fixes** (the user: email 3's hero background a
  graphic, its logo not a logo; the same on 4): in the lab, for CDP only (Named Sale still
  byte-identical):
  - **Hero background slot:** a hero no photo fills (Cardiff's textures, POC's gradient) gets its
    background as a slot (`role: background`, `cdp-campaigns/Background.tsx`): the board's own until
    a picture or GIF is picked, the hero's content over it. Edit mode shows a "Background" handle at
    the hero's corner to select it (not in the artwork or export).
  - **Unnamed hero logos:** on a hero, a logo-sized mark of vector shapes alone (Cardiff's tree, in
    all 4 of its GIF frames) is a brand slot, not library graphics. Ellipses (POC's product shadows)
    stay graphics. Picture's, L.L.Bean's and Arcus's logos are inside their hero photos.
- **2026-11-11 (branch `cdp-email-sections`), Phase 1 step 2, the app**: a CDP email is drawn as
  its sections (`cdp-campaigns/Cdp.tsx`, `CdpEmail`), the designer's notes left off the artwork;
  its subject line and preview come from those notes (the lab reads them: `subject`, `preview` on
  the notes section) unless the brief gives its own. The Sections panel works for CDP: every kind
  but the notes can be hidden, reordered, restyled from any CDP email, or added
  (`emailSections.ts` `offeredOf`). CDP's own copy of the section helpers is
  `cdp-campaigns/sections.ts`, so removing other templates can't touch it. `check:sections` covers
  CDP: 7 emails, 54 sections, contiguous, one hero each.
- **2026-11-11 (branch `cdp-email-sections`), Phase 1 step 1, the lab**: CDP frames (those in
  `cdp-formats.json`) get rules of their own in the template lab; every other frame is unchanged
  (a Named Sale email regenerated byte-identical). Lab files backed up in
  `template-lab/backups/before-cdp-sections/`.
  - **Sections:** the 7 CDP emails are cut into sections (`heroes.json` names each hero;
    `roles.dictionary.json` `cdp.sections` the block names): the designer's subject/preview notes
    (`notes`, not to be drawn), nav, hero, copy, each product block a section of its own, CTA,
    footer, and unnamed blocks as sections called by their first words. A small block lying over
    another (Arcus's badge) goes with it; a centred block narrower than the email is a band.
  - **Vendor logos:** art named for a vendor ("Patagonia", "POC", "Rossignol", "Picture Organic")
    is a brand slot; Backcountry's own stays the board's. `cdp-logos.mjs` (new) packages each as
    Figma's SVG, which the slot shows until another logo is picked (`BrandMark` fallback). 12 logos
    in 11 frames; Picture's, L.L.Bean's and Cardiff's are inside their hero photos.
  - **Integrate** carries the logo SVGs, and its `SectionKind` has `notes`.
- **2026-11-11 (branch `wrike-intake`)**: briefs from Wrike, brand files and the catalogue.
  - **Start screen:** a Wrike link is fetched (`server/wrike.ts`, read-only; `WRIKE_TOKEN` in
    `.env`); its description fills the brief, the campaign's name is the project's, and its
    attachments (the project's and its tasks') are listed to take, with a drop area for files
    from this computer.
  - **Brand files** (`server/intake.ts`, macOS tools only): zips opened (and zips inside them),
    `__MACOSX` and dotfiles skipped; JPEG and PNG kept as sent; TIFF, PSD, HEIC, WebP become PNG
    (JPEG past 20 MB); `.ai` and a logo's PDF drawn to PNG; `.eps` skipped when the same file came
    in another form, else its own preview, else listed; SVG kept as vector. Pictures go to the
    file store and the media library, tagged with the brand, the campaign and their folder and
    file words, as logos, products or photos by those words. Word documents and spreadsheets are
    read as text; videos and PDF documents are listed, not taken.
  - **Catalogue** (`server/catalogue.ts`): every SKU in the brief, its documents and style lists,
    from `content.backcountry.com/images/items/1200/` (its largest size). Vendor codes and
    colourless styles not on the site are reported for Merch.
  - **Reading the brief** (`src/model/cdpBrief.ts`): the CDP forms by their labels. Deliverables
    from Channel Deliverables and Contractual Obligations (WHERE only when they list nothing),
    with counts from the words; copy (subject, preview, button, headline, subheadline) with later
    lines winning, so dated updates override; each story slide's lines; SKUs. No AI call for a
    CDP brief. Asked-for types with no CDP design yet (HP Card, Brand Billboard, PDP A+,
    secondary email) are planned as custom types to size until the lab compiles them.
  - **Copy in the frames:** the parsed copy is in each asset's fields; the compiled frames still
    show their board copy except the CTAs (mapping is with the template fixes).
  - **Rollback:** `git switch main` (the branch is unmerged), or revert its commit.
- **2026-11-11**: L.L.Bean's MDF Template 2 (`1:898`, file `ZkUaL04Ik11hHEraogDiqH`, 1200 × 11101,
  99.37% in the lab, 11 photo slots, roles as compiled) added as email **Design 7 · fall new
  arrivals**. Re-integrated all 27 frames; the other 26 came out byte-identical.
- **2026-11-10**: CDP Studio is a standalone repo (`~/BC-Workspaces/CDP-Studio`, `main`), split
  from SAC's `cdp-campaigns` with its history. The app is at the root; SAC's reference folders
  (`design-system`, `sac-recreate`, `SAC Style Guide 2`, `breif.txt`) are left out. Package
  `cdp-studio`; default ports 5188/5189; photos, the Figma gallery and logos, and `.env` copied in
  (they were links to SAC's).
- **2026-11-05**: Video on socials (`paid-social-*` only). A photo slot there is **Image | GIF |
  Video**: a Video is one clip (In, Length, Frame, Place, Behind); a GIF takes clips beside stills,
  each clip with its own In and Length (its own hold: the gif-lab session's G11, `holdOf`/`startOf`
  in `server/gif/timeline.mjs`), and Hold becomes "Hold (stills)". The store keeps MP4/MOV/WebM
  up to 100 MB (pictures 20 MB) and serves byte ranges; the preview plays a clip muted within its
  window, and the export page waits for every clip to be parked on its frame. Still to come: the
  `.mp4` in the zip (G12) and video fills in Figma (after the Motion video spike).
- **2026-11-03**: The GIF panel's layers are side by side: **The GIF** and **Behind**, picked at
  the top (the GIF behind was a panel nested in the GIF's). Images upload several at once, or
  drop on the panel from Finder; a picture that isn't PNG or JPEG by its bytes (a WebP saved as
  ".jpg") is redrawn as a PNG at full size, a dropped web link says to save the file first, and a
  failed upload says why.
- **2026-11-03**: Phase 1, the template in the CDP folder (above). GIF engine G1–G3 by the gif-lab
  session (`server/gif/`, `server/shot.ts` `openPage`; `npm run test:gif`), reviewed: 34/34 tests,
  and the Wireframe test export byte-identical before and after.
- **2026-11-03**: 26 frames compiled from five boards (above); org fonts added; the lab's fix
  step saves its nudges at the end (a tall email hung it, `../template-lab.md`).
