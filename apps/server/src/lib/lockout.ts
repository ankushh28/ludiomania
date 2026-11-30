import { User } from '../models/User';

export const MAX_FAILURES = 5;
export const LOCK_MINUTES = 15;

export const isLocked = (u: { lockedUntil?: Date | null }, now = Date.now()) => !!u.lockedUntil && u.lockedUntil.getTime() > now;
export const minutesLeft = (u: { lockedUntil?: Date | null }, now = Date.now()) => Math.max(1, Math.ceil(((u.lockedUntil?.getTime() ?? now) - now) / 60_000));

/**
 * Counts one failed sign-in in a single atomic update; the MAX_FAILURES-th failure locks the account for LOCK_MINUTES and
 * resets the counter. Returns true when this failure locked the account.
 */
export async function recordFailure(userId: unknown, now = Date.now()): Promise<boolean> {
  const next = { $add: ['$loginFailures', 1] };
  const trips = { $gte: [next, MAX_FAILURES] };
  const doc = await User.findOneAndUpdate(
    { _id: userId },
    [{ $set: {
      loginFailures: { $cond: [trips, 0, next] },
      lockedUntil: { $cond: [trips, new Date(now + LOCK_MINUTES * 60_000), '$lockedUntil'] },
    } }],
    { new: true },
  ).select('lockedUntil').lean();
  return !!doc?.lockedUntil && doc.lockedUntil.getTime() > now;
}

export const clearFailures = (userId: unknown) => User.updateOne({ _id: userId }, { $set: { loginFailures: 0 }, $unset: { lockedUntil: 1 } });
