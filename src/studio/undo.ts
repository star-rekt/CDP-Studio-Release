/** Undo and redo for a campaign: Cmd+Z (Ctrl+Z) takes the campaign back a step,
 *  Cmd+Shift+Z forward again -- any change, edits, sections, designs or
 *  assets. A run of changes (a drag, a slider, a nudge held down) is one step.
 *  Typing in a field or a line of copy keeps that field's own undo. */
import { useEffect, useRef } from 'react';
import type { Sheet } from '../sheet/types';

/** Changes closer together than this are one step. */
const RUN_MS = 600;
const STEPS = 100;

export function useUndo(sheet: Sheet | null, setSheet: (s: Sheet) => void) {
  const past = useRef<Sheet[]>([]), future = useRef<Sheet[]>([]);
  const last = useRef<Sheet | null>(null), at = useRef(0), restoring = useRef(false);

  useEffect(() => {
    if (!sheet || (last.current && last.current.id !== sheet.id)) { past.current = []; future.current = []; }
    if (restoring.current) { restoring.current = false; last.current = sheet; return; }
    if (sheet && last.current && last.current.id === sheet.id && last.current !== sheet) {
      const now = Date.now();
      // The state before a run of changes is the step to go back to.
      if (now - at.current > RUN_MS) { past.current.push(last.current); if (past.current.length > STEPS) past.current.shift(); }
      future.current = [];
      at.current = now;
    }
    last.current = sheet;
  }, [sheet]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
      const from = e.shiftKey ? future.current : past.current, to = e.shiftKey ? past.current : future.current;
      const step = from.pop();
      if (!step || !last.current) return;
      e.preventDefault();
      to.push(last.current);
      restoring.current = true;
      at.current = 0;
      setSheet({ ...step, updatedAt: new Date().toISOString() });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [setSheet]);
}
