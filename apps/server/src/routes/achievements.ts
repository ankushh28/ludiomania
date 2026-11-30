import { Router } from 'express';
import { ACHIEVEMENTS, progressOf } from '@ludo/shared';
import { authenticate } from './users';

export const achievementsRouter = Router();

achievementsRouter.get('/', async (req, res, next) => {
  try {
    const user = await authenticate(req.headers.authorization?.replace(/^Bearer /, ''));
    const unlocked = new Map((user.achievements ?? []).map((a) => [a.id, a.at]));
    const counters = user.counters ?? {};
    res.json(ACHIEVEMENTS.map((d) => ({
      ...d,
      progress: progressOf(d, counters),
      unlockedAt: unlocked.get(d.id)?.toISOString() ?? null,
    })));
  } catch (e) {
    next(e);
  }
});
