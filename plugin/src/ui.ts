/** Pick the file the studio exported -- its Figma zip (the campaign file and its video clips), or an older
 *  .figma.json -- and build it. */
import { strFromU8, unzipSync } from 'fflate';

type Doc = {
  schema: string; project: { name: string; revision: string };
  variants: { name: string }[]; fontsNeeded: string[];
  assets: Record<string, string>; vectors: Record<string, string>; videos?: string[];
};

const $ = (id: string) => document.getElementById(id)!;
let doc: unknown = null;
let videos: Record<string, Uint8Array> = {};
// The open Figma file's name (the plugin says it on start): a campaign built into another campaign's file is said.
let fileName = '';
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const codeOf = (s: string) => /bc\d{2}[_ ]\d{4}/i.exec(s)?.[0].toLowerCase().replace(' ', '_');
const sameCampaign = (a: string, b: string) => { const x = codeOf(a), y = codeOf(b); return x && y ? x === y : words(a).includes(words(b)) || words(b).includes(words(a)); };
const note = (campaign: string) => {
  const off = !!fileName && !sameCampaign(fileName, campaign);
  $('file-note').innerHTML = off ? `<span class="bad">This Figma file is “${fileName}”, not “${campaign}”. The import goes on a new page of the file that's open.</span>` : '';
  $('build').textContent = off ? 'Build in this file anyway' : 'Build the campaign';
};

($('file') as HTMLInputElement).onchange = async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    if (file.size > 2_000_000_000) throw Error('That file is too large.');
    let data: Doc;
    videos = {};
    if (/\.zip$/i.test(file.name)) {
      const all = unzipSync(new Uint8Array(await file.arrayBuffer()));
      const json = Object.keys(all).find(n => /\.figma\.json$/i.test(n));
      if (!json) throw Error('This zip has no campaign file in it. Download the Figma zip from CDP Studio again.');
      data = JSON.parse(strFromU8(all[json])) as Doc;
      for (const name of data.videos ?? []) if (all[name]) videos[name] = all[name];
    } else data = JSON.parse(await file.text()) as Doc;
    if (data.schema !== 'sac-studio/1' || !Array.isArray(data.variants))
      throw Error('Choose the Figma zip CDP Studio exported.');
    const missing = (data.videos ?? []).filter(n => !videos[n]);
    if (missing.length) throw Error(`${missing.length} video(s) missing from the zip (${missing[0]}). Download the Figma zip again.`);
    doc = data;
    $('name').textContent = `${data.project.name} · ${data.variants.length} assets${data.videos?.length ? ` · ${data.videos.length} video${data.videos.length === 1 ? '' : 's'}` : ''}`;
    note(data.project.name);
    $('fonts').textContent = data.fontsNeeded?.length
      ? `Needs: ${data.fontsNeeded.join(', ')}` : '';
    ($('build') as HTMLButtonElement).disabled = false;
    $('status').textContent = '';
  } catch (err) {
    doc = null;
    ($('build') as HTMLButtonElement).disabled = true;
    $('status').innerHTML = `<span class="bad">${err instanceof Error ? err.message : String(err)}</span>`;
  }
};

$('build').onclick = () => {
  ($('build') as HTMLButtonElement).disabled = true;
  $('status').textContent = 'Building…';
  parent.postMessage({ pluginMessage: { type: 'build', document: doc, videos } }, '*');
};

onmessage = (e: MessageEvent) => {
  const m = e.data.pluginMessage;
  if (!m) return;
  if (m.type === 'file') { fileName = String(m.name ?? ''); return; }
  ($('build') as HTMLButtonElement).disabled = false;
  $('status').innerHTML = m.ok
    ? `<span class="good">${m.message}</span>`
    : `<span class="bad">${String(m.message).replace(/\n/g, '<br>')}</span>`;
};
