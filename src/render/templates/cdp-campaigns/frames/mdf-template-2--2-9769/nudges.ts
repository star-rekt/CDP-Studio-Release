import type { Nudge } from '../../../../../render/figma/FigmaLayers';

/** The fix loop's per-layer corrections to Figma's render (template lab):
 *  dx/dy px; for text ls (letter spacing px), fs (size factor), lh (line height px). */
export const NUDGE: Record<string, Nudge> = {
  "2:9784": {
    "dy": -2,
    "ls": -1
  },
  "24:17083": {
    "dy": -1
  },
  "2:9778": {
    "dy": 3,
    "dx": -1,
    "lh": 1
  },
  "2:9788": {
    "dy": -2,
    "lh": -1
  },
  "24:17087": {
    "dy": -2
  },
  "24:17014": {
    "dy": -2,
    "lh": -1
  },
  "17:11541": {
    "dy": -2
  }
};
