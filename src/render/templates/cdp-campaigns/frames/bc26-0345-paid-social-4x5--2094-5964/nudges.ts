import type { Nudge } from '../../../../../render/figma/FigmaLayers';

/** The fix loop's per-layer corrections to Figma's render (template lab):
 *  dx/dy px; for text ls (letter spacing px), fs (size factor), lh (line height px). */
export const NUDGE: Record<string, Nudge> = {
  "2094:5985": {
    "dy": -2,
    "ls": 0.75,
    "fs": 0.01,
    "lh": -2
  },
  "2094:5982": {
    "dy": 1
  },
  "2094:5984": {
    "dy": 1
  },
  "2094:5977": {
    "dy": -1
  }
};
