/** A product row's colour swatches (the template lab puts one in place of a board's swatch group): flat chips of the
 *  product's own colours -- primary, secondary, tertiary... one a chip, as many as the board's set has -- read off the
 *  row's pictures as they're shown (its stills; only a GIF's frames when the row has no still), and read again whenever
 *  a picture in the row changes. Centred in the board's swatch frame, at the board's chip size, roundness, gap and
 *  height in it; fewer colours, fewer chips, still centred. Never a picture: a chip is a colour. */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { paletteOf } from '../../../edit/swatch';

export function CdpSwatches({ id, box, count, size, radius, gap, top }: {
  id: string; box: CSSProperties; count: number; size: [number, number]; radius: number; gap: number; top: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [colours, setColours] = useState<string[]>([]);
  useEffect(() => {
    const el = ref.current;
    const row = el?.closest('.band') ?? el?.closest('.sheet');
    if (!el || !row) return;
    const read = () => {
      const shown = (i: HTMLImageElement) => i.complete && i.naturalWidth > 0 && !i.closest('.removed');
      const stills = [...row.querySelectorAll<HTMLImageElement>('.pic img')].filter(i => !i.closest('[data-gif]') && shown(i));
      // No still in the row: its GIFs' first frames (the swatches never animate).
      const frames = [...row.querySelectorAll<HTMLElement>('[data-gif]')].map(g => g.querySelector('img')).filter((i): i is HTMLImageElement => !!i && shown(i));
      const next = paletteOf(stills.length ? stills : frames, count);
      setColours(c => c.join('|') === next.join('|') ? c : next);
    };
    read();
    // A picture swapped, uploaded, removed or loaded in the row: read again.
    const mo = new MutationObserver(read);
    mo.observe(row, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'class'] });
    row.addEventListener('load', read, true);
    return () => { mo.disconnect(); row.removeEventListener('load', read, true); };
  }, [count]);
  return <div ref={ref} data-swatches={id} style={{ ...box, display: 'flex', justifyContent: 'center', alignItems: 'flex-start',
    gap, paddingTop: top, boxSizing: 'border-box', pointerEvents: 'none' }}>
    {colours.map((c, i) => <Chip key={i} i={i} colour={c} size={size} radius={radius} />)}
  </div>;
}

/** One chip, glass (the user, 2026-12-07: "a highlight fill ... like a glass morph effect, so it has some layering and
 *  depth"): its colour, a sheen light at the top and shade at the foot, a thin bright
 *  rim, a shade inside its foot and a small shadow under it -- and a diagonal glass streak across it ("like a diagonal
 *  line") -- the colour itself still plain to read. */
function Chip({ i, colour, size, radius }: { i: number; colour: string; size: [number, number]; radius: number }) {
  const [w, h] = size;
  return <div data-swatch={i} data-colour={colour} style={{ position: 'relative', width: w, height: h, borderRadius: radius, flexShrink: 0,
    background: `linear-gradient(170deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0) 45%, rgba(0, 0, 0, 0.16) 100%), ${colour}`,
    boxShadow: 'inset 0 0 0 1.5px rgba(255, 255, 255, 0.38), inset 0 -6px 10px rgba(0, 0, 0, 0.22), inset 0 3px 6px rgba(255, 255, 255, 0.25), 0 6px 14px rgba(0, 0, 0, 0.18), 0 1px 3px rgba(0, 0, 0, 0.12)' }}>
    {/* The highlight: a glass streak corner to corner -- a broad bright line and a thin one beside it. */}
    <div style={{ position: 'absolute', inset: 0, borderRadius: radius, pointerEvents: 'none',
      background: 'linear-gradient(135deg, rgba(255, 255, 255, 0) 30%, rgba(255, 255, 255, 0.5) 38%, rgba(255, 255, 255, 0.5) 44%, '
        + 'rgba(255, 255, 255, 0) 50%, rgba(255, 255, 255, 0) 55%, rgba(255, 255, 255, 0.35) 57%, rgba(255, 255, 255, 0) 60%)' }} />
  </div>;
}

