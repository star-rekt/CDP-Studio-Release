import type { Nudge } from '../../../../../render/figma/FigmaLayers';

/** The fix loop's per-layer corrections to Figma's render (template lab):
 *  dx/dy px; for text ls (letter spacing px), fs (size factor), lh (line height px). */
export const NUDGE: Record<string, Nudge> = {
  "2015:14562": {
    "dy": 3,
    "dx": -2,
    "fs": 0.01,
    "ls": -0.25
  },
  "2015:14959": {
    "dy": -3,
    "dx": 1,
    "ls": 0.25,
    "fs": 0.01,
    "lh": -1
  },
  "2015:14932": {
    "dy": -3,
    "ls": 0.5
  },
  "2036:2621": {
    "dx": 1
  },
  "2036:2604": {
    "dx": 1
  },
  "2264:2674": {
    "dy": -3
  }
};
