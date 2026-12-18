/** Each email template's spacing, set to one rhythm board by board (the user, 2026-12-18: Blake Hedges's 30 px -- his
 *  rebuild of a product row, BC26_0516 Figma 46:5123 -- and "top and bottom space for each element should be equal
 *  within a section"), written down here, not guessed at drawing time: every space in a section 30 px -- above its
 *  first part, between its parts (a header's title to its line keeps the type's 35), and under its last. Every part
 *  kept; a tile the board misplaces put back on its frame.
 *  By design, then by board layer: a frame's padding (top, right, bottom, left), a column's room before each part and
 *  after the last (`gaps`, `tail`), a height, or a move (`dx`, `dy`: the layer and all it holds). A design listed here
 *  is drawn so, and isn't capped by the general rule (Cdp.tsx). Design 2 is the pilot. */
export type SpacingPatch = { pad?: [number, number, number, number]; gaps?: number[]; tail?: number; h?: number; dx?: number; dy?: number };

export const SPACING: Record<string, Record<string, SpacingPatch>> = {
  'design-2': {
    // The three product rows' headers: 30 above the title, 30 under the line (75 on the board).
    '1:10098': { pad: [30, 130, 30, 130] }, '1:10148': { pad: [30, 130, 30, 130] }, '1:10376': { pad: [30, 130, 30, 130] },
    // Durable Down Hoodie: its swatch chips 30 under the photos -- the band keeps its board size (its slot draws the
    // chips 92 px into it), drawn up by the room above the chips and closed up by the room below them (265 - 92 - 81);
    // its two buttons 30 under the chips and 30 above the row's foot.
    '1:10096': { gaps: [0, 0, 30 - 92], tail: -(265 - 92 - 81) }, '1:10142': { pad: [30, 0, 30, 0] },
    // Fitz Roy: the same (chips 85 px into a 250 band), its button placed freely on the board -- 30 down in its row,
    // the row 30 + 114 + 30 tall.
    '1:10146': { gaps: [0, 0, 30 - 85], tail: -(250 - 85 - 81) }, '1:10196': { dy: 30 }, '1:10195': { h: 174 },
    // Lightweight Reversible Down Sweater Cardigan: the same -- and its large photo (a GIF's two frames) put back on its
    // tile frame: the board has it 52 px low and 8 px left of the frame, out of line with the tiles beside it.
    '1:10374': { gaps: [0, 0, 30 - 85], tail: -(250 - 85 - 81) }, '1:10414': { dy: 30 }, '1:10413': { h: 174 },
    '1:10401': { dx: 8, dy: -52 }, '31:4771': { dx: 8, dy: -52 },
    // The body copy under the hero: 30 above and below its words (57 on the board).
    '1:10085': { pad: [30, 75, 30, 75] },
    // The closing button: 30 above and below it (75 on the board).
    '1:10252': { pad: [30, 0, 30, 0] },
  },
  'design-4': {
    // The goggles rows (Ciasma, Tarsal): the header frame holds the title, its line and the photo block -- 30 above
    // the title, 35 title to line, 30 line to photos, 30 under the photos (75 / 35 / 35 / 75 on the board); then the
    // swatches, and the buttons 30 under them and 30 above the row's foot (75 and 75 / 111).
    '2015:14929': { gaps: [30, 35, 30], tail: 30 }, '2015:14950': { pad: [30, 0, 30, 0] },
    '2015:14956': { gaps: [30, 35, 30], tail: 30 }, '2037:2664': { pad: [30, 0, 30, 0] },
  },
  'design-1': {
    // The body copy under the hero: 30 above and below its words (57 on the board).
    '1:5341': { pad: [30, 75, 30, 75] },
    // The product grid: 30 above and below its tiles (75 / 105, and a 35 band inside, on the board); its tiles' own
    // gutters as designed.
    '27:4310': { pad: [30, 0, 30, 0] }, '27:4311': { pad: [0, 0, 0, 0] },
    // The closing button: 30 above and below (75).
    '27:4323': { pad: [30, 0, 30, 0] },
  },
  'design-3': {
    // The body copy: 30 above and below (80 / 40); the button after it 30 above and below (0 / 80).
    '2094:5772': { pad: [30, 0, 30, 0] }, '2094:5774': { pad: [30, 0, 30, 0] },
    // The spec with its arrows: 30 above and below its art (17 / 51); the sale card: 30 round it (15) -- its words
    // over its photo placed as designed.
    '2094:5776': { gaps: [30], tail: 30 }, '2094:5791': { gaps: [30], tail: 30 },
  },
  'design-5': {
    // The product collage: 30 above and below (60) -- its frame held to that (it keeps the board's 1100 otherwise).
    '2016:2943': { pad: [30, 0, 30, 0], h: 30 + 965 + 30 },
    // "Build the foundation": 30 above its title and under its words (its title sat on the section's top edge) -- its
    // frames 60 taller for that, before its button comes out (copyButtons: the button's 293 px go with it).
    '2016:2958': { pad: [30, 0, 30, 0], h: 616 + 60 }, '2016:2957': { h: 616 + 60 },
    // (The "All new from" backdrop and the helmet's spec are drawn over their photos: placed as designed.)
  },
  'design-6': {
    // The body copy: 30 above and below (100 / 60); the closing button 30 above and below (0 / 75).
    '2:9787': { gaps: [30], tail: 30 }, '2:9822': { gaps: [30], tail: 30 },
    // (The photo cards, words over their photos with torn edges meeting card to card: placed as designed.)
  },
  'design-7': {
    // Each row: 30 above its title (75 on the first row's board), 30 under its line; its button (the board's text link,
    // a button now) with 30 above and 30 below it -- its band 30 + 114 + 30 (141 on the board).
    '167:4824': { pad: [30, 130, 30, 130] }, '167:4828': { h: 174 },
    '167:4834': { pad: [30, 130, 30, 130] }, '167:4838': { h: 174 },
    '167:4844': { pad: [30, 130, 30, 130] }, '167:4848': { h: 174 },
    '167:4854': { pad: [30, 130, 30, 130] }, '167:4858': { h: 174 },
    '167:4864': { pad: [30, 130, 30, 130] }, '167:4868': { h: 174 },
    // "More New Arrivals": 30 above its title, 30 above and below its tiles (75 / 69), 30 under its button (75); the
    // tiles' own gutters as designed.
    '167:4738': { pad: [30, 130, 0, 130] }, '167:4741': { pad: [30, 0, 30, 0] }, '167:4745': { pad: [0, 0, 30, 0] },
  },
};
