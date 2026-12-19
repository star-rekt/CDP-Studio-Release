import { createContext, createElement, useMemo, useState, type ReactNode } from 'react';

/** A slot the designer has sized (a logo at 1.5x) reports the room it is drawn in, so the auto-layout frame it is in
 *  gives it: in a flow, the slot's cell takes that room and what follows flows down or round it -- as resizing a layer
 *  does in Figma's auto layout. A slot placed absolutely in a column (ignoring its flow) reports the span it covers
 *  (`top`, in its parent's px), and the column gives it a spacer so the words under it flow below. */
export type Fit = { w: number; h: number; top?: number };
export const CellFit = createContext<((box: Fit | undefined) => void) | null>(null);


/** Room a logo's drawn box needs among the words laid out beside it in a frame with no auto layout: from `y0` (the board's
 *  y of the first of the words it would reach) the board opens `by` px (what is below moves down by it, what spans it grows
 *  by it) -- FigmaLayers, insertSpace. A slot reports it for its layer (`SlotLayerId`); `applied` is what is open now. */
export type Room = { y0: number; centre: number; by: number; /** How many times room was opened at this size (capped). */ tries?: number;
  /** The overlap measured before the last opening, and how much that opening added: an opening that didn't reduce the
   *  overlap is given back. */ last?: number; added?: number;
  /** (A text's room, FigmaLayers: the words and lines it was measured at -- drawn anew, it is measured from scratch -- and
   *  how many of its openings were for a picture.) */ words?: string; opens?: number };
export const SlotLayerId = createContext<string | null>(null);
export const LogoRoom = createContext<{ applied: Record<string, Room>; set: (layer: string, room: Room | undefined) => void } | null>(null);

/** A section's room state, held above its board so the frame can take the height the room needs (useFrameHeight). */
export function RoomsProvider({ children }: { children: ReactNode }) {
  const [applied, setApplied] = useState<Record<string, Room>>({});
  const value = useMemo(() => ({ applied, set: (layer: string, room: Room | undefined) => setApplied(m => {
    const had = m[layer]; if (had?.y0 === room?.y0 && had?.by === room?.by && had?.centre === room?.centre && had?.words === room?.words && had?.added === room?.added) return m;
    const n = { ...m }; if (room) n[layer] = room; else delete n[layer]; return n; }) }), [applied]);
  return createElement(LogoRoom.Provider, { value }, children);
}
