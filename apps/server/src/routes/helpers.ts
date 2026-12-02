import type { NextFunction, Request, Response } from 'express';
import { authenticateSession } from './users';

type Handler = (req: Request, res: Response) => Promise<void>;

/** Sends a rejected promise from an async route handler to the error middleware. */
export const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

export type SessionReq = Request & { session: Awaited<ReturnType<typeof authenticateSession>> };

const needSession = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    (req as SessionReq).session = await authenticateSession(req.headers.authorization?.replace(/^Bearer /, ''));
    next();
  } catch (e) { next(e); }
};

/** Route handlers that need a signed-in session: `router.get('/x', ...secure(async (req, res) => { req.session.user ... }))`. */
export const secure = (fn: (req: SessionReq, res: Response) => Promise<void>) => [needSession, wrap((req, res) => fn(req as SessionReq, res))];
