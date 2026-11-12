// Development's equivalent of the desktop setup's step 4: has the running studio server fetch the background
// remover's model (server/cutoutModel.ts), and follows it.   npm run model:cutout
const origin = process.argv[2] ?? 'http://localhost:5188';
const call = m => fetch(`${origin}/api/cutout-model`, { method: m }).then(r => r.json());
let s = await call('POST');
while (s.downloading) { process.stdout.write(`\r${Math.round(s.received / 1e6)} of ${Math.round(s.total / 1e6)} MB`); await new Promise(r => setTimeout(r, 800)); s = await call('GET'); }
console.log(s.ready ? '\nThe background remover is ready.' : `\nNot downloaded: ${s.error}`);
process.exit(s.ready ? 0 : 1);
