import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import sanitizeText from '../lib/sanitize';
import { logger } from '../lib/logger';
import type { Metrics } from '../lib/metrics';

const body = z.object({
  message: z.string().max(500),
  stack: z.string().max(4000).optional(),
  url: z.string().max(300).optional(),
  digest: z.string().max(100).optional(),
});

/** Lets the web app report crashes (React error boundaries) so they show up in server logs and metrics. */
export function clientErrorsRouter(metrics: Metrics) {
  const router = Router();
  router.post('/', rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false }), (req, res) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid report' });
    const e = parsed.data;
    metrics.clientErrors.inc();
    logger.warn(
      { reqId: res.locals.requestId, clientError: { message: sanitizeText(e.message), stack: e.stack, url: e.url && sanitizeText(e.url), digest: e.digest }, ua: req.headers['user-agent'] },
      'client error',
    );
    res.status(204).end();
  });
  return router;
}
