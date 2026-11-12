import type { Nudge } from '../../../../../render/figma/FigmaLayers';

/** The fix loop's per-layer corrections to Figma's render (template lab):
 *  dx/dy px; for text ls (letter spacing px), fs (size factor), lh (line height px). */
export const NUDGE: Record<string, Nudge> = {
  "1:5331": {
    "dy": 2,
    "dx": -2,
    "lh": 1
  },
  "1:5348": {
    "dy": -2
  },
  "I1:5507;5256:7971": {
    "dy": 2,
    "lh": 2
  },
  "I1:5507;5256:7973": {
    "dy": 1,
    "ls": 0.25,
    "lh": 2
  },
  "I1:5507;5256:7972": {
    "dy": 1,
    "dx": -1
  }
};
