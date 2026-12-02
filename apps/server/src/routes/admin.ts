import { Router, Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import xss from '../lib/sanitize';
import { z } from 'zod';
import { HttpError } from '../lib/errors';
import { notify } from '../lib/presence';
import { Report } from '../models/Report';
import { User } from '../models/User';
import { authenticateSession } from './users';
import { isStaff } from '@ludo/shared';
import { need } from '../lib/guard';
import { config } from '../config';
import { registerAdminExtras } from './adminExtra';
import { registerAdminTournaments } from './tournaments';
import { registerAdminContent } from './adminContent';
import { banUpdate, MAX_BAN_DAYS, unbanUpdate } from '../lib/bans';
import { logAdmin } from '../models/AdminLog';

type AuthedReq = Request & { user: InstanceType<typeof User> };
const wrap =
  (fn: (req: AuthedReq, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedReq, res).catch(next);
const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');

export const adminRouter = Router();
adminRouter.use(async (req, _res, next) => {
  try {
    const { user, mfa } = await authenticateSession(req.headers.authorization?.replace(/^Bearer /, ''));
    if (!isStaff(user.role)) throw new HttpError(403, 'Staff access required');
    if (config.REQUIRE_STAFF_2FA && !mfa) {
      throw new HttpError(403, 'Staff must sign in with email, password and a two-factor code', 'STAFF_2FA_REQUIRED');
    }
    (req as AuthedReq).user = user;
    next();
  } catch (e) {
    next(e);
  }
});

adminRouter.get('/reports', need('reports.review'), wrap(async (req, res) => {
  const q = z.object({
    status: z.enum(['open', 'actioned', 'dismissed']).default('open'),
    page: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }).parse(req.query);
  const rows = await Report.find({ status: q.status }).sort({ createdAt: -1 }).skip(q.page * q.limit).limit(q.limit)
    .populate('reporter', 'name').populate('target', 'name banned').lean();
  const targets = rows.map((r) => (r.target as unknown as { _id: unknown })?._id).filter(Boolean);
  const counts = await Report.aggregate<{ _id: unknown; n: number }>([
    { $match: { target: { $in: targets }, status: 'open' } }, { $group: { _id: '$target', n: { $sum: 1 } } },
  ]);
  const byTarget = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json(rows.map((r) => ({ ...r, openReportsAgainstTarget: byTarget.get(String((r.target as unknown as { _id: unknown })?._id)) ?? 0 })));
}));

adminRouter.patch('/reports/:id', need('reports.review'), wrap(async (req, res) => {
  const id = objectId.parse(req.params.id);
  const body = z.object({
    status: z.enum(['actioned', 'dismissed']),
    note: z.string().trim().max(500).optional().transform((v) => (v ? xss(v) : undefined)),
    ban: z.boolean().optional(),
    /** With `ban`: suspend for this many days instead of for good. */
    banDays: z.number().int().min(1).max(MAX_BAN_DAYS).optional(),
  }).parse(req.body);
  if (body.ban && body.status !== 'actioned') throw new HttpError(400, 'Only actioned reports can ban');

  const report = await Report.findOneAndUpdate(
    { _id: id, status: 'open' },
    { status: body.status, resolvedBy: req.user._id, resolutionNote: body.note, resolvedAt: new Date() },
  );
  if (!report) throw new HttpError(404, 'Open report not found');

  if (body.ban) {
    const target = await User.findOneAndUpdate({ _id: report.target, role: 'user' }, banUpdate(body.banDays));
    if (target) {
      // Close the rest of this player's open reports with the same decision.
      await Report.updateMany({ target: report.target, status: 'open' }, { status: 'actioned', resolvedBy: req.user._id, resolutionNote: 'Player banned', resolvedAt: new Date() });
      notify.kick(String(report.target));
    }
  }
  await logAdmin(req.user._id, body.ban ? 'report-ban' : `report-${body.status}`, report.target, body.note ?? '');
  res.json({ ok: true });
}));

adminRouter.post('/users/:id/unban', need('users.ban'), wrap(async (req, res) => {
  const r = await User.updateOne({ _id: objectId.parse(req.params.id) }, unbanUpdate);
  if (r.matchedCount === 0) throw new HttpError(404, 'User not found');
  await logAdmin(req.user._id, 'unban', req.params.id);
  res.json({ ok: true });
}));

registerAdminExtras(adminRouter);
registerAdminTournaments(adminRouter);
registerAdminContent(adminRouter);
