import type { Nudge } from '../../../../../render/figma/FigmaLayers';

/** The fix loop's per-layer corrections to Figma's render (template lab):
 *  dx/dy px; for text ls (letter spacing px), fs (size factor), lh (line height px). */
export const NUDGE: Record<string, Nudge> = {
  "2186:2333": {
    "dx": -2
  },
  "2218:2065": {
    "dy": 1
  },
  "2218:2066": {
    "dy": -2,
    "lh": 1
  },
  "2186:2357": {
    "dy": 1,
    "ls": 0.75,
    "fs": 0.02
  },
  "2186:2349": {
    "dy": 1,
    "fs": 0.03,
    "ls": 0.25
  },
  "2186:2346": {
    "dy": -1
  }
};
