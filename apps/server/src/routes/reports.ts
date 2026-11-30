import { Router, Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import xss from '../lib/sanitize';
import { z } from 'zod';
import { HttpError } from '../lib/errors';
import { REPORT_REASONS, Report } from '../models/Report';
import { User } from '../models/User';
import { checkReportAllowed, DUPLICATE_WINDOW_MS } from '../reportPolicy';
import { authenticate } from './users';

const schema = z.object({
  userId: z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid user id'),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(500).optional().transform((v) => (v ? xss(v) : '')),
  roomCode: z.string().trim().max(8).optional(),
});

export const reportsRouter = Router();

reportsRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await authenticate(req.headers.authorization?.replace(/^Bearer /, ''));
    const body = schema.parse(req.body);
    const since = new Date(Date.now() - DUPLICATE_WINDOW_MS);
    const [targetExists, dup, today] = await Promise.all([
      User.exists({ _id: body.userId }),
      Report.exists({ reporter: user._id, target: body.userId, createdAt: { $gte: since } }),
      Report.countDocuments({ reporter: user._id, createdAt: { $gte: since } }),
    ]);
    const denied = checkReportAllowed({
      reporterId: String(user._id), targetId: body.userId, targetExists: !!targetExists, hasRecentDuplicate: !!dup, reportsToday: today,
    });
    if (denied) throw new HttpError(denied.status, denied.message);
    await Report.create({ reporter: user._id, target: body.userId, reason: body.reason, details: body.details, roomCode: body.roomCode?.toUpperCase() });
    res.status(201).json({ ok: true });
  } catch (e) {
    next(e);
  }
});
