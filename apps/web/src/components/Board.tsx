'use client';
import { memo, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  BoardThemeStyle, centerTriangle, Color, COLORS, DEFAULT_EQUIPPED, FINISH_TOKEN_SIZE, HOME_COLUMN, itemOf, QUADRANT_ORIGIN,
  START_OFFSET, TRACK_CELLS, TRACK_LEN, tokenPoint, viewTurns,
} from '@ludo/shared';

export const COLOR_HEX: Record<Color, { base: string; light: string; dark: string }> = {
  red: { base: '#ef4444', light: '#fecaca', dark: '#991b1b' },
  green: { base: '#22c55e', light: '#bbf7d0', dark: '#166534' },
  yellow: { base: '#facc15', light: '#fef08a', dark: '#a16207' },
  blue: { base: '#3b82f6', light: '#bfdbfe', dark: '#1e3a8a' },
};

export type TokenLook = 'orb' | 'flat' | 'gem' | 'ring';

interface Paint { background: string; borderRadius?: string; clipPath?: string }

export function tokenPaint(color: Color, look: TokenLook): Paint {
  const c = COLOR_HEX[color];
  switch (look) {
    case 'flat': return { background: c.base, borderRadius: '50%' };
    case 'gem': return { background: `conic-gradient(from 30deg, ${c.light}, ${c.base}, ${c.dark}, ${c.base}, ${c.light})`, clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' };
    case 'ring': return { background: `radial-gradient(circle, #fff 38%, ${c.base} 40%)`, borderRadius: '50%' };
    default: return { background: `radial-gradient(circle at 35% 30%, ${c.light}, ${c.base} 55%, ${c.dark})`, borderRadius: '50%' };
  }
}

export function lookOf(skinId: string | undefined): TokenLook {
  return itemOf(skinId ?? DEFAULT_EQUIPPED.tokenSkin, 'tokenSkin')?.style.look ?? 'orb';
}

const CLASSIC = itemOf('theme-classic', 'boardTheme')!.style;
const WHITE_LINE = 'rgba(255,255,255,0.4)';
const LINE_WIDTH = 0.032; // in cells: about 1px on a phone, deliberately thin and light

const starPoints = (cx: number, cy: number, outer: number, inner: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outer : inner;
    return `${(cx + r * Math.cos(a)).toFixed(3)},${(cy + r * Math.sin(a)).toFixed(3)}`;
  }).join(' ');

/** Small triangle on a start square pointing the way the track runs. */
function arrowPoints(cx: number, cy: number, dx: number, dy: number) {
  const px = -dy;
  const py = dx;
  const pts = [
    [cx + dx * 0.3, cy + dy * 0.3],
    [cx - dx * 0.2 + px * 0.26, cy - dy * 0.2 + py * 0.26],
    [cx - dx * 0.2 - px * 0.26, cy - dy * 0.2 - py * 0.26],
  ];
  return pts.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(' ');
}

const startCells = new Map(COLORS.map((c) => [START_OFFSET[c], c]));
const starCells = new Set(COLORS.map((c) => (START_OFFSET[c] + 8) % TRACK_LEN));

