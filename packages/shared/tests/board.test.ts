import { describe, expect, it } from 'vitest';
import {
  CENTER_INSET, centerTriangle, cellFor, COLORS, FINISH, FINISH_TOKEN_SIZE, HOME_COLUMN, QUADRANT_ORIGIN, screenCorner,
  TRACK_CELLS, tokenPoint, viewTurns, YARD, YARD_CELLS,
} from '../src';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Distance from p to the line through a and b, positive when p is on the same side as `inside`. */
function edgeDistance(p: [number, number], a: [number, number], b: [number, number], inside: [number, number]) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  const side = (q: [number, number]) => ((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / len;
  return side(p) * Math.sign(side(inside));
}

describe('yard', () => {
  it('centres the four token spots inside the white yard box', () => {
    for (const c of COLORS) {
      const pts = [0, 1, 2, 3].map((i) => tokenPoint(c, YARD, i));
      const { x, y } = QUADRANT_ORIGIN[c];
      const mean = { x: pts.reduce((n, p) => n + p.x, 0) / 4, y: pts.reduce((n, p) => n + p.y, 0) / 4 };
      expect(mean.x).toBeCloseTo(x + 3, 6); // the yard box spans quadrant + 1 .. + 5, so its centre is + 3
      expect(mean.y).toBeCloseTo(y + 3, 6);
      for (const p of pts) {
        expect(p.x).toBeGreaterThan(x + 1);
        expect(p.x).toBeLessThan(x + 5);
        expect(p.y).toBeGreaterThan(y + 1);
        expect(p.y).toBeLessThan(y + 5);
      }
      expect(dist(pts[0], pts[1])).toBeCloseTo(2, 6);
      expect(dist(pts[0], pts[2])).toBeCloseTo(2, 6);
    }
  });

  it('keeps cellFor consistent with tokenPoint', () => {
    for (const c of COLORS) for (let i = 0; i < 4; i++) {
      const cell = YARD_CELLS[c][i];
      const p = tokenPoint(c, YARD, i);
      expect([cell.col + 0.5, cell.row + 0.5]).toEqual([p.x, p.y]);
      expect(cellFor(c, YARD, i)).toEqual(cell);
    }
  });
});

describe('finished tokens', () => {
  it('get four separate slots per colour that all lie inside that colour\'s triangle', () => {
    const r = FINISH_TOKEN_SIZE / 2;
    for (const c of COLORS) {
      const pts = [0, 1, 2, 3].map((i) => tokenPoint(c, FINISH, i));
      const tri = centerTriangle(c);
      const centroid: [number, number] = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3];
      for (const p of pts) {
        expect(p.kind).toBe('finish');
        for (let e = 0; e < 3; e++) {
          const d = edgeDistance([p.x, p.y], tri[e], tri[(e + 1) % 3], centroid);
          expect(d, `${c} slot clears triangle edge ${e}`).toBeGreaterThanOrEqual(r);
        }
      }
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(dist(pts[i], pts[j])).toBeGreaterThanOrEqual(FINISH_TOKEN_SIZE - 1e-9);
    }
  });

  it('never put tokens of different colours on top of each other', () => {
    const all = COLORS.flatMap((c) => [0, 1, 2, 3].map((i) => tokenPoint(c, FINISH, i)));
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(dist(all[i], all[j])).toBeGreaterThanOrEqual(FINISH_TOKEN_SIZE - 1e-9);
  });

  it('leave white space around the centre triangles', () => {
    expect(CENTER_INSET).toBeGreaterThan(0.15);
    for (const c of COLORS) for (const [x, y] of centerTriangle(c)) {
      expect(x).toBeGreaterThanOrEqual(6);
      expect(x).toBeLessThanOrEqual(9);
      expect(y).toBeGreaterThanOrEqual(6);
      expect(y).toBeLessThanOrEqual(9);
    }
    // corner points sit inside the 3x3 square by exactly the inset
    expect(centerTriangle('red')[0]).toEqual([6 + CENTER_INSET, 6 + CENTER_INSET]);
  });
});

describe('track tokens', () => {
  it('are centred on their cell', () => {
    expect(tokenPoint('red', 0, 0)).toEqual({ x: TRACK_CELLS[0].col + 0.5, y: TRACK_CELLS[0].row + 0.5, kind: 'track' });
    expect(tokenPoint('green', 51, 2)).toEqual({ x: HOME_COLUMN.green[0].col + 0.5, y: HOME_COLUMN.green[0].row + 0.5, kind: 'track' });
  });
});

describe('board orientation', () => {
  it('uses the Ludo Star arrangement when there is no viewer', () => {
    const t = viewTurns(undefined);
    expect(['green', 'yellow', 'blue', 'red'].map((c) => screenCorner(c as never, t))).toEqual([0, 1, 2, 3]); // TL, TR, BR, BL
  });

  it('puts the viewer\'s colour in the bottom-left, keeping the clockwise order', () => {
    const clockwiseFromBottomLeft = ['red', 'green', 'yellow', 'blue'] as const; // BL -> TL -> TR -> BR
    for (const viewer of COLORS) {
      const t = viewTurns(viewer);
      expect(screenCorner(viewer, t)).toBe(3);
      const start = clockwiseFromBottomLeft.indexOf(viewer);
      const order = [0, 1, 2, 3].map((k) => clockwiseFromBottomLeft[(start + k) % 4]);
      // going clockwise on screen from the viewer (BL -> TL -> TR -> BR) visits the colours in turn order
      expect(order.map((c) => screenCorner(c, t))).toEqual([3, 0, 1, 2]);
    }
  });
});
