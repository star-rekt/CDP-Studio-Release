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
