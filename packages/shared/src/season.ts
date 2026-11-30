import type { Reward } from './rewards';

export const SEASON_LEVELS = 30;
export const XP_PER_LEVEL = 100;
export const PREMIUM_PRICE_DIAMONDS = 100;
/** Diamonds to buy one level (adds XP_PER_LEVEL season XP). */
export const LEVEL_PRICE_DIAMONDS = 10;
export const MAX_SEASON_XP = SEASON_LEVELS * XP_PER_LEVEL;

export type Track = 'free' | 'premium';
export interface SeasonReward extends Reward { /** Catalog item id granted by this reward. */ item?: string }

/** Season level reached with `xp` (0..SEASON_LEVELS). */
export const levelForXp = (xp: number): number => Math.min(SEASON_LEVELS, Math.max(0, Math.floor(xp / XP_PER_LEVEL)));

/** Season XP a finished game is worth (same scale as account XP). */
export const seasonXpForGame = (won: boolean): number => (won ? 40 : 15);

const PREMIUM_ITEMS: Record<number, string> = { 10: 'frame-season', 20: 'dice-season', 30: 'theme-season' };

/** Reward for a level on a track. Deterministic so client and server always agree. */
export function rewardFor(level: number, track: Track): SeasonReward {
  if (!Number.isInteger(level) || level < 1 || level > SEASON_LEVELS) throw new Error('Invalid season level');
  if (track === 'free') {
    return level % 5 === 0 ? { diamonds: level / 5 } : { coins: 50 + 10 * level };
  }
  const item = PREMIUM_ITEMS[level];
  if (item) return { item, coins: 200 };
  return level % 5 === 0 ? { diamonds: 5 } : { coins: 100 + 25 * level };
}

export interface SeasonProgress {
  xp: number;
  premium: boolean;
  claimedFree: number[];
  claimedPremium: number[];
}

export type ClaimCheck = { ok: true } | { ok: false; reason: string };

/** Whether a reward can be claimed right now. The server re-checks the same rules atomically. */
export function canClaim(p: SeasonProgress, level: number, track: Track): ClaimCheck {
  if (!Number.isInteger(level) || level < 1 || level > SEASON_LEVELS) return { ok: false, reason: 'Invalid level' };
  if (levelForXp(p.xp) < level) return { ok: false, reason: 'Level not reached yet' };
  if (track === 'premium' && !p.premium) return { ok: false, reason: 'Premium pass required' };
  const claimed = track === 'free' ? p.claimedFree : p.claimedPremium;
  if (claimed.includes(level)) return { ok: false, reason: 'Already claimed' };
  return { ok: true };
}

export interface SeasonView {
  id: string;
  number: number;
  name: string;
  startsAt: string;
  endsAt: string;
}

export interface SeasonStatus {
  season: SeasonView | null;
  progress: SeasonProgress;
}
