export type Color = 'red' | 'green' | 'yellow' | 'blue';
export const COLORS: Color[] = ['red', 'green', 'yellow', 'blue'];

/** Absolute track length and per-color entry offsets (clockwise). */
export const TRACK_LEN = 52;
export const START_OFFSET: Record<Color, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
/** Start squares plus the star squares (start + 8). Tokens here cannot be cut. */
export const SAFE_ABS = [0, 8, 13, 21, 26, 34, 39, 47];

/** Token positions: -1 yard, 0..50 shared track (relative), 51..55 home column, 56 finished. */
export const YARD = -1;
export const LAST_TRACK = 50;
export const HOME_COL_START = 51;
export const FINISH = 56;

export type GameMode = 'classic' | 'master';
export type Phase = 'roll' | 'move' | 'finished';

export interface Seat {
  color: Color;
  userId: string;
  name: string;
  isBot: boolean;
}

export interface GameState {
  seats: Seat[];
  mode: GameMode;
  tokens: Partial<Record<Color, number[]>>;
  /** Master mode: a token must have cut an opponent before entering its home column. */
  hasCut: Partial<Record<Color, boolean[]>>;
  turn: number;
  dice: number | null;
  consecutiveSixes: number;
  phase: Phase;
  rankings: Color[];
  out: Color[];
  version: number;
  /** Consecutive rolls (all players) with no legal move; used to detect a stalemate. */
  idleRolls: number;
}

export type GameEvent =
  | { type: 'rolled'; color: Color; value: number }
  | { type: 'moved'; color: Color; token: number; from: number; to: number }
  | { type: 'cut'; color: Color; token: number; by: Color }
  | { type: 'finishedToken'; color: Color; token: number }
  | { type: 'skipped'; color: Color; reason: 'no-moves' | 'three-sixes' | 'timeout' }
  | { type: 'ranked'; color: Color; rank: number }
  | { type: 'left'; color: Color }
  | { type: 'stalemate' }
  | { type: 'gameOver'; rankings: Color[] };

export interface StepResult {
  state: GameState;
  events: GameEvent[];
}

export class RuleError extends Error {}

export function seatColorsFor(count: number): Color[] {
  if (count === 2) return ['red', 'yellow'];
  if (count === 3) return ['red', 'green', 'yellow'];
  if (count === 4) return [...COLORS];
  throw new RuleError('Ludo supports 2 to 4 players');
}

export function createGame(
  players: { userId: string; name: string; isBot: boolean }[],
  mode: GameMode = 'classic',
): GameState {
  const colors = seatColorsFor(players.length);
  const seats: Seat[] = players.map((p, i) => ({ ...p, color: colors[i] }));
  const tokens: GameState['tokens'] = {};
  const hasCut: GameState['hasCut'] = {};
  for (const s of seats) {
    tokens[s.color] = [YARD, YARD, YARD, YARD];
    hasCut[s.color] = [false, false, false, false];
  }
  return { seats, mode, tokens, hasCut, turn: 0, dice: null, consecutiveSixes: 0, phase: 'roll', rankings: [], out: [], version: 0, idleRolls: 0 };
}

export function currentSeat(state: GameState): Seat {
  return state.seats[state.turn];
}

/** Absolute track square for a relative position, or null off the shared track. */
export function absolutePosition(color: Color, rel: number): number | null {
  if (rel < 0 || rel > LAST_TRACK) return null;
  return (START_OFFSET[color] + rel) % TRACK_LEN;
}

export function isSafe(abs: number): boolean {
  return SAFE_ABS.includes(abs);
}

export function canMoveToken(state: GameState, color: Color, idx: number, dice: number): boolean {
  const pos = state.tokens[color]![idx];
  if (pos === FINISH) return false;
  if (pos === YARD) return dice === 6;
  const target = pos + dice;
  if (target > FINISH) return false;
  if (state.mode === 'master' && !state.hasCut[color]![idx] && target >= HOME_COL_START) return false;
  return true;
}

export function legalMoves(state: GameState, dice = state.dice): number[] {
  if (dice === null) return [];
  const color = currentSeat(state).color;
  return [0, 1, 2, 3].filter((i) => canMoveToken(state, color, i, dice));
}

