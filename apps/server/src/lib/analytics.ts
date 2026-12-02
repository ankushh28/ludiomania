import { dayKey } from '@ludo/shared';
import { Activity } from '../models/content';
import { Match } from '../models/Match';
import { User } from '../models/User';

const DAY = 24 * 60 * 60 * 1000;
const addDays = (key: string, n: number) => dayKey(Date.parse(`${key}T00:00:00Z`) + n * DAY);
/** The last `n` UTC days, oldest first, ending today. */
export const lastDayKeys = (n: number, now = Date.now()) => Array.from({ length: n }, (_, i) => dayKey(now - (n - 1 - i) * DAY));

/** Records that the player was active today (once per player per day: the cheap field check comes first). */
export async function touchActivity(user: { _id: unknown; lastActiveDay?: string | null }, now = Date.now()): Promise<void> {
  const today = dayKey(now);
  if (user.lastActiveDay === today) return;
  // Only the request that flips the field writes the activity row, so parallel requests cannot double count.
  const r = await User.updateOne({ _id: user._id, lastActiveDay: { $ne: today } }, { $set: { lastActiveDay: today } });
  if (r.modifiedCount === 1) await Activity.updateOne({ day: today, user: user._id }, { $setOnInsert: { day: today } }, { upsert: true });
}

const COHORT_LIMIT = 20_000;

/** Players per signup day, and how many of them were active again 1 and 7 days later (null while that day has not happened yet). */
async function retention(cohorts: string[], today: string) {
  const first = cohorts[0];
  const users = await User.find({ createdAt: { $gte: new Date(`${first}T00:00:00Z`) }, deletedAt: { $exists: false } }).select('_id createdAt').limit(COHORT_LIMIT).lean();
  const byDay = new Map<string, unknown[]>();
  for (const u of users) {
    const k = dayKey(u.createdAt.getTime());
    byDay.set(k, [...(byDay.get(k) ?? []), u._id]);
  }
  return Promise.all(cohorts.map(async (cohort) => {
    const ids = byDay.get(cohort) ?? [];
    const back = async (n: number) => {
      const day = addDays(cohort, n);
      if (day > today) return null; // that day has not happened yet
      return ids.length ? Activity.countDocuments({ day, user: { $in: ids } }) : 0;
    };
    return { cohort, size: ids.length, day1: await back(1), day7: await back(7) };
  }));
}

/** The numbers behind the admin "Analytics" tab. */
export async function analytics(now = Date.now()) {
  const today = dayKey(now);
  const days = lastDayKeys(30, now);
  const [activeRows, signupRows, matchRows, week, month, cohorts] = await Promise.all([
    Activity.aggregate<{ _id: string; n: number }>([{ $match: { day: { $gte: days[0] } } }, { $group: { _id: '$day', n: { $sum: 1 } } }]),
    User.aggregate<{ _id: string; n: number }>([
      { $match: { createdAt: { $gte: new Date(`${days[0]}T00:00:00Z`) } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } }, n: { $sum: 1 } } },
    ]),
    Match.aggregate<{ _id: string; n: number; moves: number }>([
      { $match: { endedAt: { $gte: new Date(`${days[0]}T00:00:00Z`) } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$endedAt', timezone: 'UTC' } }, n: { $sum: 1 }, moves: { $sum: '$moves' } } },
    ]),
    Activity.distinct('user', { day: { $gte: addDays(today, -6) } }),
    Activity.distinct('user', { day: { $gte: days[0] } }),
    retention(days.slice(-14), today),
  ]);
  const series = (rows: { _id: string; n: number }[]) => days.map((day) => ({ day, count: rows.find((r) => r._id === day)?.n ?? 0 }));
  const matches = series(matchRows);
  const totalMatches = matchRows.reduce((s, r) => s + r.n, 0);
  return {
    dau: series(activeRows),
    signups: series(signupRows),
    matches,
    activeToday: series(activeRows).at(-1)!.count,
    weeklyActive: week.length,
    monthlyActive: month.length,
    avgMovesPerMatch: totalMatches ? Math.round(matchRows.reduce((s, r) => s + r.moves, 0) / totalMatches) : 0,
    retention: cohorts,
  };
}
