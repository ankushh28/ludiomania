import { describe, expect, it } from 'vitest';
import {
  applyMove, applyRoll, chooseBotMove, createGame, dropPlayer, GameState, legalMoves,
  RuleError, skipTurn, absolutePosition, isSafe, FINISH, YARD,
} from '../src/engine';
import { TRACK_CELLS, cellFor } from '../src/board';

const players = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ userId: `u${i}`, name: `P${i}`, isBot: false }));
const dice = (v: number) => () => (v - 1) / 6 + 0.01;

function withDice(s: GameState, v: number): GameState {
  return applyRoll(s, dice(v)).state;
}

describe('setup', () => {
  it('seats 2 players opposite each other', () => {
    expect(createGame(players(2)).seats.map((s) => s.color)).toEqual(['red', 'yellow']);
  });
  it('rejects invalid player counts', () => {
    expect(() => createGame(players(1))).toThrow(RuleError);
    expect(() => createGame(players(5))).toThrow(RuleError);
  });
});

describe('dice and entry', () => {
  it('passes the turn when no token can move', () => {
    const r = applyRoll(createGame(players(2)), dice(3));
    expect(r.state.turn).toBe(1);
    expect(r.state.phase).toBe('roll');
    expect(r.events.some((e) => e.type === 'skipped')).toBe(true);
  });
  it('enters a token only on a six and grants an extra turn', () => {
    let s = withDice(createGame(players(2)), 6);
    expect(legalMoves(s)).toEqual([0, 1, 2, 3]);
    s = applyMove(s, 0).state;
    expect(s.tokens.red![0]).toBe(0);
    expect(s.turn).toBe(0);
    expect(s.phase).toBe('roll');
  });
  it('forfeits the turn after three consecutive sixes', () => {
    let s = createGame(players(2));
    s = applyMove(withDice(s, 6), 0).state;
    s = applyMove(withDice(s, 6), 0).state;
    const r = applyRoll(s, dice(6));
    expect(r.events.some((e) => e.type === 'skipped' && e.reason === 'three-sixes')).toBe(true);
    expect(r.state.turn).toBe(1);
  });
  it('rejects illegal actions', () => {
    const s = createGame(players(2));
    expect(() => applyMove(s, 0)).toThrow(RuleError);
    const rolled = withDice(s, 6);
    expect(() => applyRoll(rolled, dice(1))).toThrow(RuleError);
    expect(() => applyMove(rolled, 9)).toThrow(RuleError);
  });
  it('dice values stay within 1..6 for extreme rand values', () => {
    const val = (r: ReturnType<typeof applyRoll>) => (r.events[0] as { value: number }).value;
    expect(val(applyRoll(createGame(players(2)), () => 0))).toBe(1);
    expect(val(applyRoll(createGame(players(2)), () => 0.999999))).toBe(6);
  });
});

describe('cutting and safe squares', () => {
  const setup = (redRel: number, yellowRel: number): GameState => {
    const s = createGame(players(2));
    s.tokens.red![0] = redRel;
    s.tokens.yellow![0] = yellowRel;
    return s;
  };

  it('cuts an opposing token on a normal square and grants an extra turn', () => {
    // red rel 2 -> abs 2 ; yellow rel 28 -> abs 54%52 = 2
    const s0 = setup(1, 28);
    const r = applyMove(withDice(s0, 1), 0);
    expect(r.state.tokens.yellow![0]).toBe(YARD);
    expect(r.events.some((e) => e.type === 'cut')).toBe(true);
    expect(r.state.turn).toBe(0);
  });
  it('does not cut on a safe (star) square', () => {
    // red rel 7 -> abs 8 (star); yellow rel 34 -> abs 60%52 = 8
    const s0 = setup(7, 34);
    const r = applyMove(withDice(s0, 1), 0);
    expect(isSafe(absolutePosition('red', 8)!)).toBe(true);
    expect(r.state.tokens.yellow![0]).toBe(34);
    expect(r.state.turn).toBe(1);
  });
  it('master mode blocks entering the home column before a cut', () => {
    const s = createGame(players(2), 'master');
    s.tokens.red![0] = 48;
    expect(legalMoves({ ...s, dice: 3 }, 3)).not.toContain(0);
    s.hasCut.red![0] = true;
    expect(legalMoves({ ...s, dice: 3 }, 3)).toContain(0);
  });
});

