import { Router, Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../lib/errors';
import { notify, presence } from '../lib/presence';
import { Friendship } from '../models/Friendship';
import { User, UserDoc, levelFromXp } from '../models/User';
import { authenticate } from './users';

type AuthedReq = Request & { user: InstanceType<typeof User> };
const wrap =
  (fn: (req: AuthedReq, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedReq, res).catch(next);

const slim = (u: Pick<UserDoc, 'name' | 'avatar' | 'xp'> & { _id: unknown }, online: Set<string>) => ({
  id: String(u._id), name: u.name, avatar: u.avatar ?? 'avatar-1', level: levelFromXp(u.xp ?? 0), online: online.has(String(u._id)),
});

const userId = z.object({ userId: z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid user id') });
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const friendsRouter = Router();
friendsRouter.use(async (req, _res, next) => {
  try {
    (req as AuthedReq).user = await authenticate(req.headers.authorization?.replace(/^Bearer /, ''));
    next();
  } catch (e) {
    next(e);
  }
});

const pair = (a: string, b: string) => ({ $or: [{ requester: a, recipient: b }, { requester: b, recipient: a }] });

friendsRouter.get('/', wrap(async (req, res) => {
  const me = String(req.user._id);
  const rows = await Friendship.find({ status: 'accepted', $or: [{ requester: me }, { recipient: me }] }).lean();
  const ids = rows.map((r) => (String(r.requester) === me ? r.recipient : r.requester));
  const users = await User.find({ _id: { $in: ids } }).select('name avatar xp').lean();
  const online = await presence.onlineSet(users.map((u) => String(u._id)));
  res.json(users.map((u) => slim(u as never, online)).sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name)));
}));

friendsRouter.get('/requests', wrap(async (req, res) => {
  const rows = await Friendship.find({ recipient: req.user._id, status: 'pending' }).sort({ createdAt: -1 }).limit(50).lean();
  const users = await User.find({ _id: { $in: rows.map((r) => r.requester) } }).select('name avatar xp').lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const online = await presence.onlineSet(users.map((u) => String(u._id)));
  res.json(rows.flatMap((r) => { const u = byId.get(String(r.requester)); return u ? [{ requestId: String(r._id), from: slim(u as never, online) }] : []; }));
}));

friendsRouter.get('/blocked', wrap(async (req, res) => {
  const rows = await Friendship.find({ requester: req.user._id, status: 'blocked' }).lean();
  const users = await User.find({ _id: { $in: rows.map((r) => r.recipient) } }).select('name avatar xp').lean();
  const online = await presence.onlineSet(users.map((u) => String(u._id)));
  res.json(users.map((u) => slim(u as never, online)));
}));

friendsRouter.get('/search', wrap(async (req, res) => {
  const q = z.string().trim().min(2).max(24).parse(req.query.q);
  const me = String(req.user._id);
  const found = await User.find({ name: new RegExp(`^${escapeRegex(q)}`, 'i'), _id: { $ne: me }, banned: false, deletedAt: { $exists: false } })
    .select('name avatar xp').limit(10).lean();
  const rels = await Friendship.find({ $or: [{ requester: me }, { recipient: me }] }).lean();
  const online = await presence.onlineSet(found.map((u) => String(u._id)));
  const out = found.flatMap((u) => {
    const id = String(u._id);
    const rel = rels.find((r) => [String(r.requester), String(r.recipient)].includes(id));
    if (rel?.status === 'blocked') return []; // hidden in both directions
    const relation = !rel ? 'none' : rel.status === 'accepted' ? 'friend' : String(rel.requester) === me ? 'sent' : 'received';
    return [{ ...slim(u as never, online), relation }];
  });
  res.json(out);
}));

friendsRouter.post('/requests', wrap(async (req, res) => {
  const { userId: target } = userId.parse(req.body);
  const me = String(req.user._id);
  if (target === me) throw new HttpError(400, 'You cannot add yourself');
  if (!(await User.exists({ _id: target, banned: false, deletedAt: { $exists: false } }))) throw new HttpError(404, 'Player not found');
  const existing = await Friendship.findOne(pair(me, target));
  if (existing) {
    if (existing.status === 'blocked') throw new HttpError(403, 'Unable to send request');
    if (existing.status === 'accepted') throw new HttpError(409, 'Already friends');
    if (String(existing.requester) === me) throw new HttpError(409, 'Request already sent');
    existing.status = 'accepted'; // they already asked us: mutual intent
    await existing.save();
    notify.toUser(target, 'friends:changed');
    res.json({ status: 'accepted' });
    return;
  }
  await Friendship.create({ requester: me, recipient: target, status: 'pending' });
  notify.toUser(target, 'friends:changed');
  res.status(201).json({ status: 'pending' });
}));

friendsRouter.post('/requests/:id/accept', wrap(async (req, res) => {
  const row = await Friendship.findOneAndUpdate(
    { _id: z.string().refine(mongoose.isValidObjectId).parse(req.params.id), recipient: req.user._id, status: 'pending' },
    { status: 'accepted' },
  );
  if (!row) throw new HttpError(404, 'Request not found');
  notify.toUser(String(row.requester), 'friends:changed');
  res.json({ status: 'accepted' });
}));

friendsRouter.delete('/requests/:id', wrap(async (req, res) => {
  const row = await Friendship.findOneAndDelete({
    _id: z.string().refine(mongoose.isValidObjectId).parse(req.params.id), status: 'pending',
    $or: [{ recipient: req.user._id }, { requester: req.user._id }],
  });
  if (!row) throw new HttpError(404, 'Request not found');
  notify.toUser(String(row.requester), 'friends:changed');
  notify.toUser(String(row.recipient), 'friends:changed');
  res.status(204).end();
}));

friendsRouter.delete('/blocked/:userId', wrap(async (req, res) => {
  const { userId: target } = userId.parse(req.params);
  await Friendship.deleteOne({ requester: req.user._id, recipient: target, status: 'blocked' });
  res.status(204).end();
}));

friendsRouter.delete('/:userId', wrap(async (req, res) => {
  const { userId: target } = userId.parse(req.params);
  const me = String(req.user._id);
  const row = await Friendship.findOneAndDelete({ status: 'accepted', ...pair(me, target) });
  if (!row) throw new HttpError(404, 'Not friends');
  notify.toUser(target, 'friends:changed');
  res.status(204).end();
}));

friendsRouter.post('/block', wrap(async (req, res) => {
  const { userId: target } = userId.parse(req.body);
  const me = String(req.user._id);
  if (target === me) throw new HttpError(400, 'You cannot block yourself');
  await Friendship.deleteMany(pair(me, target));
  await Friendship.create({ requester: me, recipient: target, status: 'blocked' });
  notify.toUser(target, 'friends:changed');
  res.status(201).json({ status: 'blocked' });
}));
