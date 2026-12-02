/** Account XP needed per level. */
export const XP_PER_LEVEL = 100;

export interface Reward { coins?: number; diamonds?: number; xp?: number }

export interface SpinPrize extends Reward { label: string; weight: number }

/** Wheel segments in display order. Weights are relative probabilities. */
export const SPIN_PRIZES: SpinPrize[] = [
  { label: '50 coins', coins: 50, weight: 28 },
  { label: '100 coins', coins: 100, weight: 22 },
  { label: '25 XP', xp: 25, weight: 14 },
  { label: '200 coins', coins: 200, weight: 14 },
  { label: '1 diamond', diamonds: 1, weight: 10 },
  { label: '500 coins', coins: 500, weight: 6 },
  { label: '3 diamonds', diamonds: 3, weight: 4 },
  { label: '1000 coins', coins: 1000, weight: 2 },
];

export const SPIN_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const EXTRA_SPIN_DIAMONDS = 5;

/** Weighted pick; `rand` must be in [0,1). Returns the segment index. */
export function pickPrize(rand: number, prizes: SpinPrize[] = SPIN_PRIZES): number {
  const total = prizes.reduce((n, p) => n + p.weight, 0);
  let r = Math.min(Math.max(rand, 0), 0.999999999) * total;
  for (let i = 0; i < prizes.length; i++) {
    r -= prizes[i].weight;
    if (r < 0) return i;
  }
  return prizes.length - 1;
}

export type MissionMetric = 'played' | 'won';
export interface MissionDef { id: string; title: string; metric: MissionMetric; target: number; reward: Reward }

export const MISSIONS: MissionDef[] = [
  { id: 'play-1', title: 'Play 1 game', metric: 'played', target: 1, reward: { coins: 50 } },
  { id: 'play-3', title: 'Play 3 games', metric: 'played', target: 3, reward: { coins: 150, xp: 20 } },
  { id: 'win-1', title: 'Win a game', metric: 'won', target: 1, reward: { coins: 200, diamonds: 1 } },
  { id: 'win-3', title: 'Win 3 games', metric: 'won', target: 3, reward: { coins: 500, diamonds: 3 } },
];

export interface MissionView extends MissionDef { progress: number; claimed: boolean }

/** `YYYY-MM-DD` in UTC; missions reset when this changes. */
export const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
