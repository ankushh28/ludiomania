import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  dayKey, EXTRA_SPIN_DIAMONDS, MISSIONS, MissionView, pickPrize, Reward, SPIN_COOLDOWN_MS, SPIN_PRIZES,
} from '@ludo/shared';
import { HttpError } from '../lib/errors';
import { secureRandom } from '../lib/dice';
import { Transaction } from '../models/Transaction';
import { User, UserDoc } from '../models/User';
import { toPublic } from './auth';
import { authenticate } from './users';

type AuthedReq = Request & { user: InstanceType<typeof User> };
const wrap =
  (fn: (req: AuthedReq, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedReq, res).catch(next);

const fresh = async (id: unknown) => toPublic((await User.findById(id).lean()) as unknown as UserDoc);
const inc = (r: Reward, sign = 1) => ({ coins: (r.coins ?? 0) * sign, diamonds: (r.diamonds ?? 0) * sign, xp: (r.xp ?? 0) * sign });

export const rewardsRouter = Router();
rewardsRouter.use(async (req, _res, next) => {
  try {
    (req as AuthedReq).user = await authenticate(req.headers.authorization?.replace(/^Bearer /, ''));
    next();
  } catch (e) {
    next(e);
  }
});

const spinStatus = (last?: Date | null) => {
  const next = last ? last.getTime() + SPIN_COOLDOWN_MS : 0;
  return { canSpinFree: next <= Date.now(), nextFreeSpinAt: next > Date.now() ? next : null, extraSpinDiamonds: EXTRA_SPIN_DIAMONDS };
};

rewardsRouter.get('/spin', wrap(async (req, res) => {
  res.json({ prizes: SPIN_PRIZES.map((p) => p.label), ...spinStatus(req.user.lastSpinAt) });
}));

rewardsRouter.post('/spin', wrap(async (req, res) => {
  const { extra } = z.object({ extra: z.boolean().optional() }).parse(req.body ?? {});
  const now = Date.now();
  // Claim the free spin atomically; fall back to paying diamonds only if the caller asked for an extra spin.
  let allowed = !!(await User.findOneAndUpdate(
    { _id: req.user._id, $or: [{ lastSpinAt: null }, { lastSpinAt: { $exists: false } }, { lastSpinAt: { $lte: new Date(now - SPIN_COOLDOWN_MS) } }] },
    { $set: { lastSpinAt: new Date(now) } },
  ));
  if (!allowed && extra) {
    allowed = !!(await User.findOneAndUpdate({ _id: req.user._id, diamonds: { $gte: EXTRA_SPIN_DIAMONDS } }, { $inc: { diamonds: -EXTRA_SPIN_DIAMONDS } }));
    if (!allowed) throw new HttpError(402, 'Not enough diamonds for an extra spin');
  }
  if (!allowed) throw new HttpError(429, 'Free spin not ready yet');

  const index = pickPrize(secureRandom());
  const prize = SPIN_PRIZES[index];
  await User.updateOne({ _id: req.user._id }, { $inc: inc(prize) });
  await Transaction.create({ user: req.user._id, kind: 'spin', ...inc(prize) });
  const user = await User.findById(req.user._id).lean();
  res.json({ index, prize: { label: prize.label }, user: toPublic(user as unknown as UserDoc), ...spinStatus(user?.lastSpinAt) });
}));

const missionViews = (u: InstanceType<typeof User>): MissionView[] => {
  const m = u.missions;
  const today = m?.day === dayKey();
  return MISSIONS.map((d) => ({
    ...d,
    progress: Math.min(today ? (m?.[d.metric] ?? 0) : 0, d.target),
    claimed: today && !!m?.claimed.includes(d.id),
  }));
};

rewardsRouter.get('/missions', wrap(async (req, res) => {
  res.json(missionViews(req.user));
}));

rewardsRouter.post('/missions/:id/claim', wrap(async (req, res) => {
  const def = MISSIONS.find((m) => m.id === req.params.id);
  if (!def) throw new HttpError(404, 'Mission not found');
  const claimed = await User.findOneAndUpdate(
    { _id: req.user._id, 'missions.day': dayKey(), 'missions.claimed': { $ne: def.id }, [`missions.${def.metric}`]: { $gte: def.target } },
    { $push: { 'missions.claimed': def.id }, $inc: inc(def.reward) },
  );
  if (!claimed) throw new HttpError(409, 'Mission is not complete or was already claimed');
  await Transaction.create({ user: req.user._id, kind: 'mission', itemId: def.id, ...inc(def.reward) });
  const user = await User.findById(req.user._id);
  res.json({ user: toPublic(user!.toObject() as unknown as UserDoc), missions: missionViews(user!) });
}));
