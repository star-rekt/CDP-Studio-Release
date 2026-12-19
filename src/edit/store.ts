/** Every change a person makes, kept apart from the composed document.
 *
 *  The document is what the brief says. The edits are what the designer did on
 *  top of it. Keeping them separate means re-reading the brief never discards
 *  the work, and every edit can be shown, undone and exported as a diff
 *  against what the brief asked for. */
import type { GifRecipe } from '../gif/recipe';
import { createContext, useContext } from 'react';
import type { Kind } from '../model/media';
import type { UserMedia } from '../model/userMedia';
import type { Item } from '../model/media';

export type Move = { dx: number; dy: number };
export type Pic = { zone?: string; url?: string; x: number; y: number;
                    scale: number; brightness: number; contrast: number; saturate: number;
                    hidden?: boolean;
                    /** Shown whole in its slot (a cut-out the designer made): fitted, not cropped to fill. */
                    whole?: boolean;
                    /** Crop chosen by smart placement (autoPlace.tsx), not by hand;
                     *  `autoFor` is the src it was solved for, `autoClean` whether
                     *  the subject ended up fully clear of the copy. */
                    auto?: boolean; autoFor?: string; autoClean?: boolean;
                    /** No clean layout existed: the copy took a bottom corner with the
                     *  least overlap. */
                    autoTough?: boolean;
                    /** The copy re-places itself around a hand crop, until the copy
                     *  itself is moved by hand (`autoSig` is how that's told apart). */
                    follow?: boolean; autoSig?: string;
                    /** The PLACEMENT_VERSION that placed it. */
                    autoV?: number };

export const FRESH_PIC: Pic =
  { x: 50, y: 50, scale: 1, brightness: 1, contrast: 1, saturate: 1 };

/** The colour on one element: its type, its fill, or both.
 *
 *  Without this a charcoal pill on a charcoal panel cannot be separated by
 *  anyone -- not the designer and not a proposed fix -- and contrast, which is
 *  the rule assets fail most often, has no remedy at all inside the studio. */
export type Paint = { fg?: string; bg?: string;
  /** The fill reaches this many px past the element's own box (a spread shadow of the fill's colour: nothing moves). */
  pad?: number };

export type GraphicLayer = {
  id: string;
  src: string;
  name: string;
  left: number;
  top: number;
  width: number;
  height: number;
  /** A logo: its slot offers logos (the library's, Figma's vendor logos), not graphics. */
  logo?: true;
  /** A product cut out of its background: its slot offers products, each cut out as it's picked. */
  cutout?: true;
};
/** An added layer's slot: a logo's is a brand slot, a cut-out's a product slot, anything else a mark. */
export const graphicSlot = (assetId: string, layer: Pick<GraphicLayer, 'id' | 'logo' | 'cutout'>) =>
  `${assetId}/graphic/${layer.id}/${layer.logo ? 'brand/0' : layer.cutout ? 'product/0' : 'mark'}`;
/** A cut-out layer's slot. */
export const isCutOutSlot = (slot: string) => /\/graphic\/[^/]+\/product\/0$/.test(slot);
export type CustomTextLayer = { id: string; text: string; left: number; top: number;
  width: number; height: number };

export type Edits = {
  text: Record<string, string>;
  paint: Record<string, Paint>;
  move: Record<string, Move>;
  /** A multiplier on the run's own size, so the design keeps its scale and
   *  the designer still gets the last word on any one line. */
  size: Record<string, number>;
  pic: Record<string, Pic>;
  /** Optional for older campaigns; a manual overlay never rewrites a board. */
  graphics?: Record<string, GraphicLayer[]>;
  customText?: Record<string, CustomTextLayer[]>;
  customBackground?: Record<string, string>;
  /** A photo slot turned into a GIF, by slot id (src/gif/recipe.ts). */
  gif?: Record<string, GifRecipe>;
  /** An element taken off its asset (a social's button, with its words), by id; Restore or Reset brings it back. */
  off?: Record<string, true>;
};

export const EMPTY: Edits = { text: {}, paint: {}, move: {}, size: {}, pic: {},
  graphics: {}, customText: {}, customBackground: {}, gif: {} };

export type Api = {
  edits: Edits;
  library: UserMedia[];
  mode: 'preview' | 'edit';
  selected: string | null;
  select: (id: string | null) => void;
  /** A second, independent selection: shift/cmd-click toggles an id in or out
   *  of it without disturbing `selected`, so a designer can build up a set of
   *  text and graphic layers to align as one block (see `alignGroup` in
   *  `./align.ts`) without losing the single-item panel they already have
   *  open. Never includes a photograph -- `Picture`'s own click is a crop
   *  drag, not a selection, so nothing there ever calls this. */
  selectedGroup: string[];
  toggleGroup: (id: string) => void;
  /** Box-select's own entry point: every id a marquee rectangle swept up,
   *  added at once rather than one `toggleGroup` call per id -- a toggle
   *  would drop anything already in the group that the rectangle happened
   *  to cross again. */
  addToGroup: (ids: string[]) => void;
  /** Replaces the group outright, not merged with what's there -- the
   *  marquee's own live preview calls this on every mouse move so the
   *  highlighted set always matches exactly what the rectangle currently
   *  covers, growing AND shrinking as it's dragged back over something. */
  setGroup: (ids: string[]) => void;
  clearGroup: () => void;
  setText: (id: string, v: string) => void;
  nudge: (id: string, dx: number, dy: number) => void;
  resize: (id: string, scale: number) => void;
  setPic: (id: string, p: Partial<Pic>) => void;
  /** A slot's GIF, or null to make it a photo again. */
  setGif: (id: string, gif: GifRecipe | null) => void;
  setPaint: (id: string, p: Paint) => void;
  addLibrary: (item: { name: string; kind: Kind; file: string; tags: string[] }) => Promise<UserMedia>;
  retagLibrary: (id: string, tags: string[]) => Promise<void>;
  removeLibrary: (id: string) => Promise<void>;
  addGraphic: (assetId: string, item: Item, size: [number, number], custom?: boolean,
    opts?: { logo?: boolean; cutout?: boolean; at?: { left: number; top: number; width: number; height: number } }) => string;
  removeGraphic: (assetId: string, layerId: string) => void;
  addCustomText: (assetId: string, size: [number, number]) => string;
  removeCustomText: (assetId: string, layerId: string) => void;
  setCustomBackground: (assetId: string, colour: string) => void;
  setOff: (id: string, off: boolean) => void;
  reset: (id: string) => void;
  resetAll: () => void;
};

export const Ctx = createContext<Api>(null as unknown as Api);
export const useEdits = () => useContext(Ctx);

export const textOf = (e: Edits, id: string, fallback: string) =>
  e.text[id] !== undefined ? e.text[id] : fallback;
export const moveOf = (e: Edits, id: string): Move => e.move[id] ?? { dx: 0, dy: 0 };
export const sizeOf = (e: Edits, id: string): number => e.size[id] ?? 1;
export const picOf = (e: Edits, id: string): Pic => e.pic[id] ?? FRESH_PIC;
/** A designer's own turn of a graphic, logo or cut-out, in degrees (kept beside its size). */
export const rotOf = (e: Edits, id: string): number => e.size[`${id}/rot`] ?? 0;
export const paintOf = (e: Edits, id: string): Paint => e.paint?.[id] ?? {};
