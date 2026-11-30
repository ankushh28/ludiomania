import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, applyGameToCounters, Counters, EMPTY_COUNTERS, evaluateAchievements, progressOf } from '../src';

const stats = { cuts: 0, home: 0, sixes: 0, timesCut: 0 };
const play = (c: Counters, won: boolean, s = {}) => applyGameToCounters(c, { won, stats: { ...stats, ...s } });

describe('achievements', () => {
  it('has unique ids and positive targets', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    ACHIEVEMENTS.forEach((a) => expect(a.target).toBeGreaterThan(0));
  });

  it('unlocks nothing for a new player and the first-game one after a game', () => {
    expect(evaluateAchievements(EMPTY_COUNTERS, [])).toEqual([]);
    const ids = evaluateAchievements(play(EMPTY_COUNTERS, false), []).map((a) => a.id);
    expect(ids).toEqual(['first-game']);
  });

  it('never re-unlocks something already unlocked', () => {
    const c = play(EMPTY_COUNTERS, true);
    const first = evaluateAchievements(c, []).map((a) => a.id);
    expect(first).toEqual(expect.arrayContaining(['first-game', 'first-win', 'flawless-1']));
    expect(evaluateAchievements(c, first)).toEqual([]);
  });

  it('tracks win streaks and resets them on a loss', () => {
    let c = EMPTY_COUNTERS;
    for (let i = 0; i < 3; i++) c = play(c, true);
    expect(c.winStreak).toBe(3);
    expect(evaluateAchievements(c, []).map((a) => a.id)).toContain('streak-3');
    c = play(c, false);
    expect(c.winStreak).toBe(0);
    expect(c.bestWinStreak).toBe(3);
  });

  it('flawless wins require not being cut', () => {
    expect(play(EMPTY_COUNTERS, true, { timesCut: 1 }).flawless).toBe(0);
    expect(play(EMPTY_COUNTERS, false).flawless).toBe(0);
    expect(play(EMPTY_COUNTERS, true).flawless).toBe(1);
  });

  it('accumulates cuts, tokens home and sixes', () => {
    const c = play(play(EMPTY_COUNTERS, false, { cuts: 4, home: 2, sixes: 7 }), true, { cuts: 6, home: 4, sixes: 5 });
    expect([c.cuts, c.home, c.sixes]).toEqual([10, 6, 12]);
    expect(evaluateAchievements(c, []).map((a) => a.id)).toContain('cuts-10');
  });

  it('caps displayed progress at the target', () => {
    const def = ACHIEVEMENTS.find((a) => a.id === 'cuts-10')!;
    expect(progressOf(def, { cuts: 3 })).toBe(3);
    expect(progressOf(def, { cuts: 99 })).toBe(10);
    expect(progressOf(def, {})).toBe(0);
  });
});
