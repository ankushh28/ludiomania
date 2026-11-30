import type { SeasonView } from '@ludo/shared';
import { Season } from '../models/Season';
import { User } from '../models/User';

let cache: { at: number; value: (SeasonView & { endsAtMs: number }) | null } | null = null;
const TTL_MS = 30_000;

/** The running season, if any. Cached briefly because every finished game asks for it. */
export async function currentSeason(): Promise<SeasonView | null> {
  const now = Date.now();
  if (cache && now - cache.at < TTL_MS && (!cache.value || cache.value.endsAtMs > now)) return cache.value;
  const s = await Season.findOne({ startsAt: { $lte: new Date(now) }, endsAt: { $gt: new Date(now) } }).sort({ startsAt: -1 }).lean();
  const value = s
    ? { id: String(s._id), number: s.number, name: s.name, startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString(), endsAtMs: s.endsAt.getTime() }
    : null;
  cache = { at: now, value };
  return value;
}

export const invalidateSeasonCache = () => { cache = null; };

/** Lazily resets a player's progress when a new season has begun. Atomic and idempotent. */
export async function ensureSeasonProgress(userId: unknown, seasonId: string) {
  await User.updateOne(
    { _id: userId, 'season.id': { $ne: seasonId } },
    { $set: { season: { id: seasonId, xp: 0, premium: false, claimedFree: [], claimedPremium: [] } } },
  );
}

export async function awardSeasonXp(userId: string, xp: number) {
  const season = await currentSeason();
  if (!season) return;
  await ensureSeasonProgress(userId, season.id);
  await User.updateOne({ _id: userId, 'season.id': season.id }, { $inc: { 'season.xp': xp } });
}
