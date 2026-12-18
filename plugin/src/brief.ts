/** The file the studio exports, and the only contract between the two.
 *
 *  Everything travels inside it: the layers, the photographs as base64, the
 *  vector marks as SVG. That is what lets the plugin ask for no network
 *  access at all -- it can be shared rather than only run from a checkout,
 *  and a campaign can be mailed, archived, or opened next year.
 */
/** The shape a slot is cut to, where it is not a rectangle. */
export type Clip = { path: string; view: [number, number];
                     stroke?: string; strokeWidth?: number };

/** How a layer is drawn besides its paint, in Figma's terms: opacity
 *  (`fade`), a layer blur radius, shadows. */
export type Look = { fade?: number; blur?: number;
  /** A blend mode, as CSS names it (multiply, screen, darken, …). */
  blend?: string;
  shadows?: { x: number; y: number; blur: number; spread?: number; color: string; alpha: number; inner?: boolean }[] };

/** `parent`: the clip layer (its `n`) this layer is drawn inside and cut by. */
export type Layer = ({ parent?: number;
  /** A part that arrives as a component: a button (its label an editable property) or a brand logo, by its slot id. */
  component?: { kind: 'button' | 'logo'; id: string } } & Look & (
  | { n: number; name: string; group?: string; type: 'clip';
      /** An element that cuts what's inside it. Its true box and turn, its
       *  corners, and its outline when it isn't a rectangle. */
      x: number; y: number; width: number; height: number; radius?: number; rotation?: number;
      path?: { path: string; view: [number, number] }; stroke?: string; strokeWidth?: number;
      /** An email's section, and a slice of it: an image of the email team's, set to export as JPG (studio slices.ts). */
      section?: true; slice?: true | 'PNG' }
  | { n: number; name: string; group?: string; type: 'image'; src: string;
      x: number; y: number; width: number; height: number; radius?: number; rotation?: number;
      /** The shape the box is cut to, where it is not a rectangle. Without it
       *  the signature window arrives in Figma as a rectangular photograph
       *  and the staircase that makes the design is simply gone. */
      clip?: Clip;
      /** CSS brightness() the studio draws it with: a white logo shown charcoal. */
      brightness?: number;
      draw: { x: number; y: number; width: number; height: number };
      /** Mirrored left for right (a flipped board section's photo). */
      flip?: boolean }
  | { n: number; name: string; group?: string; type: 'motion';
      /** A GIF: one clipped frame holding the pictures stacked, first at the bottom, each
       *  animated on the timeline by `tracks` (src/gif/motion.ts). `duration` is the loop's. */
      x: number; y: number; width: number; height: number; radius?: number; rotation?: number;
      frames: { src: string; draw: { x: number; y: number; width: number; height: number }; video?: { start: number } }[];
      duration: number; tracks: MotionFrameTracks[] }
  | { n: number; name: string; group?: string; type: 'video';
      /** A slot playing a video clip: the clip (a file in the zip) drawn where the studio draws it, cut to the box. */
      x: number; y: number; width: number; height: number; radius?: number; rotation?: number; src: string; start: number;
      draw: { x: number; y: number; width: number; height: number } }
  | { n: number; name: string; group?: string; type: 'rect';
      /** Its colour ('' when it has only gradients). */
      fill: string;
      /** CSS linear gradients over its colour, topmost first: a CSS angle, and stops placed 0..1 along CSS's
       *  gradient line (the line through the centre at that angle, reaching the box's far corners). */
      gradients?: { angle: number; stops: { color: string; alpha: number; at: number }[] }[];
      opacity?: number; radius?: number; rotation?: number;
      /** A mark from the graphics library, cut to its own path rather than
       *  its bounding box. */
      clip?: { path: string; view: [number, number] };
      x: number; y: number; width: number; height: number }
  | { n: number; name: string; group?: string; type: 'text'; text: string;
      font: string; weight: number; size: number; lineHeight: number;
      letterSpacing: number; colour: string; align: string; underline?: boolean;
      /** Trimmed to its capitals (Figma's cap-height leading trim). */
      trim?: boolean;
      rotation?: number;
      /** Ranges of `text` set differently (a paragraph's bold green code word). */
      runs?: { from: number; to: number; weight?: number; colour?: string }[];
      x: number; y: number; width: number; height: number }));

/** One image's Motion keyframes: `field` is Figma's own KeyframePropertyFieldName, `t` seconds on the
 *  timeline, a vector value for SCALE_XY and a number for the rest. */
export type MotionKeyframe = { t: number; value: number | { x: number; y: number };
  easing: 'LINEAR' | 'EASE_IN_AND_OUT' | 'HOLD' };
export type MotionFrameTracks = { index: number;
  tracks: { field: 'TRANSLATION_X' | 'TRANSLATION_Y' | 'OPACITY' | 'SCALE_XY'; keyframes: MotionKeyframe[] }[] };

export type Variant = {
  id: string; name: string; width: number; height: number; layers: Layer[];
};

export type Doc = {
  schema: 'sac-studio/1';
  project: { id: string; name: string; revision: string };
  fontsNeeded: string[];
  variants: Variant[];
  /** src -> base64. Decode in the plugin to avoid a huge number-array message. */
  assets: Record<string, string>;
  /** src -> svg source, for marks that should arrive as editable paths. */
  vectors: Record<string, string>;
  /** The video clips the zip carries beside this file, by name (videos/…). */
  videos?: string[];
  /** The face each family and weight is drawn with in the studio, by name ("Flama 550" -> "Book"). */
  faces?: Record<string, string>;
};