describe('finishing', () => {
  it('requires an exact roll to finish', () => {
    const s = createGame(players(2));
    s.tokens.red![0] = 54;
    expect(legalMoves({ ...s, dice: 3 }, 3)).not.toContain(0);
    expect(legalMoves({ ...s, dice: 2 }, 2)).toContain(0);
  });
  it('ends a 2-player game when one finishes all tokens', () => {
    const s = createGame(players(2));
    s.tokens.red = [FINISH, FINISH, FINISH, 55];
    const r = applyMove(withDice(s, 1), 3);
    expect(r.state.phase).toBe('finished');
    expect(r.state.rankings).toEqual(['red', 'yellow']);
  });
  it('keeps playing in a 4-player game after the first winner', () => {
    const s = createGame(players(4));
    s.tokens.red = [FINISH, FINISH, FINISH, 55];
    const r = applyMove(withDice(s, 1), 3);
    expect(r.state.phase).toBe('roll');
    expect(r.state.rankings).toEqual(['red']);
    expect(r.state.turn).not.toBe(0);
  });
});

describe('abandon and timeout', () => {
  it('awards the win to the last player standing', () => {
    const r = dropPlayer(createGame(players(2)), 'red');
    expect(r.state.phase).toBe('finished');
    expect(r.state.rankings).toEqual(['yellow', 'red']);
  });
  it('dropping the current player advances the turn in 3-player games', () => {
    const r = dropPlayer(createGame(players(3)), 'red');
    expect(r.state.turn).toBe(1);
  });
  it('skipTurn moves to the next player', () => {
    expect(skipTurn(createGame(players(2))).state.turn).toBe(1);
  });
});

describe('stalemate', () => {
  it('ends a Master-mode game where nobody can ever enter home, ranking the players', () => {
    let s = createGame(players(2), 'master');
    // Both players' tokens are parked just before the home column and nobody has cut anything.
    s.tokens.red = [50, 50, 50, 50];
    s.tokens.yellow = [50, 50, 50, 50];
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    let events: ReturnType<typeof applyRoll>['events'] = [];
    for (let i = 0; i < 1000 && s.phase !== 'finished'; i++) {
      const r = applyRoll(s, rnd);
      s = r.state;
      events = r.events;
    }
    expect(s.phase).toBe('finished');
    expect(events.some((e) => e.type === 'stalemate')).toBe(true);
    expect([...s.rankings].sort()).toEqual(['red', 'yellow']);
  });

  it('a real move resets the idle counter', () => {
    const s = createGame(players(2));
    s.idleRolls = 10;
    const moved = applyMove(withDice(s, 6), 0).state;
    expect(moved.idleRolls).toBe(0);
  });

  it('does not trigger in a normal classic game', () => {
    let seed = 99;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let g = 0; g < 20; g++) {
      let s = createGame(players(4));
      let stalemate = false;
      for (let i = 0; i < 20000 && s.phase !== 'finished'; i++) {
        const r = applyRoll(s, rnd);
        stalemate ||= r.events.some((e) => e.type === 'stalemate');
        s = r.state;
        if (s.phase === 'move') s = applyMove(s, chooseBotMove(s)).state;
      }
      expect(stalemate).toBe(false);
      expect(s.phase).toBe('finished');
    }
  });
});

describe('bot', () => {
  it('prefers cutting over a plain advance', () => {
    const s = createGame(players(2));
    s.tokens.red = [1, 20, YARD, YARD];
    s.tokens.yellow![0] = 28; // abs 2
    const rolled = withDice(s, 1);
    expect(chooseBotMove(rolled)).toBe(0);
  });
  it('always plays a legal move over a full random game', () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    let s = createGame(players(4));
    for (let i = 0; i < 20000 && s.phase !== 'finished'; i++) {
      s = applyRoll(s, rnd).state;
      if (s.phase === 'move') s = applyMove(s, chooseBotMove(s)).state;
    }
    expect(s.phase).toBe('finished');
    expect(s.rankings).toHaveLength(4);
  });
});

describe('board geometry', () => {
  it('has 52 unique, adjacent track cells', () => {
    expect(TRACK_CELLS).toHaveLength(52);
    expect(new Set(TRACK_CELLS.map((c) => `${c.col},${c.row}`)).size).toBe(52);
    for (let i = 0; i < 52; i++) {
      const a = TRACK_CELLS[i];
      const b = TRACK_CELLS[(i + 1) % 52];
      expect(Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row))).toBe(1);
    }
  });
  it('places each color entry on its own start cell', () => {
    expect(cellFor('green', 0, 0)).toEqual({ col: 8, row: 1 });
    expect(cellFor('yellow', 0, 0)).toEqual({ col: 13, row: 8 });
    expect(cellFor('blue', 0, 0)).toEqual({ col: 6, row: 13 });
  });
});
