import type { Nudge } from '../../../../../render/figma/FigmaLayers';

/** The fix loop's per-layer corrections to Figma's render (template lab):
 *  dx/dy px; for text ls (letter spacing px), fs (size factor), lh (line height px). */
export const NUDGE: Record<string, Nudge> = {
  "29:3286": {
    "dx": 1
  },
  "29:3293": {
    "dx": 1
  },
  "1:10074": {
    "dy": 3,
    "dx": -2,
    "lh": 1
  },
  "1:10100": {
    "dy": -2,
    "ls": 0.5
  },
  "1:10378": {
    "dy": -2,
    "dx": -1,
    "ls": 0.5
  },
  "I1:10254;5256:7969": {
    "dx": 1
  },
  "1:10150": {
    "dy": -2,
    "dx": 2,
    "ls": 0.5
  },
  "1:10401": {
    "dx": 1
  },
  "31:4771": {
    "dx": 1
  },
  "1:10123": {
    "dx": 1
  },
  "1:10092": {
    "dy": -2,
    "dx": 1,
    "lh": -1
  },
  "1:10124": {
    "dx": 1
  }
};
