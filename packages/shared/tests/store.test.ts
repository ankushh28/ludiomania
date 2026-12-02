import { describe, expect, it } from 'vitest';
import {
  CATALOG, DEFAULT_EQUIPPED, FREE_ITEM_IDS, getItem, isPurchasable, itemOf, pickPrize, SPIN_PRIZES, MISSIONS, dayKey, MAX_ITEM_PRICE, withOverride,
} from '../src';

describe('catalog', () => {
  it('has unique ids and positive prices for paid items', () => {
    const ids = CATALOG.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of CATALOG) expect(Number.isInteger(i.price) && i.price >= 0).toBe(true);
  });
  it('defaults are free items of the matching type', () => {
    for (const [slot, id] of Object.entries(DEFAULT_EQUIPPED)) {
      expect(FREE_ITEM_IDS).toContain(id);
      expect(getItem(id)?.type).toBe(slot);
    }
  });
  it('free items are not purchasable and expired items are blocked', () => {
    expect(isPurchasable(getItem('theme-classic')!)).toBe(false);
    const paid = getItem('theme-midnight')!;
    expect(isPurchasable(paid)).toBe(true);
    expect(isPurchasable({ ...paid, availableUntil: '2000-01-01T00:00:00Z' })).toBe(false);
  });
  it('itemOf checks type', () => {
    expect(itemOf('theme-midnight', 'boardTheme')).toBeDefined();
    expect(itemOf('theme-midnight', 'diceSkin')).toBeUndefined();
  });
});

describe('lucky spin', () => {
  it('maps the whole [0,1) range onto valid segments', () => {
    expect(pickPrize(0)).toBe(0);
    expect(pickPrize(0.999999)).toBe(SPIN_PRIZES.length - 1);
    expect(pickPrize(5)).toBe(SPIN_PRIZES.length - 1);
  });
  it('follows the configured weights', () => {
    const counts = new Array(SPIN_PRIZES.length).fill(0);
    const n = 100000;
    for (let i = 0; i < n; i++) counts[pickPrize(i / n)]++;
    const total = SPIN_PRIZES.reduce((a, p) => a + p.weight, 0);
    SPIN_PRIZES.forEach((p, i) => expect(Math.abs(counts[i] / n - p.weight / total)).toBeLessThan(0.002));
  });
});

describe('missions', () => {
  it('have unique ids and sane targets', () => {
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    MISSIONS.forEach((m) => expect(m.target).toBeGreaterThan(0));
  });
  it('dayKey is a UTC date', () => {
    expect(dayKey(Date.UTC(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('admin overrides', () => {
  const sale = CATALOG.find((i) => i.price > 0 && !i.exclusive)!;
  const free = CATALOG.find((i) => i.price === 0)!;

  it('changes the price and keeps everything else', () => {
    const o = withOverride(sale, { itemId: sale.id, price: 7 });
    expect(o.price).toBe(7);
    expect(o.id).toBe(sale.id);
    expect(isPurchasable(o)).toBe(true);
  });

  it('takes an item off sale', () => {
    expect(isPurchasable(withOverride(sale, { itemId: sale.id, disabled: true }))).toBe(false);
  });

  it('sets an end date, and a later date reopens an item that had ended', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect(withOverride(sale, { itemId: sale.id, availableUntil: future }).availableUntil).toBe(future);
    const past = new Date(Date.now() - 1000).toISOString();
    expect(isPurchasable(withOverride(sale, { itemId: sale.id, availableUntil: past }))).toBe(false);
    expect(isPurchasable(withOverride({ ...sale, availableUntil: past }, { itemId: sale.id, availableUntil: future }))).toBe(true);
  });

  it('never changes free items, and clamps silly prices', () => {
    expect(withOverride(free, { itemId: free.id, price: 50, disabled: true })).toBe(free);
    expect(withOverride(sale, { itemId: sale.id, price: -5 }).price).toBe(1);
    expect(withOverride(sale, { itemId: sale.id, price: 1e12 }).price).toBe(MAX_ITEM_PRICE);
  });
});
