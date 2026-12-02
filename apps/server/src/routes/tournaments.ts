import { Router, Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import xss from '../lib/sanitize';
import { z } from 'zod';
import { TOURNAMENT_SIZES } from '@ludo/shared';
import { HttpError } from '../lib/errors';
import { logAdmin } from '../models/AdminLog';
import { Tournament } from '../models/Tournament';
import { User } from '../models/User';
import { tournaments } from '../tournaments';
import { authenticate } from './users';
import { need } from '../lib/guard';

type AuthedReq = Request & { user: InstanceType<typeof User> };
const wrap =
  (fn: (req: AuthedReq, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedReq, res).catch(next);
const id = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');

export const tournamentsRouter = Router();
tournamentsRouter.use(async (req, _res, next) => {
  try {
    (req as AuthedReq).user = await authenticate(req.headers.authorization?.replace(/^Bearer /, ''));
    next();
  } catch (e) {
    next(e);
  }
});

tournamentsRouter.get('/', wrap(async (req, res) => {
  const me = String(req.user._id);
  const rows = await Tournament.find({ status: { $in: ['registration', 'running'] } }).sort({ startsAt: 1 }).limit(50).lean();
  const recent = await Tournament.find({ status: 'finished' }).sort({ updatedAt: -1 }).limit(5).lean();
  const view = (t: (typeof rows)[number]) => ({
    id: String(t._id), name: t.name, size: t.size, entryFee: t.entryFee, status: t.status, startsAt: t.startsAt,
    players: t.players.length, prizePool: t.entryFee * t.players.length, joined: t.players.some((p) => String(p) === me),
  });
  res.json({ active: rows.map(view), recent: recent.map(view) });
}));

tournamentsRouter.get('/:id', wrap(async (req, res) => {
  res.json(await tournaments().detail(id.parse(req.params.id), String(req.user._id)));
}));

tournamentsRouter.post('/:id/join', wrap(async (req, res) => {
  await tournaments().join(String(req.user._id), id.parse(req.params.id));
  res.status(201).json({ ok: true });
}));

tournamentsRouter.post('/:id/leave', wrap(async (req, res) => {
  await tournaments().leave(String(req.user._id), id.parse(req.params.id));
  res.json({ ok: true });
}));

/** Opens a tournament for registration. Returns its id. */
export async function openTournament(t: { name: string; size: number; entryFee: number; startsAt: Date }, createdBy: unknown): Promise<string> {
  if (t.startsAt.getTime() < Date.now() + 60_000) throw new HttpError(400, 'Start time must be at least a minute in the future');
  const created = await Tournament.create({ ...t, createdBy });
  await logAdmin(createdBy, 'tournament-create', undefined, `${created.name} (${created.size} players, fee ${created.entryFee})`);
  return String(created._id);
}

/** Admin-only; mounted on the admin router (which enforces the role). */
export function registerAdminTournaments(router: Router) {
  router.post('/tournaments', need('tournaments.manage'), wrap(async (req, res) => {
    const b = z.object({
      name: z.string().trim().min(3).max(60).transform((v) => xss(v)),
      size: z.number().refine((n) => (TOURNAMENT_SIZES as readonly number[]).includes(n), 'Size must be 4, 8 or 16'),
      entryFee: z.number().int().min(0).max(100_000),
      startsAt: z.string().datetime(),
    }).parse(req.body);
    res.status(201).json({ id: await openTournament({ ...b, startsAt: new Date(b.startsAt) }, req.user._id) });
  }));

  router.post('/tournaments/:id/cancel', need('tournaments.manage'), wrap(async (req, res) => {
    const tid = id.parse(req.params.id);
    await tournaments().cancel(tid);
    await logAdmin(req.user._id, 'tournament-cancel', undefined, tid);
    res.json({ ok: true });
  }));

  router.post('/tournaments/:id/start', need('tournaments.manage'), wrap(async (req, res) => {
    const tid = id.parse(req.params.id);
    await tournaments().start(tid);
    await logAdmin(req.user._id, 'tournament-start', undefined, tid);
    res.json({ ok: true });
  }));
}