/** Everything that never moves: path, home columns, yards and the centre. Drawn as one crisp 15x15 SVG. */
const Grid = memo(function Grid({ theme }: { theme: BoardThemeStyle }) {
  const insetDark = theme.surface.toLowerCase() !== '#ffffff';
  return (
    <svg viewBox="0 0 15 15" className="absolute inset-0 h-full w-full" shapeRendering="geometricPrecision" aria-hidden="true">
      <rect width="15" height="15" fill={theme.surface} />

      {COLORS.map((c) => {
        const { x, y } = QUADRANT_ORIGIN[c];
        return (
          <g key={c}>
            <rect x={x} y={y} width="6" height="6" fill={COLOR_HEX[c].base} />
            <rect x={x + 1} y={y + 1} width="4" height="4" rx="0.5" fill={theme.yardInner} />
            {[0, 1, 2, 3].map((i) => {
              const p = tokenPoint(c, -1, i);
              return <circle key={i} cx={p.x} cy={p.y} r="0.68" fill={COLOR_HEX[c].light} fillOpacity={insetDark ? 0.35 : 0.9} stroke={COLOR_HEX[c].base} strokeOpacity="0.55" strokeWidth="0.06" />;
            })}
          </g>
        );
      })}

      {TRACK_CELLS.map((cell, i) => {
        const owner = startCells.get(i);
        return (
          <rect key={i} x={cell.col} y={cell.row} width="1" height="1" fill={owner ? COLOR_HEX[owner].base : theme.surface}
            stroke={owner ? WHITE_LINE : theme.cellBorder} strokeWidth={LINE_WIDTH} />
        );
      })}
      {COLORS.map((c) => HOME_COLUMN[c].map((cell, i) => (
        <rect key={`${c}${i}`} x={cell.col} y={cell.row} width="1" height="1" fill={COLOR_HEX[c].base} stroke={WHITE_LINE} strokeWidth={LINE_WIDTH} />
      )))}

      {TRACK_CELLS.map((cell, i) => {
        const cx = cell.col + 0.5;
        const cy = cell.row + 0.5;
        if (startCells.has(i)) {
          const next = TRACK_CELLS[(i + 1) % TRACK_LEN];
          return <polygon key={`a${i}`} points={arrowPoints(cx, cy, next.col - cell.col, next.row - cell.row)} fill="#fff" fillOpacity="0.92" />;
        }
        if (starCells.has(i)) return <polygon key={`s${i}`} points={starPoints(cx, cy, 0.4, 0.17)} fill="#9aa4b2" stroke="#7c8696" strokeWidth="0.03" strokeLinejoin="round" />;
        return null;
      })}

      <rect x="6" y="6" width="3" height="3" fill={theme.surface} stroke={theme.cellBorder} strokeWidth={LINE_WIDTH} />
      {COLORS.map((c) => (
        <polygon key={c} points={centerTriangle(c).map(([x, y]) => `${x},${y}`).join(' ')} fill={COLOR_HEX[c].base} stroke={theme.surface} strokeWidth="0.07" strokeLinejoin="round" />
      ))}
    </svg>
  );
});

export interface BoardProps {
  theme?: BoardThemeStyle;
  looks?: Partial<Record<Color, TokenLook>>;
  tokens: Partial<Record<Color, number[]>>;
  movable: { color: Color; token: number }[];
  cutFlash: { color: Color; token: number; key: number } | null;
  onPick: (token: number) => void;
  /** The local player's colour: the board is turned so it sits in the bottom-left, next to their dice. */
  viewer?: Color | null;
}

const NORMAL = 0.74;
const YARD_SIZE = 0.8;
const STACKED = 0.5;
const STACK_OFFSETS: [number, number][] = [[-0.2, -0.2], [0.2, 0.2], [0.2, -0.2], [-0.2, 0.2]];
/** A distance in board cells as a length: 1% of the board's width is 1 cqw, and the board is 15 cells wide. Independent of the token's own size. */
const cells = (n: number) => `${(n / 15) * 100}cqw`;
const pct = (n: number) => `${(n / 15) * 100}%`;

interface Placed { color: Color; idx: number; x: number; y: number; size: number }

