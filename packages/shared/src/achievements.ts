import type { Reward } from './rewards';

/** Lifetime counters the server maintains for every player. */
export interface Counters {
  played: number;
  won: number;
  cuts: number;
  home: number;
  sixes: number;
  winStreak: number;
  bestWinStreak: number;
  /** Wins in which none of the player's tokens were cut. */
  flawless: number;
}

export const EMPTY_COUNTERS: Counters = { played: 0, won: 0, cuts: 0, home: 0, sixes: 0, winStreak: 0, bestWinStreak: 0, flawless: 0 };

/** Counter deltas produced by one finished game for one player. */
export interface GameStats {
  cuts: number;
  /** Tokens that reached the finish. */
  home: number;
  sixes: number;
  /** Times one of this player's tokens was cut. */
  timesCut: number;
}

/** Games shorter than this many moves do not count toward achievements (prevents instant-leave farming). */
export const MIN_MOVES_FOR_PROGRESS = 10;

export type Tier = 'bronze' | 'silver' | 'gold';
export type AchievementMetric = 'played' | 'won' | 'cuts' | 'home' | 'sixes' | 'bestWinStreak' | 'flawless';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  icon: string;
  tier: Tier;
  metric: AchievementMetric;
  target: number;
  reward: Reward;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-game', title: 'Rookie', description: 'Finish your first game', icon: '🎲', tier: 'bronze', metric: 'played', target: 1, reward: { coins: 50 } },
  { id: 'games-25', title: 'Regular', description: 'Play 25 games', icon: '🎯', tier: 'silver', metric: 'played', target: 25, reward: { coins: 300 } },
  { id: 'games-100', title: 'Veteran', description: 'Play 100 games', icon: '🏅', tier: 'gold', metric: 'played', target: 100, reward: { coins: 1000, diamonds: 5 } },
  { id: 'first-win', title: 'First Victory', description: 'Win a game', icon: '🏆', tier: 'bronze', metric: 'won', target: 1, reward: { coins: 100 } },
  { id: 'wins-10', title: 'Winner', description: 'Win 10 games', icon: '🥇', tier: 'silver', metric: 'won', target: 10, reward: { coins: 500, diamonds: 2 } },
  { id: 'wins-50', title: 'Champion', description: 'Win 50 games', icon: '👑', tier: 'gold', metric: 'won', target: 50, reward: { coins: 2000, diamonds: 10 } },
  { id: 'cuts-10', title: 'Hunter', description: 'Cut 10 opponent tokens', icon: '⚔️', tier: 'bronze', metric: 'cuts', target: 10, reward: { coins: 150 } },
  { id: 'cuts-100', title: 'Assassin', description: 'Cut 100 opponent tokens', icon: '🗡️', tier: 'gold', metric: 'cuts', target: 100, reward: { coins: 1000, diamonds: 5 } },
  { id: 'home-20', title: 'Homecoming', description: 'Bring 20 tokens home', icon: '🏠', tier: 'bronze', metric: 'home', target: 20, reward: { coins: 150 } },
  { id: 'home-200', title: 'Home Builder', description: 'Bring 200 tokens home', icon: '🏰', tier: 'silver', metric: 'home', target: 200, reward: { coins: 800, diamonds: 3 } },
  { id: 'sixes-50', title: 'Lucky Roller', description: 'Roll 50 sixes', icon: '🍀', tier: 'silver', metric: 'sixes', target: 50, reward: { coins: 300 } },
  { id: 'streak-3', title: 'On Fire', description: 'Win 3 games in a row', icon: '🔥', tier: 'silver', metric: 'bestWinStreak', target: 3, reward: { coins: 400, diamonds: 1 } },
  { id: 'streak-5', title: 'Unstoppable', description: 'Win 5 games in a row', icon: '⚡', tier: 'gold', metric: 'bestWinStreak', target: 5, reward: { coins: 1000, diamonds: 5 } },
  { id: 'flawless-1', title: 'Untouchable', description: 'Win a game without being cut', icon: '🛡️', tier: 'silver', metric: 'flawless', target: 1, reward: { coins: 250 } },
  { id: 'flawless-5', title: 'Ghost', description: 'Win 5 games without being cut', icon: '👻', tier: 'gold', metric: 'flawless', target: 5, reward: { coins: 1000, diamonds: 4 } },
];

export const progressOf = (def: AchievementDef, c: Partial<Counters>): number => Math.min(c[def.metric] ?? 0, def.target);

/** Achievements that are complete according to `counters` but not yet unlocked. */
export function evaluateAchievements(counters: Partial<Counters>, unlocked: Iterable<string>): AchievementDef[] {
  const have = new Set(unlocked);
  return ACHIEVEMENTS.filter((d) => !have.has(d.id) && (counters[d.metric] ?? 0) >= d.target);
}

/** Pure counter update for one finished game (the server applies the same rules in a Mongo pipeline). */
export function applyGameToCounters(c: Counters, g: { won: boolean; stats: GameStats }): Counters {
  const winStreak = g.won ? c.winStreak + 1 : 0;
  return {
    played: c.played + 1,
    won: c.won + (g.won ? 1 : 0),
    cuts: c.cuts + g.stats.cuts,
    home: c.home + g.stats.home,
    sixes: c.sixes + g.stats.sixes,
    winStreak,
    bestWinStreak: Math.max(c.bestWinStreak, winStreak),
    flawless: c.flawless + (g.won && g.stats.timesCut === 0 ? 1 : 0),
  };
}
