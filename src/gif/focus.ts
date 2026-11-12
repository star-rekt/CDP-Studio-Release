/** Where a GIF picture's subject is, and which picture a GIF is paused on for
 *  framing by hand. */
import { useSyncExternalStore } from 'react';
import { analysisFor } from '../model/analysePhoto';

/** The subject's middle, 0-1 across and down: the faces and heads a crop must
 *  keep (photo slots protect the same), else the subject; null when the photo
 *  can't be analysed, which leaves it centred. Analysed once per photo, cached. */
export async function subjectOf(src: string): Promise<{ x: number; y: number } | null> {
  const a = await analysisFor(src);
  if (!a) return null;
  const boxes = a.keep.length ? a.keep : [a.subject];
  const x0 = Math.min(...boxes.map(b => b[0])), y0 = Math.min(...boxes.map(b => b[1]));
  const x1 = Math.max(...boxes.map(b => b[0] + b[2])), y1 = Math.max(...boxes.map(b => b[1] + b[3]));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

/** The picture being framed by hand: its slot and index. The GIF holds on it,
 *  and dragging on the canvas moves the picture instead of the GIF's box. */
let paused: { slot: string; image: number } | null = null;
const listeners = new Set<() => void>();
export const pauseOn = (p: typeof paused) => { paused = p; listeners.forEach(l => l()); };
export const usePaused = (slot: string) => useSyncExternalStore(
  l => { listeners.add(l); return () => listeners.delete(l); },
  () => paused?.slot === slot ? paused.image : undefined);
