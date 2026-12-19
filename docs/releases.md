# Releases — what's in the app

The installed CDP Studio app updates itself from the public release mirror,
**star-rekt/CDP-Studio-Release** (`main`): the built bundles (`dist/`, `dist-desktop/`, `plugin/dist/`) and the
source they were built from. Every push to the mirror is a release. The source repo, **star-rekt/CDP-Studio**, stays
private: day-to-day commits go there as always and reach no one until a release is pushed.

The app itself (the shell: `desktop/`, `electron-builder.yml`, the native modules) is fixed at install. A content
update can change templates, the fill, the server, the page and the plugin's code; one that needs a newer shell bumps
`SHELL_VERSION` and tells the user to reinstall.

What stays on the designer's computer, never in a repo or an update: tokens (Figma, Wrike) in the app's settings
folder `.env`; campaigns and the media library in `Documents/CDP_Studio`; the background remover's model and its Node runtime
(`runtime/`, macOS only). Claude is
the user's own Claude Code (`claude` on the path), signed in with their own account. The Figma plugin is imported
once from its manifest.

## How a release is made
1. In `CDP-Studio`: everything committed, `npm run check` passes, then `npm run build:desktop`.
2. Sync to the mirror's working clone (`~/BC-Workspaces/CDP-Studio-Release`): copy every file the source tracks that
   differs or is new, delete files the source deleted, and `rsync -a --delete` the three build folders. Never copied:
   `dev/`, `data/`, `.env`, the mirror's own `.gitignore`, the template lab, and the figma-model lab's captures
   (`public/figma-model/`, and `dist/figma-model/` the build copies from it: 1.4 GB read only by the dev page
   `ModelPage`, never by the app).
3. Check: every source-tracked file matches the mirror (but those never copied).
4. Commit and push the mirror (`main`). The push is run by hand (the agent's auto mode blocks pushes to a public
   repo); keep the command on one line.
5. Then push the source branch. Order: mirror first, then source.
6. In the app: Check for Updates (or restart).

**Rollback:** in the mirror, `git revert <mirror sha>` and push; the app takes it on its next update.

