/** The Figma gallery inside a photo slot's panel: the pictures in a set of
 *  Figma files (server/figmaGallery.ts), one grid. It starts with the CDP
 *  boards the templates came from; any file can be added by its link.
 *  Nothing is downloaded ahead: thumbnails are Figma's own, and picking one
 *  has the server fetch its original into the file store, so a big board
 *  picture never sits in the campaign file. */
import { useEffect, useState } from 'react';

type GalleryItem = { id: string; name: string; w: number; h: number };
type Source = { key: string; name: string };
type Listing = { items: GalleryItem[]; sources: Source[]; pending: string[]; failed: Record<string, string> };

const read = async <T,>(r: Response): Promise<T> => {
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(json.error || `Figma gallery failed (${r.status})`);
  return json as T;
};
const thumbUrl = (id: string) => `/api/figma-gallery/thumb/${encodeURIComponent(id)}`;

export function FigmaGallery({ onPick }: { onPick: (url: string) => void }) {
  const [list, setList] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const load = () => fetch('/api/figma-gallery').then(r => read<Listing>(r)).then(x => { setList(x); setError(null); },
    e => setError(String(e.message ?? e)));
  useEffect(() => {
    void load();
    // A token saved while the gallery said it needed one: try again.
    const again = () => void load();
    window.addEventListener('sac:figma-token-saved', again);
    return () => window.removeEventListener('sac:figma-token-saved', again);
  }, []);
  // While files are being scraped, look again every few seconds.
  useEffect(() => {
    if (!list?.pending.length) return;
    const t = setTimeout(() => void load(), 3000);
    return () => clearTimeout(t);
  }, [list]);

  const pick = async (item: GalleryItem) => {
    setBusy(item.id);
    try {
      const { src } = await read<{ src: string }>(await fetch(`/api/figma-gallery/full/${encodeURIComponent(item.id)}`, { method: 'POST' }));
      onPick(src);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  };
  const add = async () => {
    setBusy('add');
    try {
      await read(await fetch('/api/figma-gallery/sources', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ link }) }));
      setLink(''); await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  };
  const remove = async (key: string) => {
    await fetch(`/api/figma-gallery/sources/${key}`, { method: 'DELETE' });
    await load();
  };

  if (error && !list) return <p className="muted">Figma gallery: {error}{' '}
    {/token/i.test(error) && <button onClick={() => window.dispatchEvent(new Event('sac:figma-token'))}>Add Figma token</button>}</p>;
  if (!list) return <p className="muted">Loading the Figma gallery…</p>;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = list.items.filter(i => words.every(w => i.name.toLowerCase().includes(w)));
  return <>
    <ul className="figma-files">
      {list.sources.map(s => <li key={s.key}>
        <span>{s.name}{list.pending.includes(s.key) ? ' · getting its pictures…' : list.failed[s.key] ? ` · ${list.failed[s.key]}` : ''}</span>
        <button title={`Take ${s.name} out of the gallery`} aria-label={`Remove ${s.name}`} onClick={() => void remove(s.key)}>×</button>
      </li>)}
    </ul>
    <div className="st-row">
      <input value={link} onChange={e => setLink(e.target.value)} placeholder="Add a Figma file by its link" />
      <button disabled={!link.trim() || busy === 'add'} onClick={() => void add()}>{busy === 'add' ? 'Adding…' : 'Add'}</button>
    </div>
    {error && <p className="muted" role="alert">{error}</p>}
    <input type="search" placeholder="Search by file name" value={query} onChange={e => setQuery(e.target.value)} />
    <ul className="lib photos">
      {shown.map(item => <li key={item.id} className={busy === item.id ? 'on' : ''}>
        <button title={`${item.name} · ${item.w}×${item.h}`} disabled={!!busy} onClick={() => void pick(item)}>
          <img src={thumbUrl(item.id)} alt="" loading="lazy" />
          {busy === item.id && <span>Getting it…</span>}
        </button>
      </li>)}
    </ul>
    {!shown.length && !list.pending.length && <p className="muted">No pictures in these files.</p>}
  </>;
}
