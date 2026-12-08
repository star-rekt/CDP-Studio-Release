import { build } from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';

await mkdir('dist-desktop', { recursive: true });
await build({
  entryPoints: ['server/index.ts'],
  outfile: 'dist-desktop/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // Pure-JavaScript packages (fflate) go in the bundle: the content clone the installed app runs from has no
  // node_modules. Only the native modules stay out -- they load from the app itself (SAC_STUDIO_NATIVE).
  external: ['sharp', 'onnxruntime-node', 'electron'],
  sourcemap: false,
});
// The background remover's worker: run by a plain Node process (server/nodeRuntime.ts), beside server.mjs.
await build({
  entryPoints: ['server/cutoutWorker.ts'],
  outfile: 'dist-desktop/cutout-worker.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['onnxruntime-node'],
  sourcemap: false,
});
// The native modules must never be imported by name in what the app runs: its content clone has no node_modules, so the
// import fails before the window opens (server/campaign.ts did, 2026-12-08). They load through SAC_STUDIO_NATIVE.
{
  const { readFile } = await import('node:fs/promises');
  for (const f of ['dist-desktop/server.mjs', 'dist-desktop/cutout-worker.mjs']) {
    const code = await readFile(f, 'utf8');
    const bare = [...code.matchAll(/(?:^|[;\n])\s*import\s[^;]*?from\s*["'](sharp|onnxruntime-node)["']|\bimport\(\s*["'](sharp|onnxruntime-node)["']\s*\)/g)].map(m => m[1] ?? m[2]);
    if (bare.length) { console.error(`build-desktop: ${f} imports ${[...new Set(bare)].join(', ')} by name -- the installed app can't load it (use SAC_STUDIO_NATIVE)`); process.exit(1); }
  }
}
await cp('server/rules.md', 'dist-desktop/rules.md');