function BoardView({ tokens, movable, cutFlash, onPick, theme = CLASSIC, looks = {}, viewer = null }: BoardProps) {
  const turns = viewTurns(viewer);

  const placed = useMemo(() => {
    const raw: (Placed & { kind: string })[] = [];
    for (const color of COLORS) {
      (tokens[color] ?? []).forEach((rel, idx) => {
        const p = tokenPoint(color, rel, idx);
        raw.push({ color, idx, x: p.x, y: p.y, kind: p.kind, size: p.kind === 'yard' ? YARD_SIZE : p.kind === 'finish' ? FINISH_TOKEN_SIZE : NORMAL });
      });
    }
    // Tokens sharing a track square are shrunk and spread out so every one stays visible and clickable.
    const groups = new Map<string, number[]>();
    raw.forEach((t, i) => {
      if (t.kind !== 'track') return;
      const key = `${t.x},${t.y}`;
      groups.set(key, [...(groups.get(key) ?? []), i]);
    });
    for (const members of groups.values()) {
      if (members.length < 2) continue;
      members.forEach((i, n) => {
        raw[i].x += STACK_OFFSETS[n % 4][0];
        raw[i].y += STACK_OFFSETS[n % 4][1];
        raw[i].size = STACKED;
      });
    }
    return raw;
  }, [tokens]);

  return (
    <div
      className="relative aspect-square w-full rounded-[3.5%] p-[2.8%]"
      style={{
        background: 'linear-gradient(145deg,#b07a45 0%,#7a4e26 45%,#9a6733 100%)',
        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35), 0 18px 40px rgba(0,0,0,.5)',
      }}
    >
      <div
        role="img"
        aria-label="Ludo board"
        className="relative h-full w-full select-none overflow-hidden rounded-[1.6%] [contain:layout_paint]"
        style={{ containerType: 'inline-size', transform: `rotate(${turns * 90}deg)`, boxShadow: `0 0 0 2px ${theme.ring}, 0 0 0 4px rgba(0,0,0,.25)` }}
      >
        <Grid theme={theme} />
        {placed.map((t) => {
            const isMovable = movable.some((m) => m.color === t.color && m.token === t.idx);
            const flash = cutFlash && cutFlash.color === t.color && cutFlash.token === t.idx;
            const c = COLOR_HEX[t.color];
            return (
              <motion.button
                key={`${t.color}${t.idx}`}
                type="button"
                aria-label={`${t.color} token ${t.idx + 1}`}
                disabled={!isMovable}
                onClick={() => onPick(t.idx)}
                initial={false}
                animate={{
                  // Moves with a GPU transform in board units, never by animating layout properties, so a token changing size (when stacked) cannot move it.
                  x: cells(t.x - t.size / 2),
                  y: cells(t.y - t.size / 2),
                  scale: flash ? [1, 1.6, 0.2] : isMovable ? [1, 1.14, 1] : 1,
                  rotate: flash ? [0, 30, -30, 0] : 0,
                  opacity: flash ? [1, 1, 0.3] : 1,
                }}
                transition={{
                  x: { type: 'spring', stiffness: 520, damping: 32, mass: 0.8 },
                  y: { type: 'spring', stiffness: 520, damping: 32, mass: 0.8 },
                  scale: flash ? { duration: 0.45 } : isMovable ? { repeat: Infinity, duration: 0.9 } : { type: 'spring', stiffness: 500, damping: 18 },
                }}
                className={`absolute left-0 top-0 ${isMovable ? 'cursor-pointer' : 'cursor-default'}`}
                style={{
                  width: pct(t.size),
                  height: pct(t.size),
                  willChange: 'transform',
                  ...tokenPaint(t.color, looks[t.color] ?? 'orb'),
                  zIndex: isMovable ? 30 : t.size === STACKED ? 12 : 10,
                  // One consistent finish for every token: crisp white rim, soft inner shading and a drop shadow.
                  boxShadow: [
                    'inset 0 0 0 max(1.5px, 0.55cqw) rgba(255,255,255,.96)',
                    'inset 0 -0.9cqw 1.4cqw rgba(0,0,0,.28)',
                    '0 0.5cqw 1.1cqw rgba(0,0,0,.42)',
                    ...(isMovable ? [`0 0 0 0.7cqw rgba(255,255,255,.9)`, `0 0 2.6cqw 0.9cqw ${c.base}`] : []),
                  ].join(', '),
                }}
              />
            );
        })}
      </div>
    </div>
  );
}

const sameMovable = (a: BoardProps['movable'], b: BoardProps['movable']) => a.length === b.length && a.every((m, i) => m.color === b[i].color && m.token === b[i].token);

/** Re-renders only when something on the board changes (not on every timer tick of the screen around it). */
export const Board = memo(BoardView, (a, b) =>
  a.tokens === b.tokens && a.theme === b.theme && a.looks === b.looks && a.viewer === b.viewer && a.cutFlash === b.cutFlash && sameMovable(a.movable, b.movable));
