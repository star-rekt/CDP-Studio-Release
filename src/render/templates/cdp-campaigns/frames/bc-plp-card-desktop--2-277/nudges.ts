import type { Nudge } from '../../../../../render/figma/FigmaLayers';

/** The fix loop's per-layer corrections to Figma's render (template lab):
 *  dx/dy px; for text ls (letter spacing px), fs (size factor), lh (line height px). */
export const NUDGE: Record<string, Nudge> = {
  "2:11340": {
    "dy": -1
  },
  "2:11339": {
    "dy": -2,
    "lh": -2
  },
  "I2:11341;1:906": {
    "dy": -2
  }
};
