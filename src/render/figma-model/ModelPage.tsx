/** A captured Figma frame on its own page (`?model=<slug>`): what the Figma-model renderer draws,
 *  for a screenshot scored against Figma's own render (scripts/figma-model-score.mjs). */
import { useEffect, useRef, useState } from 'react';
import { FigmaModel, type Captured, type ImageOverride, type Overrides } from './FigmaModel';

const DATA = import.meta.glob<{ default: Captured }>('./data/*.json');

/** `run`: a brief assembled into it (public/figma-model/<slug>/runs/<run>.json, scripts/figma-model-brief.mts). */
export default function ModelPage({ slug, run, edit }: { slug: string; run?: string | null; edit?: boolean }) {
  const [data, setData] = useState<Captured | null>(null), [err, setErr] = useState('');
  const [over, setOver] = useState<Overrides | null>(run ? null : {});
  const whole = useRef<Record<string, unknown>>({});
  useEffect(() => { if (run) void fetch(`/figma-model/${slug}/runs/${run}.json`).then(r => r.json()).then(j => { whole.current = j; setOver(j.over); }, () => setOver({})); }, [slug, run]);
  useEffect(() => {
    const load = DATA[`./data/${slug}.json`];
    if (!load) { setErr(`no captured frame ${slug}`); document.documentElement.dataset.shot = 'failed'; return; }
    void load().then(m => setData(m.default));
  }, [slug]);
  useEffect(() => {
    if (!data || !over) return;
    // Ready once fonts are in: the screenshotter then waits for the images (server/shot.ts).
    void document.fonts.ready.then(() => requestAnimationFrame(() => { document.documentElement.dataset.shot = 'ready'; }));
  }, [data, over]);
  if (err) return <pre style={{ padding: 24 }}>{err}</pre>;
  if (!data || !over) return <pre style={{ padding: 24 }}>opening…</pre>;
  const page = <FigmaModel data={data} over={over} />;
  return edit && run ? <Editor over={over} setOver={setOver} save={() => fetch(`/api/figma-model/${slug}/runs/${run}`, { method: 'PUT', body: JSON.stringify({ ...whole.current, over }) }).then(r => r.ok)}>{page}</Editor> : page;
}

/** Edit mode (`&edit=1`): click an overridden picture, drag to pan, wheel or slider to zoom, slider to turn it, Save writes the run back. */
function Editor({ over, setOver, save, children }: { over: Overrides; setOver: (o: Overrides) => void; save: () => Promise<boolean>; children: React.ReactNode }) {
  const [sel, setSel] = useState<string | null>(null), [rect, setRect] = useState<DOMRect | null>(null), [note, setNote] = useState('');
  const img = sel ? over.image?.[sel] : undefined;
  const layer = () => sel ? document.querySelector<HTMLElement>(`[data-override-image="${sel}"]`) : null;
  const patch = (p: Partial<ImageOverride>) => { if (sel && img) setOver({ ...over, image: { ...over.image, [sel]: { ...img, ...p } } }); setNote(''); };
  const reset = () => { if (sel && img) { const { rotate: _r, zoom: _z, pan: _p, upright: _u, ...rest } = img; setOver({ ...over, image: { ...over.image, [sel]: rest } }); } };
  useEffect(() => { const el = layer(); if (el) setRect(el.getBoundingClientRect()); else setRect(null); }, [sel, over]); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-editor-ui]')) return;
    // The topmost (smallest) overridden picture under the pointer; layers take no pointer events themselves.
    const hit = [...document.querySelectorAll<HTMLElement>('[data-override-image]')].map(el => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)
      .sort((a, b) => a.r.width * a.r.height - b.r.width * b.r.height)[0];
    if (!hit) { setSel(null); return; }
    const id = hit.el.dataset.overrideImage!; setSel(id); e.preventDefault();
    const cur = over.image?.[id]; if (!cur) return;
    // The screen's drag turned back into the layer's own px (the turns of the layer and its ancestors, as Picture's crop does).
    let [a, b, c, d] = [1, 0, 0, 1];
    for (let n: Element | null = hit.el; n && n !== document.body; n = n.parentElement) {
      const m = getComputedStyle(n).transform.match(/^matrix\(([^)]+)\)/)?.[1].split(',').map(Number);
      if (m) [a, b, c, d] = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d];
    }
    const det = a * d - b * c, k = Math.sqrt(Math.abs(det)) || 1, x0 = e.clientX, y0 = e.clientY, p0 = cur.pan ?? [0, 0];
    const move = (m: PointerEvent) => {
      if (Math.hypot(m.clientX - x0, m.clientY - y0) < 3) return;
      const x = m.clientX - x0, y = m.clientY - y0;
      const lx = det ? (d * x - c * y) * k / det : x, ly = det ? (-b * x + a * y) * k / det : y;
      setOver({ ...over, image: { ...over.image, [id]: { ...cur, pan: [p0[0] + lx / hit.el.offsetWidth, p0[1] + ly / hit.el.offsetHeight] } } });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const wheel = (e: React.WheelEvent) => { if (img) patch({ zoom: Math.max(0.2, Math.min(4, (img.zoom ?? 1) - e.deltaY * 0.002)) }); };
  const box: React.CSSProperties = { position: 'fixed', zIndex: 99999, font: '12px system-ui', background: '#fff', color: '#111', border: '1px solid #999', borderRadius: 6, padding: 8, display: 'grid', gap: 6, width: 220,
    left: Math.max(8, Math.min(window.innerWidth - 232, rect ? rect.left : 8)), top: Math.max(8, Math.min(window.innerHeight - 190, rect ? rect.bottom + 8 : 8)) };
  return <div onPointerDown={down} onWheel={wheel} style={{ cursor: 'crosshair' }}>
    {children}
    {rect && <div style={{ position: 'fixed', left: rect.left, top: rect.top, width: rect.width, height: rect.height, outline: '2px solid #1b6ef3', pointerEvents: 'none', zIndex: 99998 }} />}
    {img && <div data-editor-ui style={box}>
      <label>Rotation {(img.rotate ?? 0).toFixed(1)}°<input type="range" min={-45} max={45} step={0.1} value={img.rotate ?? 0} onChange={e => patch({ rotate: +e.target.value })} style={{ width: '100%' }} /></label>
      <label>Zoom {(img.zoom ?? 1).toFixed(2)}×<input type="range" min={0.2} max={4} step={0.01} value={img.zoom ?? 1} onChange={e => patch({ zoom: +e.target.value })} style={{ width: '100%' }} /></label>
      <div style={{ display: 'flex', gap: 6 }}>
        <button onClick={() => patch({ upright: true, rotate: 0 })}>Straighten</button>
        <button onClick={reset}>Reset</button>
        <button onClick={() => void save().then(ok => setNote(ok ? 'Saved' : 'Save failed (restart the server?)'))}>Save</button>
      </div>
      <span>{note || 'Drag to pan · scroll to zoom'}</span>
    </div>}
  </div>;
}
