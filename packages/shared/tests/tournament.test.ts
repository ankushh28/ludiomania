import { describe, expect, it } from 'vitest';
import {
  advance, bracketSize, buildBracket, champion, computePayouts, isComplete, placements, readyMatches, roundName, seedOrder,
} from '../src';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

/** Plays every ready match, the lower seed number always winning, until finished. */
function playOut(players: string[]) {
  let b = buildBracket(players);
  const rank = (id: string) => players.indexOf(id);
  for (let guard = 0; guard < 100 && !isComplete(b); guard++) {
    for (const { round, index } of readyMatches(b)) {
      const m = b[round][index];
      b = advance(b, round, index, rank(m.a!) < rank(m.b!) ? m.a! : m.b!);
    }
  }
  return b;
}

describe('seeding', () => {
  it('computes standard orders', () => {
    expect(seedOrder(2)).toEqual([1, 2]);
    expect(seedOrder(4)).toEqual([1, 4, 2, 3]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });
  it('rounds bracket size up to a power of two', () => {
    expect([2, 3, 4, 5, 8, 9, 16].map(bracketSize)).toEqual([2, 4, 4, 8, 8, 16, 16]);
  });
});

describe('buildBracket', () => {
  it('has the right shape and no byes for a full field', () => {
    const b = buildBracket(ids(8));
    expect(b.map((r) => r.length)).toEqual([4, 2, 1]);
    expect(b[0].every((m) => m.a && m.b && !m.bye)).toBe(true);
    expect(readyMatches(b)).toHaveLength(4);
  });
  it('gives byes to the top seeds and advances them immediately', () => {
    const b = buildBracket(ids(5)); // size 8, 3 byes
    expect(b[0].filter((m) => m.bye)).toHaveLength(3);
    const byeWinners = b[0].filter((m) => m.bye).map((m) => m.winner).sort();
    expect(byeWinners).toEqual(['p1', 'p2', 'p3']);
    // p4 vs p5 is played in round 0, and p2 vs p3 are both already through to round 1
    expect(readyMatches(b).map((r) => `${r.round}:${r.index}`).sort()).toEqual(['0:1', '1:1']);
  });
  it('handles 2 and 3 players', () => {
    expect(buildBracket(ids(2)).map((r) => r.length)).toEqual([1]);
    const three = buildBracket(ids(3));
    expect(three[0].filter((m) => m.bye)).toHaveLength(1);
    expect(three[1][0].a).toBe('p1');
  });
  it('rejects bad input', () => {
    expect(() => buildBracket(['a'])).toThrow();
    expect(() => buildBracket(['a', 'a'])).toThrow();
  });
});

describe('advance', () => {
  it('moves winners up and rejects invalid results', () => {
    let b = buildBracket(ids(4));
    expect(() => advance(b, 1, 0, 'p1')).toThrow(/not ready/);
    const m = b[0][0];
    expect(() => advance(b, 0, 0, 'zzz')).toThrow(/not in this match/);
    b = advance(b, 0, 0, m.a!);
    expect(b[1][0].a).toBe(m.a);
    expect(() => advance(b, 0, 0, m.b!)).toThrow(/already/);
  });
  it('does not mutate its input', () => {
    const b = buildBracket(ids(4));
    const snap = JSON.stringify(b);
    advance(b, 0, 0, b[0][0].a!);
    expect(JSON.stringify(b)).toBe(snap);
  });
});

describe('full tournaments', () => {
  for (const n of [2, 3, 4, 5, 7, 8, 13, 16]) {
    it(`completes with ${n} players and a valid champion`, () => {
      const players = ids(n);
      const b = playOut(players);
      expect(isComplete(b)).toBe(true);
      expect(champion(b)).toBe('p1');
      const p = placements(b);
      expect(p.first).toBe('p1');
      expect(p.second).not.toBe(p.first);
    });
  }
  it('semifinal losers share third place', () => {
    const p = placements(playOut(ids(8)));
    expect(p.third).toHaveLength(2);
    expect(new Set([p.first, p.second, ...p.third]).size).toBe(4);
  });
  it('a bye is not a semifinal loss', () => {
    // 3 players: p1 gets a bye into the final, so only one real semifinal was played.
    expect(placements(playOut(ids(3))).third).toHaveLength(1);
  });
});

describe('payouts', () => {
  it('always distributes exactly the pool', () => {
    for (const n of [2, 3, 4, 5, 8, 16]) {
      for (const pool of [0, 1, 99, 1000, 12345]) {
        const out = computePayouts(pool, n, placements(playOut(ids(n))));
        expect(Object.values(out).reduce((a, b) => a + b, 0)).toBe(pool);
      }
    }
  });
  it('splits 60/25/7.5/7.5 for a full field', () => {
    const out = computePayouts(1000, 8, placements(playOut(ids(8))));
    expect(Object.values(out).sort((a, b) => b - a)).toEqual([600, 250, 75, 75]);
  });
  it('pays only the winner in a 2-player event', () => {
    expect(computePayouts(100, 2, placements(playOut(ids(2))))).toEqual({ p1: 100 });
  });
});

describe('roundName', () => {
  it('names the last rounds', () => {
    expect([0, 1, 2].map((r) => roundName(r, 3))).toEqual(['Quarterfinals', 'Semifinals', 'Final']);
  });
});
