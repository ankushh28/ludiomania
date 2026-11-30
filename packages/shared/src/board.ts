import { Color, COLORS, FINISH, HOME_COL_START, START_OFFSET, TRACK_LEN, YARD } from './engine';

export type Cell = { col: number; row: number };

/** The 52 shared squares on a 15x15 grid, clockwise from red's entry square. */
export const TRACK_CELLS: Cell[] = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0], [8, 0],
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7], [14, 8],
  [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14], [6, 14],
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7], [0, 6],
].map(([col, row]) => ({ col, row }));

export const HOME_COLUMN: Record<Color, Cell[]> = {
  red: [1, 2, 3, 4, 5].map((c) => ({ col: c, row: 7 })),
  green: [1, 2, 3, 4, 5].map((r) => ({ col: 7, row: r })),
  yellow: [13, 12, 11, 10, 9].map((c) => ({ col: c, row: 7 })),
  blue: [13, 12, 11, 10, 9].map((r) => ({ col: 7, row: r })),
};

/** Top-left corner of each color's 6x6 yard quadrant (engine orientation: red TL, green TR, yellow BR, blue BL). */
export const QUADRANT_ORIGIN: Record<Color, { x: number; y: number }> = {
  red: { x: 0, y: 0 },
  green: { x: 9, y: 0 },
  yellow: { x: 9, y: 9 },
  blue: { x: 0, y: 9 },
};

/**
 * Yard parking spots. The white yard box spans 1..5 inside a 6x6 quadrant, so its centre is 3;
 * the four spots sit at 2 and 4 on each axis, which makes them symmetric inside the box.
 * (Expressed as fractional cells whose centres are at quadrant + 2 / + 4.)
 */
export const YARD_CELLS: Record<Color, Cell[]> = Object.fromEntries(
  COLORS.map((c) => {
    const { x, y } = QUADRANT_ORIGIN[c];
    return [c, [[2, 2], [4, 2], [2, 4], [4, 4]].map(([dx, dy]) => ({ col: x + dx - 0.5, row: y + dy - 0.5 }))];
  }),
) as Record<Color, Cell[]>;

/** White margin between the 3x3 centre square and the coloured triangles. */
export const CENTER_INSET = 0.24;
/** Diameter (in cells) of a token that has reached the centre. */
export const FINISH_TOKEN_SIZE = 0.36;

/** Unit vector pointing from each colour's home column towards the centre. */
const TOWARD_CENTER: Record<Color, { x: number; y: number }> = {
  red: { x: 1, y: 0 },
  green: { x: 0, y: 1 },
  yellow: { x: -1, y: 0 },
  blue: { x: 0, y: -1 },
};

/** Corners of the coloured centre triangle for a colour (cell units). */
export function centerTriangle(color: Color): [number, number][] {
  const a = 6 + CENTER_INSET;
  const b = 9 - CENTER_INSET;
  switch (color) {
    case 'red': return [[a, a], [a, b], [7.5, 7.5]];
    case 'green': return [[a, a], [b, a], [7.5, 7.5]];
    case 'yellow': return [[b, a], [b, b], [7.5, 7.5]];
    case 'blue': return [[a, b], [b, b], [7.5, 7.5]];
  }
}

/** [depth from the square's outer edge, sideways offset] for each of a colour's four finished tokens. */
const FINISH_SLOTS: [number, number][] = [
  [CENTER_INSET + 0.3, -0.42], [CENTER_INSET + 0.3, 0.42], // wide row near the triangle's base
  [CENTER_INSET + 0.8, -0.185], [CENTER_INSET + 0.8, 0.185], // narrow row towards the apex
];

export interface TokenPoint {
  /** Centre of the token, in cell units (0..15). */
  x: number;
  y: number;
  kind: 'yard' | 'track' | 'finish';
}

/** Centre of a token for a relative position. Finished tokens get four separate slots inside their triangle. */
export function tokenPoint(color: Color, rel: number, tokenIdx: number): TokenPoint {
  if (rel === FINISH) {
    const u = TOWARD_CENTER[color];
    const perp = { x: -u.y, y: u.x };
    const [depth, side] = FINISH_SLOTS[tokenIdx];
    const edge = { x: 7.5 - u.x * 1.5, y: 7.5 - u.y * 1.5 };
    return { x: edge.x + u.x * depth + perp.x * side, y: edge.y + u.y * depth + perp.y * side, kind: 'finish' };
  }
  const c = cellFor(color, rel, tokenIdx);
  return { x: c.col + 0.5, y: c.row + 0.5, kind: rel === YARD ? 'yard' : 'track' };
}

/** Grid cell for a token at a relative position (fractional for yard spots). */
export function cellFor(color: Color, rel: number, tokenIdx: number): Cell {
  if (rel === YARD) return YARD_CELLS[color][tokenIdx];
  if (rel === FINISH) {
    const p = tokenPoint(color, FINISH, tokenIdx);
    return { col: p.x - 0.5, row: p.y - 0.5 };
  }
  if (rel >= HOME_COL_START) return HOME_COLUMN[color][rel - HOME_COL_START];
  return TRACK_CELLS[(START_OFFSET[color] + rel) % TRACK_LEN];
}

/** Every cell a token passes, in order, when travelling from -> to (for tile-by-tile animation). */
export function pathCells(color: Color, from: number, to: number, tokenIdx: number): Cell[] {
  if (from === YARD) return [cellFor(color, 0, tokenIdx)];
  const out: Cell[] = [];
  for (let p = from + 1; p <= to; p++) out.push(cellFor(color, p, tokenIdx));
  return out;
}

/** Screen corners, clockwise from top-left. */
export type Corner = 0 | 1 | 2 | 3; // TL, TR, BR, BL

const ENGINE_CORNER: Record<Color, Corner> = { red: 0, green: 1, yellow: 2, blue: 3 };
/** Quarter turns (clockwise) that put each colour in the bottom-left corner, relative to the reference layout. */
const TURNS_TO_BOTTOM_LEFT: Record<Color, number> = { red: 0, blue: 1, yellow: 2, green: 3 };

/**
 * Quarter turns (clockwise) to rotate the engine layout by for a given viewer. With no viewer the board shows the
 * classic Ludo Star arrangement (green top-left, yellow top-right, blue bottom-right, red bottom-left); with a
 * viewer, their colour is rotated into the bottom-left, next to their dice.
 */
export function viewTurns(viewer?: Color | null): number {
  return (3 + (viewer ? TURNS_TO_BOTTOM_LEFT[viewer] : 0)) % 4;
}

/** Which screen corner a colour's yard ends up in after rotating by `turns` quarter turns. */
export function screenCorner(color: Color, turns: number): Corner {
  return ((ENGINE_CORNER[color] + turns) % 4) as Corner;
}
