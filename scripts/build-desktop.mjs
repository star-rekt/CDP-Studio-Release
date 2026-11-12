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
await cp('server/rules.md', 'dist-desktop/rules.md');