function clone(state: GameState): GameState {
  return structuredClone(state);
}

function isActive(state: GameState, color: Color): boolean {
  return !state.rankings.includes(color) && !state.out.includes(color);
}

function advanceTurn(s: GameState): void {
  s.dice = null;
  s.consecutiveSixes = 0;
  s.phase = 'roll';
  for (let i = 1; i <= s.seats.length; i++) {
    const next = (s.turn + i) % s.seats.length;
    if (isActive(s, s.seats[next].color)) {
      s.turn = next;
      return;
    }
  }
}

function checkGameOver(s: GameState, events: GameEvent[]): void {
  const active = s.seats.filter((x) => isActive(s, x.color));
  if (active.length > 1) return;
  for (const a of active) {
    s.rankings.push(a.color);
    events.push({ type: 'ranked', color: a.color, rank: s.rankings.length });
  }
  for (const c of [...s.out].reverse()) s.rankings.push(c);
  s.phase = 'finished';
  s.dice = null;
  events.push({ type: 'gameOver', rankings: [...s.rankings] });
}

/**
 * Rolls in a row, across all players, with no legal move before the game is declared a stalemate.
 * Can only happen in Master mode, where tokens may be unable to ever enter the home column.
 */
export const STALEMATE_ROLLS_PER_SEAT = 30;

const progress = (s: GameState, c: Color) => s.tokens[c]!.reduce((n, p) => n + (p === YARD ? 0 : p + 1), 0);

/** Ends the game; remaining players are ranked by how far their tokens have travelled. */
function endByStalemate(s: GameState, events: GameEvent[]): void {
  events.push({ type: 'stalemate' });
  const active = s.seats.filter((x) => isActive(s, x.color)).sort((a, b) => progress(s, b.color) - progress(s, a.color));
  for (const a of active) {
    s.rankings.push(a.color);
    events.push({ type: 'ranked', color: a.color, rank: s.rankings.length });
  }
  for (const c of [...s.out].reverse()) s.rankings.push(c);
  s.phase = 'finished';
  s.dice = null;
  events.push({ type: 'gameOver', rankings: [...s.rankings] });
}

/** Roll with an injected random source in [0,1). The server passes a CSPRNG. */
export function applyRoll(prev: GameState, rand: () => number): StepResult {
  if (prev.phase !== 'roll') throw new RuleError('Not in roll phase');
  const s = clone(prev);
  const events: GameEvent[] = [];
  const color = currentSeat(s).color;
  const value = 1 + Math.floor(rand() * 6);
  s.dice = value;
  s.version++;
  events.push({ type: 'rolled', color, value });

  if (value === 6) s.consecutiveSixes++;
  if (s.consecutiveSixes >= 3) {
    events.push({ type: 'skipped', color, reason: 'three-sixes' });
    advanceTurn(s);
    return { state: s, events };
  }
  if (legalMoves(s, value).length === 0) {
    events.push({ type: 'skipped', color, reason: 'no-moves' });
    s.idleRolls++;
    if (s.idleRolls >= STALEMATE_ROLLS_PER_SEAT * s.seats.length) {
      endByStalemate(s, events);
      return { state: s, events };
    }
    advanceTurn(s);
    return { state: s, events };
  }
  s.phase = 'move';
  return { state: s, events };
}

