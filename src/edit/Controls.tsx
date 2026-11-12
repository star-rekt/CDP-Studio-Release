/** The controls any selected thing shares: how big it is, and what colour.
 *
 *  They lived inside the text branch of the panel, so adding a library panel
 *  for logos and marks took them away — selecting a mark gave you the twenty-
 *  two graphics and lost the size slider you had been using on it. A control
 *  that belongs to more than one kind of selection belongs in neither of them.
 */
import { useEffect, useState } from 'react';
import { useEdits, paintOf, sizeOf, moveOf, rotOf } from './store';
import { alignGroup, type Align } from './align';

/** Backcountry's colours (Style Guide 2026, BC26_0001: screen values; the print-only
 *  Gearhead Green is left out). Sale Red is the guide's printed hex. */
const PALETTE: [string, string][] = [
  ['Hilo Black', '#121212'], ['White', '#FFFFFF'], ['Gearhead Green', '#36827F'],
  ['Burnt Orange', '#DB6626'], ['Sandstone', '#F4EDE1'],
  ['Moab Red', '#9E4026'], ['Goat Gold', '#D68C26'], ['Sale Red', '#B20000'],
  ['Dark Grey', '#333333'], ['Medium Grey', '#CACACA'], ['Light Grey', '#E8E5E5'],
];

export function Swatches({ id, fill = true, type = true }: {
  id: string; fill?: boolean; type?: boolean;
}) {
  const api = useEdits();
  const p = paintOf(api.edits, id);
  const row = (kind: 'fg' | 'bg', label: string) => (
    <div className="swatches">
      <span>{label}</span>
      {PALETTE.map(([name, hex]) => (
        <button key={name} title={`${label} ${name}`}
                className={p[kind] === hex ? 'on' : ''}
                style={{ background: hex }}
                onClick={() => api.setPaint(id, { [kind]: hex })} />
      ))}
      <button className={'clear' + (p[kind] ? '' : ' on')} title="Back to the template's own"
              onClick={() => api.setPaint(id, { [kind]: undefined })}>&times;</button>
    </div>
  );
  return <>{type && row('fg', 'Type')}{fill && row('bg', 'Fill')}</>;
}

export const SIZE_MIN = 0.4, SIZE_MAX = 2.5;

/** A visible text field for every React text layer. At canvas zoom, clicking
 * and typing into a CTA can look like clicking a flattened image; this field
 * makes the same edit discoverable without changing the template component. */
export function TextRow({ id }: { id: string }) {
  const api = useEdits();
  const [value, setValue] = useState('');
  useEffect(() => {
    const element = [...document.querySelectorAll<HTMLElement>('.ed[data-id]')]
      .find(node => node.dataset.id === id);
    setValue(api.edits.text[id] ?? element?.innerText ?? '');
  }, [id, api.edits.text[id]]);
  return <label>Text
    <textarea value={value} rows={Math.max(2, Math.min(5, value.split('\n').length))}
      onChange={event => { setValue(event.target.value); api.setText(id, event.target.value); }} />
  </label>;
}

/** A graphic, logo or cut-out turned about its centre: a slider, and steps of 15°. */
export function RotateRow({ id }: { id: string }) {
  const api = useEdits();
  const at = rotOf(api.edits, id);
  const set = (v: number) => api.resize(`${id}/rot`, Math.round(((v + 540) % 360 - 180) * 10) / 10);
  return <>
    <label>
      <span>Rotate<b>{at.toFixed(0)}°</b></span>
      <input type="range" min={-180} max={180} step={1} value={at} onChange={e => set(Number(e.target.value))} />
    </label>
    <div className="nudge">
      <button onClick={() => set(at - 15)}>−15°</button>
      <button onClick={() => set(at + 15)}>+15°</button>
      <button onClick={() => set(0)}>0°</button>
    </div>
  </>;
}

export function SizeRow({ id }: { id: string }) {
  const api = useEdits();
  const at = sizeOf(api.edits, id);
  const set = (v: number) =>
    api.resize(id, Math.max(SIZE_MIN, Math.min(SIZE_MAX, Math.round(v * 100) / 100)));
  return (
    <>
      <label>
        <span>Scale<b>{at.toFixed(2)}×</b></span>
        <input type="range" min={SIZE_MIN} max={SIZE_MAX} step={0.01} value={at}
               onChange={e => set(Number(e.target.value))} />
      </label>
      <div className="nudge">
        {[-0.1, -0.02, +0.02, +0.1].map(d => (
          <button key={d} onClick={() => set(at + d)}>{d > 0 ? '+' : ''}{d}</button>
        ))}
      </div>
    </>
  );
}

/** The layers a designer has selected (shift/cmd-click, or a box-select),
 *  and the three alignments they can apply. By default, layers sharing a
 *  row (two runs on one line, a button's label on its own pill) move
 *  together, and every separate row then aligns independently against the
 *  same margin or centre line -- a badge, a title, an offer line, a date
 *  line and a CTA all land flush in one click without piling two layers
 *  that share a line on top of each other (see `alignGroup` in
 *  `./align.ts`). "Move everything as one block" is the rarer opt-in, for
 *  when even separate-looking rows should keep whatever stagger they
 *  already have and only the selection's own outer edge should move.
 *  Picking exactly which layers move is the designer's job either way:
 *  build the selection, then drop anything from the list below that
 *  shouldn't move before aligning. Listed with a remove button each, since a
 *  highlighted outline on the canvas is easy to lose track of once there are
 *  four or five of them. */
export function GroupRow() {
  const api = useEdits();
  const ids = api.selectedGroup;
  if (!ids.length) return null;
  const align = (a: Align) => alignGroup(ids, a, api.edits, api.nudge, false);
  return <section className="group-row">
    <h4>{ids.length} selected</h4>
    <div className="group-align">
      <button onClick={() => align('left')}>Left</button>
      <button onClick={() => align('center')}>Centre</button>
      <button onClick={() => align('right')}>Right</button>
    </div>
    <button onClick={api.clearGroup}>Clear</button>
  </section>;
}

export function PositionRow({ id }: { id: string }) {
  const api = useEdits();
  const { dx, dy } = moveOf(api.edits, id);
  return <div className="position-row">
    <label>X offset (px)
      <input type="number" step="1" value={Math.round(dx)}
        onChange={e => api.nudge(id, Number(e.target.value) || 0, dy)} />
    </label>
    <label>Y offset (px)
      <input type="number" step="1" value={Math.round(dy)}
        onChange={e => api.nudge(id, dx, Number(e.target.value) || 0)} />
    </label>
  </div>;
}
