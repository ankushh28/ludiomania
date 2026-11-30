import type { NextFunction, Request, Response } from 'express';
import { can, type Permission } from '@ludo/shared';
import { HttpError } from './errors';

/** Route guard for staff routes: `req.user` (set by the admin gate) must hold the permission through their role. */
export const need = (permission: Permission) => (req: Request, _res: Response, next: NextFunction) => {
  const role = (req as Request & { user?: { role?: string } }).user?.role;
  if (can(role, permission)) return next();
  next(new HttpError(403, 'Your role does not allow this action', 'PERMISSION_DENIED'));
};
