import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  canClaim, LEVEL_PRICE_DIAMONDS, levelForXp, MAX_SEASON_XP, PREMIUM_PRICE_DIAMONDS, rewardFor, SEASON_LEVELS, SeasonProgress,
  SeasonStatus, XP_PER_LEVEL,
} from '@ludo/shared';
import { HttpError } from '../lib/errors';
import { currentSeason, ensureSeasonProgress } from '../lib/season';
import { Transaction } from '../models/Transaction';
import { User, UserDoc } from '../models/User';
import { toPublic } from './auth';
import { authenticate } from './users';

type AuthedReq = Request & { user: InstanceType<typeof User> };
const wrap =
  (fn: (req: AuthedReq, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedReq, res).catch(next);

const progressOf = (u: { season?: { xp?: number | null; premium?: boolean | null; claimedFree?: number[]; claimedPremium?: number[] } | null }): SeasonProgress => ({
  xp: u.season?.xp ?? 0,
  premium: !!u.season?.premium,
  claimedFree: [...(u.season?.claimedFree ?? [])],
  claimedPremium: [...(u.season?.claimedPremium ?? [])],
});

async function status(userId: unknown): Promise<SeasonStatus & { user: ReturnType<typeof toPublic> }> {
  const season = await currentSeason();
  if (season) await ensureSeasonProgress(userId, season.id);
  const u = await User.findById(userId).lean();
  const fresh = u?.season?.id === season?.id;
  return { season, progress: season && fresh ? progressOf(u!) : progressOf({}), user: toPublic(u as unknown as UserDoc) };
}

export const seasonRouter = Router();
seasonRouter.use(async (req, _res, next) => {
  try {
    (req as AuthedReq).user = await authenticate(req.headers.authorization?.replace(/^Bearer /, ''));
    next();
  } catch (e) {
    next(e);
  }
});

const needSeason = async () => {
  const s = await currentSeason();
  if (!s) throw new HttpError(409, 'There is no active season');
  return s;
};

seasonRouter.get('/', wrap(async (req, res) => {
  res.json(await status(req.user._id));
}));

seasonRouter.post('/premium', wrap(async (req, res) => {
  const season = await needSeason();
  await ensureSeasonProgress(req.user._id, season.id);
  const r = await User.updateOne(
    { _id: req.user._id, 'season.id': season.id, 'season.premium': { $ne: true }, diamonds: { $gte: PREMIUM_PRICE_DIAMONDS } },
    { $set: { 'season.premium': true }, $inc: { diamonds: -PREMIUM_PRICE_DIAMONDS } },
  );
  if (r.modifiedCount === 0) {
    const u = await User.findById(req.user._id).lean();
    if (u?.season?.premium) throw new HttpError(409, 'You already have the premium pass');
    throw new HttpError(402, 'Not enough diamonds');
  }
  await Transaction.create({ user: req.user._id, kind: 'season', itemId: `premium:${season.id}`, diamonds: -PREMIUM_PRICE_DIAMONDS });
  res.status(201).json(await status(req.user._id));
}));

seasonRouter.post('/level', wrap(async (req, res) => {
  const season = await needSeason();
  await ensureSeasonProgress(req.user._id, season.id);
  const r = await User.updateOne(
    { _id: req.user._id, 'season.id': season.id, 'season.xp': { $lt: MAX_SEASON_XP }, diamonds: { $gte: LEVEL_PRICE_DIAMONDS } },
    { $inc: { 'season.xp': XP_PER_LEVEL, diamonds: -LEVEL_PRICE_DIAMONDS } },
  );
  if (r.modifiedCount === 0) {
    const u = await User.findById(req.user._id).lean();
    if ((u?.season?.xp ?? 0) >= MAX_SEASON_XP) throw new HttpError(409, 'You already reached the maximum level');
    throw new HttpError(402, 'Not enough diamonds');
  }
  await Transaction.create({ user: req.user._id, kind: 'season', itemId: `level:${season.id}`, diamonds: -LEVEL_PRICE_DIAMONDS });
  res.json(await status(req.user._id));
}));

/** The claim is a single guarded update: level reached, premium owned (if needed), not claimed yet. */
seasonRouter.post('/claim', wrap(async (req, res) => {
  const body = z.object({ level: z.number().int().min(1).max(SEASON_LEVELS), track: z.enum(['free', 'premium']) }).parse(req.body);
  const season = await needSeason();
  await ensureSeasonProgress(req.user._id, season.id);
  const before = await User.findById(req.user._id).lean();
  const check = canClaim(progressOf(before ?? {}), body.level, body.track);
  if (!check.ok) throw new HttpError(409, check.reason);

  const reward = rewardFor(body.level, body.track);
  const field = body.track === 'free' ? 'season.claimedFree' : 'season.claimedPremium';
  const filter: Record<string, unknown> = {
    _id: req.user._id, 'season.id': season.id, 'season.xp': { $gte: body.level * XP_PER_LEVEL }, [field]: { $ne: body.level },
  };
  if (body.track === 'premium') filter['season.premium'] = true;
  const update: Record<string, unknown> = {
    $push: { [field]: body.level },
    $inc: { coins: reward.coins ?? 0, diamonds: reward.diamonds ?? 0, xp: reward.xp ?? 0 },
  };
  if (reward.item) update.$addToSet = { inventory: reward.item };

  const r = await User.updateOne(filter, update);
  if (r.modifiedCount === 0) throw new HttpError(409, 'This reward cannot be claimed');
  await Transaction.create({
    user: req.user._id, kind: 'season', itemId: `${body.track}:${body.level}${reward.item ? `:${reward.item}` : ''}`,
    coins: reward.coins ?? 0, diamonds: reward.diamonds ?? 0, xp: reward.xp ?? 0,
  });
  res.json({ ...(await status(req.user._id)), reward, level: levelForXp(before?.season?.xp ?? 0) });
}));
