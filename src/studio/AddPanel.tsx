/** Adding to an asset in Build: a text layer, a graphic from the library, or
 *  a graphic of your own (uploaded with tags; your uploads can be retagged or
 *  removed). What's added is selected, so it can be moved, sized and coloured
 *  straight away. */
import { useRef, useState } from 'react';
import { useEdits } from '../edit/store';
import { UserTags, asDataUrl } from '../edit/Media';
import { byKind, find } from '../model/media';
import { cutOut } from '../edit/cutout';
import { Thumb } from '../edit/Thumb';
import { tagsFromFilename, type UserMedia } from '../model/userMedia';
import type { SheetAsset } from '../sheet/types';

/** A custom asset's frame: width × height in px, set on Enter or leaving the box. */
export function FrameSize({ asset, onSize }: { asset: SheetAsset; onSize: (size: [number, number]) => void }) {
  const [w, h] = asset.size;
  const set = (i: 0 | 1, v: string) => {
    const n = Math.round(Number(v));
    if (n >= 50 && n <= 8000 && n !== asset.size[i]) onSize(i === 0 ? [n, h] : [w, n]);
  };
  const box = (i: 0 | 1) => <input key={`${asset.id}${i}${asset.size[i]}`} type="number" min={50} max={8000}
    defaultValue={asset.size[i]} aria-label={i === 0 ? 'Width' : 'Height'}
    onBlur={e => set(i, e.target.value)} onKeyDown={e => e.key === 'Enter' && set(i, e.currentTarget.value)} />;
  return <section className="st-frame">
    <h3>Frame</h3>
    <div className="st-row">{box(0)}<span>×</span>{box(1)}<span className="st-quiet">px</span></div>
  </section>;
}

export function AddPanel({ asset }: { asset: SheetAsset }) {
  const api = useEdits();
  const file = useRef<HTMLInputElement>(null);
  const [tags, setTags] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const marks = [...byKind('mark'), ...api.library.filter(i => i.kind === 'mark')];
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setError('');
    try {
      const item = await api.addLibrary({ name: f.name.replace(/\.[^.]+$/, ''), kind: 'mark', file: await asDataUrl(f),
        tags: tags.trim() ? tags.split(',').map(t => t.trim()).filter(Boolean) : tagsFromFilename(f.name) });
      api.addGraphic(asset.id, item, asset.size);
      setTags('');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  // A logo for the campaign's brand: its own file from the brief's zip, else the library's; then
  // any from the logo gallery. Over the top of the asset (an email's hero), centred, to move and size.
  const addLogo = () => {
    const brand = asset.media.brands?.[0] ?? '';
    const mine = api.library.filter(i => i.kind === 'brand');
    const item = mine.find(i => brand && i.tags.includes(brand.toLowerCase())) ?? (brand ? find(brand) : undefined)
      ?? mine.at(-1) ?? byKind('brand')[0];
    if (!item) return;
    const width = Math.min(360, Math.round(asset.size[0] * .3)), height = Math.round(width / 3);
    api.addGraphic(asset.id, { ...item, name: brand || item.name }, asset.size, false,
      { logo: true, at: { left: Math.round((asset.size[0] - width) / 2), top: Math.round(Math.min(220, asset.size[1] * .06)), width, height } });
  };
  // A product cut out of its background (catalogue shots are on white): the newest in the
  // library (the brief's SKUs, its zip's product shots), on the right of the top, to move and size.
  const [cutting, setCutting] = useState(false);
  const addCutOut = async () => {
    const item = api.library.filter(i => i.kind === 'product').at(-1) ?? byKind('product')[0];
    if (!item) { setError('No product pictures yet: fetch the brief\u2019s SKUs, or add one to the library.'); return; }
    setCutting(true);
    const file = await cutOut(item.file);
    const width = Math.round(asset.size[0] * .4), height = width;
    api.addGraphic(asset.id, { ...item, file }, asset.size, false,
      { cutout: true, at: { left: Math.round(asset.size[0] * .55), top: Math.round(Math.min(260, asset.size[1] * .08)), width, height } });
    setCutting(false);
  };
  return <section className="st-add">
    <h3>Add</h3>
    <div className="st-row">
      <button className="st-add-text" onClick={() => api.addCustomText(asset.id, asset.size)}>+ Text</button>
      <button className="st-add-text" onClick={addLogo} title="A logo over the asset, to move and size; pick another from the logo gallery">+ Logo</button>
      <button className="st-add-text" disabled={cutting} onClick={() => void addCutOut()}
        title="A product cut out of its background, to move and size (a hero's second or third element); pick another product from the library">
        {cutting ? 'Cutting out…' : '+ Product cut-out'}</button>
    </div>
    <h4>Graphics</h4>
    <ul className="lib">
      {marks.map(i => <li key={i.id}>
        <button title={`Add ${i.name}`} onClick={() => api.addGraphic(asset.id, i, asset.size)}>
          <Thumb file={i.file} kind={'kind' in i ? i.kind : undefined} />
          {!('userAdded' in i && i.userAdded) && <span>{i.name}</span>}
        </button>
        {'userAdded' in i && i.userAdded === true && <UserTags item={i as UserMedia} />}
      </li>)}
    </ul>
    <div className="st-upload">
      <input value={tags} placeholder="Tags (optional)" onChange={e => setTags(e.target.value)} />
      <button disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Adding…' : 'Upload a graphic…'}</button>
      <input ref={file} type="file" accept="image/*,image/svg+xml" hidden
        onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
    {error && <p className="st-ai-err">{error}</p>}
  </section>;
}
