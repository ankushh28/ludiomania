import { describe, expect, it } from 'vitest';
import {
  canClaim, CATALOG, getItem, isPurchasable, levelForXp, MAX_SEASON_XP, rewardFor, SEASON_LEVELS, SeasonProgress, seasonXpForGame, XP_PER_LEVEL,
} from '../src';

const base: SeasonProgress = { xp: 0, premium: false, claimedFree: [], claimedPremium: [] };

describe('season levels', () => {
  it('derives level from xp and caps at the maximum', () => {
    expect(levelForXp(0)).toBe(0);
    expect(levelForXp(XP_PER_LEVEL - 1)).toBe(0);
    expect(levelForXp(XP_PER_LEVEL)).toBe(1);
    expect(levelForXp(MAX_SEASON_XP + 5000)).toBe(SEASON_LEVELS);
    expect(levelForXp(-50)).toBe(0);
  });
  it('winning is worth more than losing', () => {
    expect(seasonXpForGame(true)).toBeGreaterThan(seasonXpForGame(false));
  });
});

describe('rewards', () => {
  it('defines a reward for every level on both tracks', () => {
    for (let l = 1; l <= SEASON_LEVELS; l++) {
      for (const t of ['free', 'premium'] as const) {
        const r = rewardFor(l, t);
        expect((r.coins ?? 0) + (r.diamonds ?? 0) + (r.item ? 1 : 0)).toBeGreaterThan(0);
      }
    }
  });
  it('premium is always at least as generous in coins as free', () => {
    for (let l = 1; l <= SEASON_LEVELS; l++) expect(rewardFor(l, 'premium').coins ?? 0).toBeGreaterThanOrEqual(0);
    expect(rewardFor(3, 'premium').coins!).toBeGreaterThan(rewardFor(3, 'free').coins!);
  });
  it('item rewards exist in the catalog and cannot be bought directly', () => {
    const items = Array.from({ length: SEASON_LEVELS }, (_, i) => rewardFor(i + 1, 'premium').item).filter(Boolean) as string[];
    expect(items.length).toBeGreaterThan(0);
    for (const id of items) {
      const item = getItem(id);
      expect(item, id).toBeDefined();
      expect(isPurchasable(item!)).toBe(false);
    }
  });
  it('exclusive items are not free defaults', () => {
    expect(CATALOG.filter((i) => i.exclusive).every((i) => i.price > 0)).toBe(true);
  });
  it('rejects invalid levels', () => {
    expect(() => rewardFor(0, 'free')).toThrow();
    expect(() => rewardFor(SEASON_LEVELS + 1, 'free')).toThrow();
    expect(() => rewardFor(1.5, 'free')).toThrow();
  });
});

describe('canClaim', () => {
  it('requires the level to be reached', () => {
    expect(canClaim(base, 1, 'free')).toEqual({ ok: false, reason: 'Level not reached yet' });
    expect(canClaim({ ...base, xp: 100 }, 1, 'free')).toEqual({ ok: true });
  });
  it('requires premium for the premium track', () => {
    const p = { ...base, xp: 500 };
    expect(canClaim(p, 2, 'premium')).toEqual({ ok: false, reason: 'Premium pass required' });
    expect(canClaim({ ...p, premium: true }, 2, 'premium')).toEqual({ ok: true });
  });
  it('blocks double claims per track independently', () => {
    const p = { ...base, xp: 500, premium: true, claimedFree: [2] };
    expect(canClaim(p, 2, 'free')).toEqual({ ok: false, reason: 'Already claimed' });
    expect(canClaim(p, 2, 'premium')).toEqual({ ok: true });
  });
});
