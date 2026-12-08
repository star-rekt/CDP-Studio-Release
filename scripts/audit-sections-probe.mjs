/** The template-understanding audit, part 2: opens the audit session's email as drawn by the app's own renderer (a
 *  running studio and a headless Chrome with remote debugging) and, section by section, checks every slot the template
 *  is read to have is drawn, and visible inside its section. Prints each section that breaks its promise.
 *    node scripts/audit-sections-probe.mjs <app url> <chrome debug port> <session id> <promises.json>  */
import { readFileSync } from 'node:fs';
const [app, port, sid, promisesPath] = process.argv.slice(2);
const promises = JSON.parse(readFileSync(promisesPath, 'utf8'));
const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
const send = (method, params) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async x => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send('Page.navigate', { url: `${app}/?shot=${encodeURIComponent('email-body/e1/base')}&s=${sid}` });
await new Promise(r => setTimeout(r, 15000));
const drawn = JSON.parse(await ev(`(() => {
  const marks = [...document.querySelectorAll('[data-part]')].map(m => ({ n: +m.dataset.part, top: m.getBoundingClientRect().top + scrollY }));
  const out = {};
  for (const el of document.querySelectorAll('[data-id]')) {
    const m = el.dataset.id.match(/~(a\\d+)\\/(.+)$/); if (!m) continue;
    const r = el.getBoundingClientRect(), top = r.top + scrollY;
    (out[m[1]] ??= []).push({ slot: m[2], top, bottom: top + r.height, w: r.width, h: r.height, img: !!(el.matches('img') || el.querySelector('img')) });
  }
  return JSON.stringify({ marks, out });
})()`));
const bands = drawn.marks.sort((a, b) => a.n - b.n);
let fails = 0;
promises.forEach((p, k) => {
  const from = bands[k]?.top ?? 0, to = bands[k + 1]?.top ?? Infinity, els = drawn.out[p.key] ?? [];
  // (A line drawn in runs is drawn as id/0, id/1.)
  const seen = slot => els.filter(e => e.slot === slot || e.slot.startsWith(`${slot}/`));
  const visible = slot => seen(slot).some(e => e.w > 2 && e.h > 2 && e.bottom > from + 2 && e.top < to - 2);
  // (A GIF's stacked copies of a line -- the same words -- are one line: any copy shown is it shown.)
  const groups = [...new Map(p.texts.map(t => [p.chars?.[t] ?? t, p.texts.filter(u => (p.chars?.[u] ?? u) === (p.chars?.[t] ?? t))])).values()];
  const missing = [...p.pictures.filter(s => !visible(s)).map(s => ['picture', s]), ...groups.filter(g => !g.some(visible)).map(g => ['text', g.join(' / ')])];
  if (missing.length) { fails++; console.log(`${p.section} (${p.name}): ${missing.map(([k, s]) => `${k} ${s}${seen(s).length ? ' (drawn, not visible in the section)' : ' (not drawn)'}`).join('; ')}`); }
});
console.log(`audit: ${promises.length} sections, ${fails} break their promise`);
ws.close();
