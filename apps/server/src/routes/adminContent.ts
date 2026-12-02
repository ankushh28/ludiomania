import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { CATALOG, getItem, MAX_ITEM_PRICE, withOverride } from '@ludo/shared';
import { analytics } from '../lib/analytics';
import { HttpError } from '../lib/errors';
import { need } from '../lib/guard';
import xss from '../lib/sanitize';
import { overrides } from '../lib/storeCatalog';
import { logAdmin } from '../models/AdminLog';
import { Announcement, CatalogOverrideModel, TournamentTemplate } from '../models/content';
import { wrap } from './helpers';
import { openTournament } from './tournaments';

const clean = z.string().trim().transform((v) => xss(v));
const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');
/** Staff routes run behind the admin gate, which has already put the signed-in staff member on `req.user`. */
const adminId = (req: unknown) => (req as { user: { _id: unknown } }).user._id;
const reason = z.object({ reason: clean.pipe(z.string().min(3).max(300)) });

/** Announcements, store management, tournament templates and analytics. Mounted on the admin router. */
export function registerAdminContent(router: Router) {
  // ---------- analytics ----------
  router.get('/analytics', need('stats.view'), wrap(async (_req, res) => {
    res.json(await analytics());
  }));

  // ---------- announcements ----------
  const announcementBody = z.object({
    title: clean.pipe(z.string().min(3).max(80)),
    body: clean.pipe(z.string().min(3).max(400)),
    kind: z.enum(['info', 'event', 'warning']).default('info'),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
  }).refine((b) => Date.parse(b.endsAt) > Date.parse(b.startsAt), { message: 'The end must be after the start', path: ['endsAt'] });

  router.get('/announcements', need('announcements.manage'), wrap(async (_req, res) => {
    res.json(await Announcement.find().sort({ startsAt: -1 }).limit(100).lean());
  }));
  router.post('/announcements', need('announcements.manage'), wrap(async (req, res) => {
    const b = announcementBody.parse(req.body);
    const a = await Announcement.create({ ...b, startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt), createdBy: adminId(req) });
    await logAdmin(adminId(req), 'announcement-create', undefined, a.title);
    res.status(201).json({ id: String(a._id) });
  }));
  router.delete('/announcements/:id', need('announcements.manage'), wrap(async (req, res) => {
    const a = await Announcement.findByIdAndDelete(objectId.parse(req.params.id));
    if (!a) throw new HttpError(404, 'Announcement not found');
    await logAdmin(adminId(req), 'announcement-delete', undefined, a.title);
    res.status(204).end();
  }));

  // ---------- store management ----------
  router.get('/catalog', need('catalog.manage'), wrap(async (_req, res) => {
    const o = await overrides();
    res.json(CATALOG.map((item) => ({ ...withOverride(item, o.get(item.id)), basePrice: item.price, overridden: o.has(item.id), editable: item.price > 0 && !item.exclusive })));
  }));

  const overrideBody = z.object({
    price: z.number().int().min(1).max(MAX_ITEM_PRICE).optional(),
    disabled: z.boolean().optional(),
    availableUntil: z.string().datetime().optional(),
  }).and(reason);

  router.put('/catalog/:itemId', need('catalog.manage'), wrap(async (req, res) => {
    const item = getItem(z.string().max(64).parse(req.params.itemId));
    if (!item) throw new HttpError(404, 'Item not found');
    if (item.price <= 0 || item.exclusive) throw new HttpError(400, 'Free and reward-only items cannot be changed');
    const { reason: why, ...change } = overrideBody.parse(req.body);
    await CatalogOverrideModel.updateOne({ itemId: item.id }, { $set: { ...change, updatedBy: adminId(req) } }, { upsert: true });
    await logAdmin(adminId(req), 'catalog-update', undefined, `${item.id}: ${JSON.stringify(change)} (${why})`);
    res.json({ ok: true });
  }));

  router.delete('/catalog/:itemId', need('catalog.manage'), wrap(async (req, res) => {
    const r = await CatalogOverrideModel.deleteOne({ itemId: z.string().max(64).parse(req.params.itemId) });
    if (r.deletedCount === 0) throw new HttpError(404, 'This item has no changes to undo');
    await logAdmin(adminId(req), 'catalog-reset', undefined, String(req.params.itemId));
    res.status(204).end();
  }));

  // ---------- tournament templates ----------
  const templateBody = z.object({
    name: clean.pipe(z.string().min(3).max(60)),
    size: z.union([z.literal(4), z.literal(8), z.literal(16)]),
    entryFee: z.number().int().min(0).max(100_000),
    startsInMinutes: z.number().int().min(2).max(10_080),
  });

  router.get('/tournament-templates', need('tournaments.manage'), wrap(async (_req, res) => {
    res.json(await TournamentTemplate.find().sort({ createdAt: -1 }).limit(100).lean());
  }));
  router.post('/tournament-templates', need('tournaments.manage'), wrap(async (req, res) => {
    const t = await TournamentTemplate.create({ ...templateBody.parse(req.body), createdBy: adminId(req) });
    await logAdmin(adminId(req), 'template-create', undefined, t.name);
    res.status(201).json({ id: String(t._id) });
  }));
  router.delete('/tournament-templates/:id', need('tournaments.manage'), wrap(async (req, res) => {
    const t = await TournamentTemplate.findByIdAndDelete(objectId.parse(req.params.id));
    if (!t) throw new HttpError(404, 'Template not found');
    await logAdmin(adminId(req), 'template-delete', undefined, t.name);
    res.status(204).end();
  }));
  /** Opens a new tournament from the template: registration starts now and the bracket starts `startsInMinutes` later. */
  router.post('/tournament-templates/:id/launch', need('tournaments.manage'), wrap(async (req, res) => {
    const t = await TournamentTemplate.findById(objectId.parse(req.params.id));
    if (!t) throw new HttpError(404, 'Template not found');
    const id = await openTournament({ name: t.name, size: t.size, entryFee: t.entryFee, startsAt: new Date(Date.now() + t.startsInMinutes * 60_000) }, adminId(req));
    res.status(201).json({ id });
  }));
}

/** Players' view of the announcements that are running now (newest first). Mounted at /api/announcements, no sign-in needed. */
export const announcementsRouter = Router();
announcementsRouter.get('/', wrap(async (_req, res) => {
  const now = new Date();
  const rows = await Announcement.find({ startsAt: { $lte: now }, endsAt: { $gt: now } }).sort({ startsAt: -1 }).limit(5).select('title body kind endsAt').lean();
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.json(rows.map((a) => ({ id: String(a._id), title: a.title, body: a.body, kind: a.kind, endsAt: a.endsAt })));
}));
