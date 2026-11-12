# CDP Studio Importer (Figma plugin)

Builds a CDP Studio campaign in Figma as native, editable frames, from the zip CDP Studio exports
(**Export to Figma**: `<campaign>.figma.zip`, holding `campaign.figma.json` and the campaign's video clips).

- Every asset is a frame on a new page of the Figma file that's open (`<campaign> · #<version>`; the same version
  imported again gets a numbered page). Open or make the campaign's own Figma file first; the plugin says when the
  open file's name doesn't match the campaign. (Figma's APIs can't create a file or pick a folder, so the file is
  the designer's to open.)
- Text stays text in the campaign's fonts. Photos are fills that can be swapped. Videos are video fills (Figma's
  paid plans), placed and cut exactly as in the studio. GIFs play on Figma's timeline.
- Buttons are components whose label is an editable **Label** property; brand logos are components.
- No network access: everything comes from the chosen zip.

## Install (once)
In CDP Studio's setup, **Show plugin manifest**. In Figma Desktop: **Plugins → Development → Import plugin from
manifest**, and choose that `manifest.json`. App updates bring the plugin's new code with them; it isn't installed
again. Figma needs the org's licensed fonts installed: Flama, Flama Condensed, Aktiv Grotesk, Tiempos Headline,
Bright Topic. A missing face stops the build rather than being swapped for another.

## Development
```sh
npm ci
npm run build
```
