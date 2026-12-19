import { createContext } from 'react';
/** A picture slot that is its own cell in a column (a section kept to one rhythm): the room its picture leaves above and below
 *  itself, reported so the cell gives it up -- the section's gaps are then counted to the picture, not the slot. */
export const TrimCell = createContext<((top: number, bottom: number) => void) | null>(null);
