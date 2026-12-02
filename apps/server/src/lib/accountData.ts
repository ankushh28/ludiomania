import { AvatarImage } from '../models/AvatarImage';
import { Friendship } from '../models/Friendship';
import { AuthToken } from '../models/AuthToken';
import { Match } from '../models/Match';
import { Report } from '../models/Report';
import { Tournament } from '../models/Tournament';
import { Transaction } from '../models/Transaction';
import { User } from '../models/User';
import { HttpError } from './errors';

export const DELETED_NAME = 'Deleted player';

/** Everything we hold about one player, as plain JSON they can download. Secrets (password hash, 2FA secret, tokens) are never included. */
export async function exportAccount(userId: string) {
  const user = await User.findById(userId).lean();
  if (!user) throw new HttpError(404, 'Account not found');
  const id = String(user._id);
  const [ledger, matches, friendships, reports] = await Promise.all([
    Transaction.find({ user: user._id }).sort({ createdAt: 1 }).lean(),
    Match.find({ 'players.userId': id }).sort({ endedAt: 1 }).lean(),
    Friendship.find({ $or: [{ requester: user._id }, { recipient: user._id }] }).populate('requester recipient', 'name').lean(),
    Report.find({ reporter: user._id }).sort({ createdAt: 1 }).lean(),
  ]);
  const nameOf = (u: unknown) => (u as { name?: string } | null)?.name ?? DELETED_NAME;
  return {
    exportedAt: new Date().toISOString(),
    account: {
      id, name: user.name, email: user.email ?? null, emailConfirmed: !!user.emailVerified, signInMethod: user.provider, avatar: user.avatar,
      createdAt: user.createdAt, coins: user.coins, diamonds: user.diamonds, xp: user.xp, stats: user.stats, counters: user.counters,
      achievements: user.achievements, inventory: user.inventory, equipped: user.equipped, dailyStreak: user.dailyStreak,
      twoFactorEnabled: !!user.totp?.enabled,
      signedInDevices: (user.sessionMeta ?? []).map((s) => ({ since: s.createdAt, ip: s.ip, device: s.agent })),
    },
    coinAndGemHistory: ledger.map((t) => ({ at: t.createdAt, kind: t.kind, item: t.itemId, coins: t.coins, diamonds: t.diamonds, xp: t.xp })),
    matches: matches.map((m) => ({ code: m.code, mode: m.mode, playedAt: m.endedAt, moves: m.moves, players: m.players.map((p) => ({ name: p.name, bot: !!p.isBot, rank: p.rank })) })),
    friends: friendships.map((f) => ({
      status: f.status, direction: String((f.requester as unknown as { _id?: unknown })._id) === id ? 'sent by you' : 'sent to you',
      player: nameOf(String((f.requester as unknown as { _id?: unknown })._id) === id ? f.recipient : f.requester),
    })),
    reportsYouSent: reports.map((r) => ({ at: r.createdAt, reason: r.reason, details: r.details, status: r.status })),
  };
}

/**
 * Deletes an account. The profile row is kept as an anonymous shell, because the coin ledger, match history, other players' reports and
 * the moderation log point at it: the name, email, sign-in details, items and friendships are removed at once and the shell can never
 * be signed into again. A ban is kept so deleting is not a way to dodge one.
 */
export async function deleteAccount(userId: string): Promise<void> {
  if (await Tournament.exists({ players: userId, status: { $in: ['registration', 'running'] } })) {
    throw new HttpError(409, 'Leave your tournaments before deleting your account.');
  }
  const gone = await User.updateOne(
    { _id: userId, deletedAt: { $exists: false } },
    {
      $set: {
        name: DELETED_NAME, avatar: 'avatar-1', provider: 'guest', providerId: `deleted:${userId}`, role: 'user',
        coins: 0, diamonds: 0, inventory: [], achievements: [], sessions: [], sessionMeta: [], 'stats.played': 0, 'stats.won': 0,
        'totp.enabled': false, 'totp.recovery': [], emailVerified: false, deletedAt: new Date(),
      },
      $unset: { email: 1, passwordHash: 1, 'totp.secret': 1, lockedUntil: 1 },
    },
  );
  if (gone.matchedCount === 0) throw new HttpError(404, 'Account not found');
  await Promise.all([
    Friendship.deleteMany({ $or: [{ requester: userId }, { recipient: userId }] }),
    AuthToken.deleteMany({ user: userId }),
    AvatarImage.deleteOne({ user: userId }),
    Match.updateMany({ 'players.userId': userId }, { $set: { 'players.$[p].name': DELETED_NAME } }, { arrayFilters: [{ 'p.userId': userId }] }),
  ]);
}
