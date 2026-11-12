import type { Nudge } from '../../../../../render/figma/FigmaLayers';

/** The fix loop's per-layer corrections to Figma's render (template lab):
 *  dx/dy px; for text ls (letter spacing px), fs (size factor), lh (line height px). */
export const NUDGE: Record<string, Nudge> = {
  "2094:5616": {
    "dy": -1
  },
  "2094:5618": {
    "dy": -2,
    "lh": -1
  },
  "2094:5638": {
    "dy": -1
  },
  "2094:5635": {
    "dy": -1,
    "dx": -1
  },
  "2094:5639": {
    "dy": -1
  },
  "2094:5640": {
    "dy": -1
  }
};
