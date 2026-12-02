import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { deleteAccount, exportAccount } from '../lib/accountData';
import { HttpError } from '../lib/errors';
import { isLocked, minutesLeft, recordFailure } from '../lib/lockout';
import { User } from '../models/User';
import { checkSecondFactor } from './auth';
import { secure } from './helpers';

/** Your own data: download a copy, or delete the account. Mounted at /api/users/me. */
export const accountRouter = Router();

accountRouter.get('/export', ...secure(async (req, res) => {
  const data = await exportAccount(String(req.session.user._id));
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="ludomania-my-data.json"');
  res.send(JSON.stringify(data, null, 2));
}));

const deleteBody = z.object({
  /** Typed by the player so a stray click cannot delete an account. */
  confirm: z.literal('DELETE'),
  password: z.string().max(100).optional(),
  totp: z.string().regex(/^\d{6}$/).optional(),
  recoveryCode: z.string().min(8).max(40).optional(),
});

accountRouter.delete('/', ...secure(async (req, res) => {
  const body = deleteBody.parse(req.body);
  const { user } = req.session;
  if (user.role !== 'user') throw new HttpError(403, 'Staff accounts cannot be deleted here. Ask another admin to remove your role first.');
  if (user.provider === 'email') {
    // Password accounts prove it is really them: password, plus the second factor when it is on.
    const full = await User.findById(user._id).select('+passwordHash');
    if (full && isLocked(full)) throw new HttpError(429, `Too many failed attempts. Try again in ${minutesLeft(full)} minutes.`, 'ACCOUNT_LOCKED');
    if (!body.password || !full?.passwordHash || !(await bcrypt.compare(body.password, full.passwordHash))) {
      await recordFailure(user._id);
      throw new HttpError(401, 'Password is incorrect', 'INVALID_CREDENTIALS');
    }
    if (user.totp?.enabled && !(await checkSecondFactor(user._id, body.totp, body.recoveryCode))) {
      await recordFailure(user._id);
      throw new HttpError(401, 'Invalid or already used code', 'INVALID_TOTP');
    }
  }
  await deleteAccount(String(user._id));
  res.status(204).end();
}));
