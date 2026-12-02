import { Router, Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import xss from '../lib/sanitize';
import { z } from 'zod';
import { HttpError } from '../lib/errors';
import { notify, presence } from '../lib/presence';
import { AdminLog, logAdmin } from '../models/AdminLog';
import { AvatarImage } from '../models/AvatarImage';
import { Match } from '../models/Match';
import { Report } from '../models/Report';
import { Transaction } from '../models/Transaction';
import { User } from '../models/User';
import { need } from '../lib/guard';
import { banUpdate, MAX_BAN_DAYS } from '../lib/bans';
import { ROLE_PERMISSIONS } from '@ludo/shared';

type AuthedReq = Request & { user: InstanceType<typeof User> };
const wrap =
  (fn: (req: AuthedReq, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedReq, res).catch(next);
const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DAY = 24 * 60 * 60 * 1000;

/** Fills missing days with 0 so charts always have 7 points. */
function lastDays(rows: { _id: string; n: number }[], days = 7) {
  const map = new Map(rows.map((r) => [r._id, r.n]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.now() - (days - 1 - i) * DAY).toISOString().slice(0, 10);
    return { day, count: map.get(day) ?? 0 };
  });
}

/** Mounted on the admin router, which already enforces the admin role. */
export function registerAdminExtras(router: Router) {
  router.get('/stats', need('stats.view'), wrap(async (_req, res) => {
    const since = new Date(Date.now() - 7 * DAY);
    const day = (field: string) => ({ $dateToString: { format: '%Y-%m-%d', date: field } });
    const [users, banned, openReports, matches24h, signups, matchesPerDay] = await Promise.all([
      User.estimatedDocumentCount(),
      User.countDocuments({ banned: true }),
      Report.countDocuments({ status: 'open' }),
      Match.countDocuments({ endedAt: { $gte: new Date(Date.now() - DAY) } }),
      User.aggregate<{ _id: string; n: number }>([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: day('$createdAt'), n: { $sum: 1 } } }]),
      Match.aggregate<{ _id: string; n: number }>([{ $match: { endedAt: { $gte: since } } }, { $group: { _id: day('$endedAt'), n: { $sum: 1 } } }]),
    ]);
    res.json({ users, banned, online: await presence.count(), openReports, matches24h, signups: lastDays(signups), matches: lastDays(matchesPerDay) });
  }));

  router.get('/users', need('users.list'), wrap(async (req, res) => {
    const q = z.object({
      q: z.string().trim().max(40).optional(),
      page: z.coerce.number().int().min(0).default(0),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    }).parse(req.query);
    const filter = q.q ? { $or: [{ name: new RegExp(escapeRegex(q.q), 'i') }, { email: new RegExp(escapeRegex(q.q), 'i') }] } : {};
    const [rows, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(q.page * q.limit).limit(q.limit)
        .select('name email provider role banned bannedUntil coins diamonds xp stats createdAt').lean(),
      User.countDocuments(filter),
    ]);
    const online = await presence.onlineSet(rows.map((u) => String(u._id)));
    res.json({ total, users: rows.map((u) => ({ ...u, id: String(u._id), online: online.has(String(u._id)) })) });
  }));

  router.post('/users/:id/ban', need('users.ban'), wrap(async (req, res) => {
    const id = objectId.parse(req.params.id);
    const { reason, days } = z.object({ reason: z.string().trim().min(3).max(300).transform((v) => xss(v)), days: z.number().int().min(1).max(MAX_BAN_DAYS).optional() }).parse(req.body);
    if (id === String(req.user._id)) throw new HttpError(400, 'You cannot ban yourself');
    const target = await User.findOneAndUpdate({ _id: id, role: 'user' }, banUpdate(days));
    if (!target) throw new HttpError(404, 'User not found, or is staff (change their role first)');
    notify.kick(id);
    await logAdmin(req.user._id, 'ban', id, days ? `${days} days: ${reason}` : reason);
    res.json({ ok: true });
  }));

  /** Removes an inappropriate profile picture; the player falls back to a ready-made avatar. */
  router.post('/users/:id/remove-avatar', need('reports.review'), wrap(async (req, res) => {
    const id = objectId.parse(req.params.id);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(300).transform((v) => xss(v)) }).parse(req.body);
    await AvatarImage.deleteOne({ user: id });
    const r = await User.updateOne({ _id: id, avatar: /^photo:/ }, { $set: { avatar: 'avatar-1' } });
    if (r.matchedCount === 0) throw new HttpError(404, 'This player has no uploaded picture');
    await logAdmin(req.user._id, 'remove-avatar', id, reason);
    res.json({ ok: true });
  }));

  router.post('/users/:id/grant', need('economy.grant'), wrap(async (req, res) => {
    const id = objectId.parse(req.params.id);
    const b = z.object({
      coins: z.number().int().min(-1_000_000).max(1_000_000).default(0),
      diamonds: z.number().int().min(-10_000).max(10_000).default(0),
      reason: z.string().trim().min(3).max(300).transform((v) => xss(v)),
    }).parse(req.body);
    if (b.coins === 0 && b.diamonds === 0) throw new HttpError(400, 'Nothing to grant');
    // Deductions never push a balance below zero.
    const guard: Record<string, unknown> = { _id: id };
    if (b.coins < 0) guard.coins = { $gte: -b.coins };
    if (b.diamonds < 0) guard.diamonds = { $gte: -b.diamonds };
    const r = await User.updateOne(guard, { $inc: { coins: b.coins, diamonds: b.diamonds } });
    if (r.modifiedCount === 0) throw new HttpError(409, 'User not found or balance too low');
    await Transaction.create({ user: id, kind: 'admin', coins: b.coins, diamonds: b.diamonds });
    await logAdmin(req.user._id, 'grant', id, `coins ${b.coins}, diamonds ${b.diamonds}: ${b.reason}`);
    res.json({ ok: true });
  }));

  router.get('/matches', need('matches.view'), wrap(async (req, res) => {
    const limit = z.coerce.number().int().min(1).max(100).default(25).parse(req.query.limit);
    res.json(await Match.find().sort({ endedAt: -1 }).limit(limit).lean());
  }));

  const logQuery = z.object({
    page: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(30),
    action: z.string().trim().max(40).optional(),
    admin: objectId.optional(),
    target: objectId.optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  });
  const logFilter = (q: z.infer<typeof logQuery>) => ({
    ...(q.action ? { action: q.action } : {}),
    ...(q.admin ? { admin: q.admin } : {}),
    ...(q.target ? { target: q.target } : {}),
    ...(q.from || q.to ? { createdAt: { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) } } : {}),
  });

  router.get('/logs', need('logs.view'), wrap(async (req, res) => {
    const q = logQuery.parse(req.query);
    res.json(await AdminLog.find(logFilter(q)).sort({ createdAt: -1 }).skip(q.page * q.limit).limit(q.limit)
      .populate('admin', 'name').populate('target', 'name').lean());
  }));

  /** CSV export of the audit log (up to 5000 rows, newest first). Cells starting with = + - @ are prefixed so spreadsheets do not run them as formulas. */
  router.get('/logs/export', need('logs.view'), wrap(async (req, res) => {
    const q = logQuery.omit({ page: true, limit: true }).parse(req.query);
    const rows = await AdminLog.find(logFilter({ ...q, page: 0, limit: 1 })).sort({ createdAt: -1 }).limit(5000)
      .populate('admin', 'name').populate('target', 'name').lean();
    const cell = (v: unknown) => {
      let t = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
      return `"${t.replace(/"/g, '""')}"`;
    };
    const lines = ['time,admin,action,target,details', ...rows.map((r) => [
      new Date(r.createdAt as Date).toISOString(), (r.admin as unknown as { name?: string })?.name, r.action, (r.target as unknown as { name?: string })?.name, r.details,
    ].map(cell).join(','))];
    await logAdmin(req.user._id, 'logs-export', undefined, `${rows.length} rows`);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="admin-log.csv"');
    res.send(lines.join('\r\n'));
  }));

  /** What the signed-in staff member may do, so the admin UI can hide the rest. */
  router.get('/me', wrap(async (req, res) => {
    res.json({ role: req.user.role, permissions: ROLE_PERMISSIONS[req.user.role as 'admin' | 'moderator' | 'user'] ?? [] });
  }));

  router.post('/users/:id/role', need('roles.manage'), wrap(async (req, res) => {
    const id = objectId.parse(req.params.id);
    const { role, reason } = z.object({ role: z.enum(['user', 'moderator', 'admin']), reason: z.string().trim().min(3).max(300).transform((v) => xss(v)) }).parse(req.body);
    if (id === String(req.user._id)) throw new HttpError(400, 'You cannot change your own role');
    const target = await User.findById(id).select('role provider');
    if (!target) throw new HttpError(404, 'User not found');
    if (target.provider === 'guest' && role !== 'user') throw new HttpError(400, 'Guest accounts cannot hold staff roles');
    await User.updateOne({ _id: id, role: target.role }, { $set: { role } });
    await logAdmin(req.user._id, 'role', id, `${target.role} -> ${role}: ${reason}`);
    res.json({ ok: true });
  }));
}
