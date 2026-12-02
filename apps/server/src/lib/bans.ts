import { User } from '../models/User';
import { HttpError } from './errors';

const DAY = 24 * 60 * 60 * 1000;
export const MAX_BAN_DAYS = 365;

/** The database update that bans a player: for `days` days, or for good when `days` is omitted. Ends all their sessions. */
export function banUpdate(days?: number, now = Date.now()) {
  return {
    $set: { banned: true, sessions: [], sessionMeta: [], ...(days ? { bannedUntil: new Date(now + days * DAY) } : {}) },
    ...(days ? {} : { $unset: { bannedUntil: 1 } }),
  };
}

export const unbanUpdate = { $set: { banned: false }, $unset: { bannedUntil: 1 } } as const;

const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * Throws if the player is banned. A ban that has run out is lifted here, at the player's next sign-in, so no background job is needed
 * (a banned player has no session, so this is always the first place they pass through).
 */
export async function enforceBan(user: { _id: unknown; banned?: boolean | null; bannedUntil?: Date | null }, now = Date.now()): Promise<void> {
  if (!user.banned) return;
  if (user.bannedUntil && user.bannedUntil.getTime() <= now) {
    await User.updateOne({ _id: user._id, banned: true, bannedUntil: { $lte: new Date(now) } }, unbanUpdate);
    return;
  }
  throw new HttpError(403, user.bannedUntil ? `This account is suspended until ${fmt(user.bannedUntil)}.` : 'This account is banned.', 'ACCOUNT_BANNED');
}
