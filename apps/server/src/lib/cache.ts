import { Bus, MemoryBus } from './bus';

let bus: Bus = new MemoryBus();

/** Chooses where cached values live (shared Redis in a cluster, process memory otherwise). */
export const useCacheBus = (b: Bus) => { bus = b; };
export const getCacheBus = (): Bus => bus;

/** Returns a cached JSON value or computes, stores and returns it. Cache failures never break the request. */
export async function cached<T>(key: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
  const k = `cache:${key}`;
  try {
    const hit = await bus.get(k);
    if (hit !== null) return JSON.parse(hit) as T;
  } catch { /* fall through and compute */ }
  const value = await compute();
  try {
    await bus.set(k, JSON.stringify(value), { px: ttlMs });
  } catch { /* the value is still correct, just uncached */ }
  return value;
}
