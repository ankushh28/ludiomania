import { Router, Request, Response, NextFunction } from 'express';
import xss from '../lib/sanitize';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../lib/errors';
import { verifyToken } from '../lib/auth';
import { User, UserDoc } from '../models/User';
import { AvatarImage } from '../models/AvatarImage';
import { Match } from '../models/Match';
import { Transaction } from '../models/Transaction';
import { toPublic } from './auth';
import { enforceBan } from '../lib/bans';
import { touchActivity } from '../lib/analytics';
import { cached } from '../lib/cache';

/** Validates a bearer token against the user's active sessions (supports revocation) and returns which session it is. */
export async function authenticateSession(token: string | undefined) {
  if (!token) throw new HttpError(401, 'Unauthorized');
  let p;
  try {
    p = verifyToken(token);
  } catch {
    throw new HttpError(401, 'Invalid token');
  }
  const user = await User.findById(p.sub);
  if (!user || !user.sessions.includes(p.sid)) throw new HttpError(401, 'Session expired');
  await enforceBan(user);
  void touchActivity(user).catch(() => undefined);
  const mfa = !!user.sessionMeta?.find((m) => m.sid === p.sid)?.mfa;
  return { user, sid: p.sid, mfa };
}

export async function authenticate(token: string | undefined) {
  return (await authenticateSession(token)).user;
}

type AuthedReq = Request & { user: InstanceType<typeof User> };
const guard = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    (req as AuthedReq).user = await authenticate(req.headers.authorization?.replace(/^Bearer /, ''));
    next();
  } catch (e) {
    next(e);
  }
};
const wrap =
  (fn: (req: AuthedReq, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedReq, res).catch(next);

export const usersRouter = Router();
usersRouter.use(guard);

usersRouter.get('/me', wrap(async (req, res) => {
  res.json(toPublic(req.user.toObject() as unknown as UserDoc));
}));

usersRouter.patch('/me', wrap(async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(2).max(24).transform((v) => xss(v)).optional(),
    avatar: z.string().regex(/^avatar-[1-8]$/).optional(),
  }).parse(req.body);
  Object.assign(req.user, body);
  await req.user.save();
  // Choosing a ready-made avatar replaces an uploaded photo.
  if (body.avatar) await AvatarImage.deleteOne({ user: req.user._id });
  res.json(toPublic(req.user.toObject() as unknown as UserDoc));
}));

const DAY = 24 * 60 * 60 * 1000;
usersRouter.post('/me/daily-reward', wrap(async (req, res) => {
  const now = Date.now();
  // Only one concurrent request can move lastDailyAt forward, so a reward can't be claimed twice.
  const prev = await User.findOneAndUpdate(
    { _id: req.user._id, $or: [{ lastDailyAt: null }, { lastDailyAt: { $exists: false } }, { lastDailyAt: { $lte: new Date(now - DAY) } }] },
    { $set: { lastDailyAt: new Date(now) } },
    { new: false },
  );
  if (!prev) throw new HttpError(429, 'Daily reward already claimed');
  const last = prev.lastDailyAt?.getTime() ?? 0;
  const streak = last && now - last < 2 * DAY ? ((prev.dailyStreak ?? 0) >= 7 ? 1 : (prev.dailyStreak ?? 0) + 1) : 1;
  const coins = 100 * streak;
  const diamonds = streak === 7 ? 5 : 0;
  const updated = await User.findByIdAndUpdate(prev._id, { $set: { dailyStreak: streak }, $inc: { coins, diamonds } }, { new: true }).lean();
  await Transaction.create({ user: prev._id, kind: 'daily', coins, diamonds });
  res.json({ coins, diamonds, streak, user: toPublic(updated as unknown as UserDoc) });
}));

usersRouter.get('/leaderboard', wrap(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const page = Math.max(Number(req.query.page) || 0, 0);
  // The same page is requested by many players; cache it briefly (shared between nodes when Redis is on).
  res.json(await cached(`lb:${page}:${limit}`, 30_000, async () => {
    const rows = await User.find({ 'stats.played': { $gt: 0 } })
      .sort({ 'stats.won': -1, xp: -1 })
      .skip(page * limit)
      .limit(limit)
      .lean();
    return rows.map((r, i) => {
      const p = toPublic(r as unknown as UserDoc);
      return { rank: page * limit + i + 1, id: p.id, name: p.name, avatar: p.avatar, level: p.level, stats: p.stats };
    });
  }));
}));

/** The recorded game, for the players who took part in it. */
usersRouter.get('/me/matches/:id/replay', wrap(async (req, res) => {
  const id = z.string().refine((v) => isValidObjectId(v), 'Invalid id').parse(req.params.id);
  const match = await Match.findOne({ _id: id, 'players.userId': String(req.user._id) }).select('+replay').lean();
  // Games finished before replays existed have none.
  if (!match?.replay) throw new HttpError(404, 'This game has no replay');
  res.json({ id, endedAt: match.endedAt, players: match.players, replay: match.replay });
}));

usersRouter.get('/me/matches', wrap(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const rows = await Match.find({ 'players.userId': String(req.user._id) }).sort({ endedAt: -1 }).limit(limit).lean();
  res.json(rows);
}));