export function applyMove(prev: GameState, tokenIdx: number): StepResult {
  if (prev.phase !== 'move' || prev.dice === null) throw new RuleError('Not in move phase');
  if (!Number.isInteger(tokenIdx) || tokenIdx < 0 || tokenIdx > 3) throw new RuleError('Invalid token');
  if (!legalMoves(prev).includes(tokenIdx)) throw new RuleError('Illegal move');

  const s = clone(prev);
  const events: GameEvent[] = [];
  const color = currentSeat(s).color;
  const dice = s.dice!;
  const toks = s.tokens[color]!;
  const from = toks[tokenIdx];
  const to = from === YARD ? 0 : from + dice;
  toks[tokenIdx] = to;
  s.version++;
  s.idleRolls = 0;
  events.push({ type: 'moved', color, token: tokenIdx, from, to });

  let cutSomeone = false;
  const abs = absolutePosition(color, to);
  if (abs !== null && !isSafe(abs)) {
    for (const other of s.seats) {
      if (other.color === color) continue;
      const ot = s.tokens[other.color]!;
      ot.forEach((p, j) => {
        if (absolutePosition(other.color, p) === abs) {
          ot[j] = YARD;
          s.hasCut[other.color]![j] = false;
          events.push({ type: 'cut', color: other.color, token: j, by: color });
          cutSomeone = true;
        }
      });
    }
    if (cutSomeone) s.hasCut[color]![tokenIdx] = true;
  }

  const reachedFinish = to === FINISH;
  if (reachedFinish) events.push({ type: 'finishedToken', color, token: tokenIdx });

  if (toks.every((p) => p === FINISH)) {
    s.rankings.push(color);
    events.push({ type: 'ranked', color, rank: s.rankings.length });
  }

  checkGameOver(s, events);
  if (s.phase === 'finished') return { state: s, events };

  const extra = (dice === 6 || cutSomeone || reachedFinish) && isActive(s, color);
  if (extra) {
    if (dice !== 6) s.consecutiveSixes = 0;
    s.dice = null;
    s.phase = 'roll';
  } else {
    advanceTurn(s);
  }
  return { state: s, events };
}

/** Called when the current player ran out of time: roll-and-play is handled by the caller. */
export function skipTurn(prev: GameState): StepResult {
  if (prev.phase === 'finished') throw new RuleError('Game finished');
  const s = clone(prev);
  const color = currentSeat(s).color;
  advanceTurn(s);
  s.version++;
  return { state: s, events: [{ type: 'skipped', color, reason: 'timeout' }] };
}

/** Remove a player (abandon). Their tokens leave the board. */
export function dropPlayer(prev: GameState, color: Color): StepResult {
  if (prev.phase === 'finished' || !isActive(prev, color)) return { state: prev, events: [] };
  const s = clone(prev);
  const events: GameEvent[] = [{ type: 'left', color }];
  const wasTurn = currentSeat(s).color === color;
  s.out.push(color);
  s.tokens[color] = [YARD, YARD, YARD, YARD];
  s.version++;
  checkGameOver(s, events);
  if (s.phase !== 'finished' && wasTurn) advanceTurn(s);
  return { state: s, events };
}

/** Heuristic bot: finish > cut > enter > escape danger > advance leader. */
export function chooseBotMove(state: GameState): number {
  const moves = legalMoves(state);
  if (moves.length === 0) throw new RuleError('No legal moves');
  const color = currentSeat(state).color;
  const dice = state.dice!;
  const toks = state.tokens[color]!;

  const dangerAt = (abs: number | null): boolean => {
    if (abs === null || isSafe(abs)) return false;
    for (const o of state.seats) {
      if (o.color === color) continue;
      for (const p of state.tokens[o.color]!) {
        const oa = absolutePosition(o.color, p);
        if (oa === null) continue;
        const d = (abs - oa + TRACK_LEN) % TRACK_LEN;
        if (d >= 1 && d <= 6) return true;
      }
    }
    return false;
  };

  let best = moves[0];
  let bestScore = -Infinity;
  for (const i of moves) {
    const from = toks[i];
    const to = from === YARD ? 0 : from + dice;
    const abs = absolutePosition(color, to);
    let score = to; // prefer advancing leaders
    if (to === FINISH) score += 1000;
    if (to >= HOME_COL_START) score += 50;
    if (abs !== null && !isSafe(abs)) {
      const victim = state.seats.some(
        (o) => o.color !== color && state.tokens[o.color]!.some((p) => absolutePosition(o.color, p) === abs),
      );
      if (victim) score += 500;
    }
    if (from === YARD) score += 300;
    if (abs !== null && isSafe(abs)) score += 40;
    if (dangerAt(abs)) score -= 120;
    if (from >= 0 && dangerAt(absolutePosition(color, from))) score += 80;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
