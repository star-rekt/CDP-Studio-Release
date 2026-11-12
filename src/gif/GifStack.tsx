/** A GIF slot's layers: what's behind (a picture, or another GIF filling the
 *  slot and looping on its own), then the GIF in its own box. Picked in Build,
 *  the box can be dragged to move it and by a corner to size it, snapping to
 *  the slot's edges and centre. While one of its pictures is being framed
 *  (focus.ts), the GIF holds on it and a drag moves the picture instead. */
import { useRef } from 'react';
import { GifSlot } from './GifSlot';
import { usePaused } from './focus';
import { WHOLE, type GifBox, type GifRecipe } from './recipe';

const SNAP = 0.02, LEAST = 0.1;
// The slot's edges and centre, for a box edge or its middle to land on.
const snap = (v: number) => [0, 0.5, 1].find(s => Math.abs(v - s) < SNAP) ?? v;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pct = (v: number) => `${v * 100}%`;

type Corner = 'nw' | 'ne' | 'sw' | 'se';

export function GifStack({ slot, gif, editing, onChange }: { slot: string; gif: GifRecipe; editing: boolean;
  onChange: (gif: GifRecipe) => void }) {
  const b = gif.box ?? WHOLE;
  const onBox = (box: GifBox) => onChange({ ...gif, box });
  const front = usePaused(slot), back = usePaused(`${slot}#behind`);
  // The recipe as last saved, not as last drawn: a wheel turn straight after a drag
  // must add to the drag's result, not undo it.
  const latest = useRef(gif); latest.current = gif;

  // Framing the paused picture by hand. A cropped one (cover) slides under its box: its focus
  // follows the pointer, in the picture's own size, so pointer and picture move together. One
  // shown whole moves within the box: its shift, in the box's size. The wheel zooms either.
  const held = (behind: boolean) => {
    const i = (behind ? back : front)!;
    const targetOf = (g: GifRecipe) => behind && g.behind?.kind === 'gif' ? g.behind.gif : g;
    const save = (patch: Partial<GifRecipe['images'][number]>) => {
      const g = latest.current, target = targetOf(g);
      const images = target.images.map((im, k) => k === i ? { ...im, ...patch } : im);
      const next: GifRecipe = behind ? { ...g, behind: { kind: 'gif', gif: { ...target, images } } } : { ...g, images };
      latest.current = next;
      onChange(next);
    };
    return { i, im: targetOf(latest.current).images[i], save };
  };
  const frame = (e: React.MouseEvent, behind: boolean) => {
    e.stopPropagation(); e.preventDefault();
    const { i, im, save } = held(behind);
    const layer = e.currentTarget as HTMLElement, img = layer.querySelectorAll('.gif-slot img')[i];
    if (!img || !im) return;
    const r = (im.fit === 'cover' ? img : layer).getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
    const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
    const focus = im.focus ?? { x: 0.5, y: 0.5 }, shift = im.shift ?? { x: 0, y: 0 };
    const onMove = (m: MouseEvent) => {
      const dx = (m.clientX - x0) / r.width, dy = (m.clientY - y0) / r.height;
      save(im.fit === 'cover' ? { focus: { x: clamp01(focus.x - dx), y: clamp01(focus.y - dy) } }
        : { shift: { x: Math.max(-1, Math.min(1, shift.x + dx)), y: Math.max(-1, Math.min(1, shift.y + dy)) } });
    };
    const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
    window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
  };
  const zoom = (e: React.WheelEvent, behind: boolean) => {
    const { im, save } = held(behind);
    if (im) save({ zoom: Math.min(3, Math.max(0.3, (im.zoom ?? 1) * (e.deltaY < 0 ? 1.05 : 1 / 1.05))) });
  };

  // Fractions of the slot from the pointer, whatever the canvas zoom: the
  // slot's own on-screen rect is the measure.
  const drag = (e: React.MouseEvent, corner?: Corner) => {
    e.stopPropagation(); e.preventDefault();
    const slot = (e.currentTarget as HTMLElement).closest('.pic')!.getBoundingClientRect();
    const x0 = e.clientX, y0 = e.clientY, from = b;
    const onMove = (m: MouseEvent) => {
      const dx = (m.clientX - x0) / slot.width, dy = (m.clientY - y0) / slot.height;
      if (!corner) {
        // Moving: the box's left, centre or right edge lands on the slot's.
        const x = clamp(from.x + dx, 0, 1 - from.w), y = clamp(from.y + dy, 0, 1 - from.h);
        const sx = [snap(x), snap(x + from.w / 2) - from.w / 2, snap(x + from.w) - from.w].find(v => v !== x) ?? x;
        const sy = [snap(y), snap(y + from.h / 2) - from.h / 2, snap(y + from.h) - from.h].find(v => v !== y) ?? y;
        return onBox({ ...from, x: sx, y: sy });
      }
      // Sizing from a corner: the opposite corner stays put.
      let { x, y, w, h } = from;
      if (corner.includes('w')) { const l = snap(clamp(from.x + dx, 0, from.x + from.w - LEAST)); w = from.x + from.w - l; x = l; }
      else w = snap(clamp(from.x + from.w + dx, from.x + LEAST, 1)) - from.x;
      if (corner.includes('n')) { const t = snap(clamp(from.y + dy, 0, from.y + from.h - LEAST)); h = from.y + from.h - t; y = t; }
      else h = snap(clamp(from.y + from.h + dy, from.y + LEAST, 1)) - from.y;
      onBox({ x, y, w, h });
    };
    const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
    window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
  };

  return <>
    {gif.behind?.kind === 'image' && <img src={gif.behind.src} alt="" draggable={false}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
    {gif.behind?.kind === 'gif' && <div style={{ position: 'absolute', inset: 0 }}
      className={editing && back !== undefined ? 'gif-framing' : undefined}
      onMouseDown={editing && back !== undefined ? e => { if (!e.altKey) frame(e, true); } : undefined}
      onWheel={editing && back !== undefined ? e => zoom(e, true) : undefined}>
      <GifSlot gif={gif.behind.gif} held={back} /></div>}
    <div className={'gif-box' + (editing ? front !== undefined ? ' editing gif-framing' : ' editing' : '')}
      // Alt-drag is the slot's own move (Picture.tsx): let it through, framing or not.
      onMouseDown={editing ? e => { if (e.altKey) return; if (front !== undefined) frame(e, false); else drag(e); } : undefined}
      onWheel={editing && front !== undefined ? e => zoom(e, false) : undefined}
      style={{ position: 'absolute', left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h),
        // A picture behind being framed takes the pointer through the GIF in front.
        pointerEvents: editing && back !== undefined ? 'none' : undefined }}>
      <GifSlot gif={gif} held={front} />
      {editing && front === undefined && back === undefined && (['nw', 'ne', 'sw', 'se'] as Corner[]).map(c =>
        <span key={c} className={`gif-handle ${c}`} data-export="skip" onMouseDown={e => drag(e, c)} />)}
    </div>
  </>;
}
