import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
mkdirSync('dist', { recursive: true });

// The plugin's Figma id (the one Figma gave it for publishing): FIGMA_PLUGIN_ID in the studio's .env, written into
// manifest.json -- which is committed, so every copy (and the release) carries it. No id set: the manifest is left as is.
if (existsSync('../.env')) try { process.loadEnvFile('../.env'); } catch { /* unreadable: keep the manifest's */ }
const id = process.env.FIGMA_PLUGIN_ID?.trim();
if (id) {
  if (!/^\d{6,30}$/.test(id)) throw new Error(`FIGMA_PLUGIN_ID should be the number Figma gave the plugin, not "${id}"`);
  const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
  if (manifest.id !== id) {
    writeFileSync('manifest.json', `${JSON.stringify({ ...manifest, id }, null, 2)}\n`);
    console.log(`manifest.json: id set to ${id}`);
  }
}
await build({ entryPoints: ['src/main.ts'], bundle: true, outfile: 'dist/code.js',
  format: 'iife', target: 'es2017', logLevel: 'info' });
const ui = await build({ entryPoints: ['src/ui.ts'], bundle: true, write: false,
  format: 'iife', target: 'es2017', logLevel: 'info' });
const html = readFileSync('src/ui.html', 'utf8')
  .replace('/*INLINE_JS*/', () => ui.outputFiles[0].text);
writeFileSync('dist/ui.html', html);
console.log('dist/ui.html written');