## Log
| Date | Mirror | Source | What it brought |
|---|---|---|---|
| 2026-12-18 | `24f8860` | `5a05351` (`cdp-first-pass`) | From the designer's Mountain Hardwear notes: every story's CTA is the correct design (Instagram's link sticker: white card, link mark, black Dosis capitals; grows round longer words; "Shop Now" unless the brief gives a story its own; the brief's over 20 characters shortened by Claude) and story copy versions (top / line only / above the sticker); email product rows in the designer's type and 500 x 114 buttons (design 6/7's links made buttons), a button on every header ("Shop <brand>", growing round its words), no button in copy sections, one 30 px spacing on all seven email templates; the Figma export cuts each section into the email team's slices (JPG; two buttons two 600 px frames; a header with its button on its image whole); CPLP callouts 3:1, CPLP tiles solid colours in the designer's type, tab names LP / CPLP callout / CPLP tile; PLP card mocks in the designer's sizes and a new PLP card files asset (picture 1758 x 1314, black and white logos, copy, link, alt text). |
| 2026-12-17 | `1ace8c0` | `be594ef` (`cdp-first-pass`) | Colour check at first pass: after Create, each new campaign's assets are measured in the background; a line of campaign copy that can't be read against what's really behind it (fill, photo or gradient) switches to black or white where that clearly holds -- never Backcountry's nav, footer or notes, never a colour picked by hand, shared words only when every asset agrees; an ordinary colour edit the swatches undo. |
| 2026-12-17 | `a657377` | `a694e6f` (`cdp-first-pass`) | From the designer's Mountain Hardwear pass: colour swatches keep their glass sheen and streak in Figma (CSS gradients exported as gradient fills, hero shades too); the CPLP page title and About are one set of words on desktop and mobile, never the template's ("Cardiff") or blank (the brief's About, else the brand page's intro); a restyled product row keeps its own product (the Parka row no longer takes the Hooded Jacket's photos and body); repeated sections of one style set their lines at one size; a button alone in its row grows round its label up to 800px before the label shrinks; template typos corrected ("©Bcakcountrycom", "Shop WoMen's"). |
| 2026-12-15 | `04711f2` | `a27c76e` (`cdp-first-pass`) | Backcountry's copy style guide applied to every line the first pass writes (Title Case headlines and buttons, sentence-case subheads and body, en dashes, 10/9, 8pm, Oxford comma; email buttons in full caps), Brief's original a click away, proof flags with Apply the guide; Sender Name opens the email's subject band; long body copy left-aligned past 6 lines; product names never shortened (Mountain Hardwear's StretchDown names); every social says something different (story frames and the paid post written apart, one call). |
| 2026-12-11 | `2ff8c84` | `7d89a46` (`cdp-first-pass`) | Figma import: pictures Figma can't take (a brief's CMYK JPEG logo, WebP, 16-bit) go in the export as sRGB JPEG or PNG -- the import had stopped with "createImage: Image type is unsupported". |
| 2026-12-10 | `ea2398f` | `01f98d2` (`cdp-first-pass`) | Socials and stories: Delete button takes the CTA off with its words (a paid size's from all three sizes); a dashed box in the editor restores it; gone from the PNG and Figma exports. |
| 2026-12-10 | `de844a5` | `6e26173` (`cdp-first-pass`) | CPLP Card Hero: the block beside the picture takes a colour (Build or Fine-tune, Backcountry fills; light words and button on a dark fill), and the brand line is the brand's logo (its name only when there's no logo). |
| 2026-12-10 | `482302c` | `365b14b` (`cdp-first-pass`) | Fit all stays within its asset type: a story frame's logo size goes to the other story frames, a paid post's to the other paid social sizes. |
| 2026-12-10 | `31ac77a` | `ffa600f` (`cdp-first-pass`) | Auto layout always on (no switch) for board-drawn assets, and in the coded templates (Card Hero, category cards, HP card, socials and stories, banners); the CPLP page: the Card Hero inside the LP template; a 4:3 homepage card beside the 2:1; brief reading fixed against all 24 saved briefs (check:planning); social and story logos sized by how big they look, and Use this logo size everywhere. |
| 2026-12-09 | `67aee4d` | `b8fb05a` (`cdp-first-pass`) | Product row Styles 7-11 (design 7's five rows, one layout) are one style, Style 7, in the Style and Add lists. |
| 2026-12-08 | `ca73f9a` | `7ee69f8` (`cdp-first-pass`) | Fix for Fine-tune's "Maximum update depth exceeded" (React #185): a picture's size no longer set from an image ref on every commit (Picture, GIF frames). |
| 2026-12-08 | `92f5ab7` | `034ff67` (`cdp-first-pass`) | No blank window: a part that fails to draw says so (Try again) and the rest keeps working; every page error logged to `CDP_Studio/logs/app-errors.log`. (The shell's crashed-page reload comes with the next install.) |
| 2026-12-08 | `53dc646` | `a1ac251` (`cdp-first-pass`) | Fix for `5c70146`, which never opened after updating: its server imported sharp by name, which the installed app's content can't load. sharp now loads from the app; the desktop build fails on any native module imported by name. |
| 2026-12-08 | `5c70146` | `21c8e2b` (`cdp-first-pass`) | The campaign understood once (layer 1) and composed once: emails as stories of blocks laid out into any design and every other asset's content, no call on a design switch or restyle; one photo plan (each asset type its own photos, each creative of a type its own while the brief has one left, category cards to Sandstone rather than repeat a photo, off-campaign product rows off); Create's layout replaces the rules' sections; designer order, removals and added sections kept through design switches; the email header follows its email's design; Claude calls isolated (read only the campaign's contact sheets). Also since `d593f34`: colour swatches (glass chips), sections named by role, picture kinds and self-filling GIF slots, auto layout as flow behind `?flow=1`. |
