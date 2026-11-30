import { Router, Request, Response, NextFunction } from 'express';
import xss from '../lib/sanitize';
import { z } from 'zod';
import { need } from '../lib/guard';
import { HttpError } from '../lib/errors';
import { invalidateSeasonCache } from '../lib/season';
import { logAdmin } from '../models/AdminLog';
import { Season } from '../models/Season';
import { User } from '../models/User';

type AuthedReq = Request & { user: InstanceType<typeof User> };
const wrap =
  (fn: (req: AuthedReq, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedReq, res).catch(next);

/** Mounted on the admin router, which already enforces the admin role. */
export function registerAdminSeasons(router: Router) {
  router.get('/seasons', need('season.manage'), wrap(async (_req, res) => {
    res.json(await Season.find().sort({ number: -1 }).limit(20).lean());
  }));

  /** Starts a new season now; any running season ends immediately and player progress resets lazily. */
  router.post('/seasons', need('season.manage'), wrap(async (req, res) => {
    const b = z.object({
      name: z.string().trim().min(3).max(60).transform((v) => xss(v)),
      endsAt: z.string().datetime(),
    }).parse(req.body);
    const now = new Date();
    if (Date.parse(b.endsAt) < now.getTime() + 24 * 60 * 60 * 1000) throw new HttpError(400, 'A season must last at least a day');
    const last = await Season.findOne().sort({ number: -1 }).select('number').lean();
    await Season.updateMany({ endsAt: { $gt: now } }, { $set: { endsAt: now } });
    const s = await Season.create({ number: (last?.number ?? 0) + 1, name: b.name, startsAt: now, endsAt: new Date(b.endsAt) });
    invalidateSeasonCache();
    await logAdmin(req.user._id, 'season-start', undefined, `#${s.number} ${s.name}`);
    res.status(201).json({ id: String(s._id), number: s.number });
  }));
}
