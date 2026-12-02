import { describe, expect, it } from 'vitest';
import { en } from '../src/lib/i18n/en';
import { hi } from '../src/lib/i18n/hi';
import { translate } from '../src/lib/i18n';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('translations', () => {
  it('Hindi has every English key and no extras', () => {
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
  });

  it('every Hindi message keeps the same {placeholders} as the English one', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) expect(placeholders(hi[key]), key).toEqual(placeholders(en[key]));
  });

  it('no message is empty', () => {
    for (const dict of [en, hi]) for (const [key, text] of Object.entries(dict)) expect(text.trim().length, key).toBeGreaterThan(0);
  });

  it('fills placeholders and leaves unknown ones visible instead of hiding them', () => {
    expect(translate('en', 'lobby.readyToRoll', { name: 'Asha' })).toBe('Ready to roll, Asha?');
    expect(translate('hi', 'game.turnOf', { name: 'आशा' })).toBe('आशा की बारी');
    expect(translate('en', 'lobby.xpToLevel', { xp: 5 })).toBe('5/{max} XP to level {level}');
  });
});
