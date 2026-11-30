import { randomInt } from 'node:crypto';

/** Unpredictable [0,1) source for the engine, backed by the OS CSPRNG. */
export function secureRandom(): number {
  return randomInt(0, 2 ** 31) / 2 ** 31;
}
