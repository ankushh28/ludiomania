import { describe, expect, it } from 'vitest';
import { DEFAULT_EQUIPPED, FREE_ITEM_IDS, normalizeUser } from '../src';

describe('normalizeUser', () => {
  it('fills every field for a profile saved by an older version', () => {
    const old = { id: 'u1', name: 'Ann', avatar: 'avatar-3', coins: 50, diamonds: 2, xp: 120, level: 2, stats: { played: 3, won: 1 } };
    const u = normalizeUser(old)!;
    expect(u).toMatchObject({ id: 'u1', name: 'Ann', coins: 50, role: 'user', equipped: DEFAULT_EQUIPPED });
    expect(u.inventory).toEqual(FREE_ITEM_IDS);
    expect(u.stats).toEqual({ played: 3, won: 1 });
  });

  it('keeps a complete profile unchanged', () => {
    const full = { id: 'u2', name: 'Bo', avatar: 'avatar-1', coins: 9, diamonds: 1, xp: 5, level: 1, stats: { played: 0, won: 0 }, inventory: ['theme-midnight'], equipped: { ...DEFAULT_EQUIPPED, boardTheme: 'theme-midnight' }, role: 'admin' as const };
    expect(normalizeUser(full)).toEqual(full);
  });

  it('repairs wrong types instead of throwing', () => {
    const u = normalizeUser({ id: 'u3', name: 42, coins: 'lots', level: -4, stats: 'x', inventory: [1, 'ok', null], equipped: { diceSkin: 7 }, role: 'root' })!;
    expect(u.name).toBe('Player');
    expect(u.coins).toBe(0);
    expect(u.level).toBe(1);
    expect(u.stats).toEqual({ played: 0, won: 0 });
    expect(u.inventory).toEqual(['ok']);
    expect(u.equipped.diceSkin).toBe(DEFAULT_EQUIPPED.diceSkin);
    expect(u.role).toBe('user');
  });

  it('treats unusable input as signed out', () => {
    for (const bad of [null, undefined, 'str', 7, [], {}, { id: '' }, { id: 5 }]) expect(normalizeUser(bad)).toBeNull();
  });
});
