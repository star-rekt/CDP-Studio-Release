// Runs a script through Vite's loader (so the app's own imports -- `?raw` text, JSON, TSX -- load as
// they do in the studio):  node scripts/vite-run.mjs <script> [args…]   (from the repo root)
import { createServer } from 'vite';
const [script, ...rest] = process.argv.slice(2);
process.argv = [process.argv[0], script, ...rest];
const vite = await createServer({ configFile: 'vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try { await vite.ssrLoadModule('/' + script.replace(/^\.?\//, '')); } catch (e) { console.error(e); process.exitCode = 1; } finally { await vite.close(); }
