import type { Nudge } from '../../../../../render/figma/FigmaLayers';

/** The fix loop's per-layer corrections to Figma's render (template lab):
 *  dx/dy px; for text ls (letter spacing px), fs (size factor), lh (line height px). */
export const NUDGE: Record<string, Nudge> = {
  "108:1902": {
    "dy": 9
  },
  "2:637": {
    "dy": -2,
    "lh": -1
  },
  "25:19345": {
    "dy": -2,
    "dx": 1,
    "ls": -0.5,
    "fs": -0.01
  }
};
