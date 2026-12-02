import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { HttpError } from '../lib/errors';
import { logger } from '../lib/logger';
import { passwordResetEmail, verifyEmailEmail } from '../lib/emailTemplates';
import type { Mailer } from '../lib/mailer';
import { AuthToken } from '../models/AuthToken';
import { User } from '../models/User';
import { secure, wrap } from './helpers';

export const RESET_MINUTES = 30;
export const VERIFY_HOURS = 24;
/** Minimum time between two emails of the same kind to the same account. */
const RESEND_COOLDOWN_MS = 60_000;

/** What the email features need from the app: a way to send mail, and the web address that links point to. */
export interface MailContext {
  mailer: Mailer;
  webOrigin: string;
}

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Creates a one-time link token for the user, replacing any earlier one of the same kind. Returns the raw secret (only its hash is
 * stored), or null when one was sent less than a minute ago.
 */
async function issueToken(userId: unknown, kind: 'reset' | 'verify', ttlMs: number, email?: string): Promise<string | null> {
  if (await AuthToken.exists({ user: userId, kind, createdAt: { $gt: new Date(Date.now() - RESEND_COOLDOWN_MS) } })) return null;
  const token = randomBytes(32).toString('base64url');
  await AuthToken.deleteMany({ user: userId, kind });
  await AuthToken.create({ user: userId, kind, hash: hashOf(token), email, expiresAt: new Date(Date.now() + ttlMs) });
  return token;
}

/** Atomically uses up a link token (a second use of the same link finds nothing). */
const consumeToken = (token: string, kind: 'reset' | 'verify') =>
  AuthToken.findOneAndDelete({ hash: hashOf(token), kind, expiresAt: { $gt: new Date() } });

/** Emails a confirmation link to an account with an unconfirmed address. Never throws: a mail problem must not break sign-up. */
export async function sendVerificationEmail(ctx: MailContext, user: { _id: unknown; email?: string | null; emailVerified?: boolean | null }): Promise<boolean> {
  if (!ctx.mailer.enabled || !user.email || user.emailVerified) return false;
  try {
    const token = await issueToken(user._id, 'verify', VERIFY_HOURS * 3_600_000, user.email);
    if (!token) return false;
    await ctx.mailer.send(verifyEmailEmail(user.email, `${ctx.webOrigin}/verify-email?token=${token}`, VERIFY_HOURS));
    return true;
  } catch (err) {
    logger.error({ err }, 'could not send the confirmation email');
    return false;
  }
}

const tokenBody = z.object({ token: z.string().min(20).max(100) });
const INVALID_LINK = () => new HttpError(400, 'This link is invalid or has expired. Ask for a new one.', 'INVALID_LINK');

export function authEmailRouter(ctx: MailContext) {
  const router = Router();

  /**
   * Always answers 204 for a well-formed address, whether or not an account exists, and does not wait for the email to be sent, so
   * neither the answer nor the response time reveals which addresses are registered.
   */
  router.post('/forgot', wrap(async (req, res) => {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    if (!ctx.mailer.enabled) throw new HttpError(503, 'Password reset by email is not available right now.');
    const user = await User.findOne({ email: email.toLowerCase(), provider: 'email', banned: false });
    res.status(204).end();
    if (!user?.email) return;
    void (async () => {
      const token = await issueToken(user._id, 'reset', RESET_MINUTES * 60_000);
      if (token) await ctx.mailer.send(passwordResetEmail(user.email!, `${ctx.webOrigin}/reset-password?token=${token}`, RESET_MINUTES));
    })().catch((err) => logger.error({ err }, 'could not send the password reset email'));
  }));

  /** Sets a new password from an emailed link. The link works once; every signed-in device is signed out and any lockout is lifted. */
  router.post('/reset', wrap(async (req, res) => {
    const { token, password } = tokenBody.extend({ password: z.string().min(8).max(100) }).parse(req.body);
    const used = await consumeToken(token, 'reset');
    if (!used) throw INVALID_LINK();
    const r = await User.updateOne(
      { _id: used.user, provider: 'email' },
      // Reaching the link proves control of the mailbox, so the address counts as confirmed too.
      { $set: { passwordHash: await bcrypt.hash(password, 12), sessions: [], sessionMeta: [], loginFailures: 0, emailVerified: true }, $unset: { lockedUntil: 1 } },
    );
    if (r.matchedCount === 0) throw INVALID_LINK();
    res.status(204).end();
  }));

  router.post('/verify/send', ...secure(async (req, res) => {
    const { user } = req.session;
    if (!ctx.mailer.enabled) throw new HttpError(503, 'Email is not available right now.');
    if (!user.email) throw new HttpError(400, 'This account has no email address');
    if (user.emailVerified) throw new HttpError(409, 'Your email is already confirmed');
    if (!(await sendVerificationEmail(ctx, user))) throw new HttpError(429, 'We just sent you an email. Check your inbox, or try again in a minute.', 'RATE_LIMITED');
    res.status(204).end();
  }));

  router.post('/verify', wrap(async (req, res) => {
    const { token } = tokenBody.parse(req.body);
    const used = await consumeToken(token, 'verify');
    if (!used) throw INVALID_LINK();
    // Only confirms the address the link was sent to.
    const r = await User.updateOne({ _id: used.user, email: used.email }, { $set: { emailVerified: true } });
    if (r.matchedCount === 0) throw INVALID_LINK();
    res.status(204).end();
  }));

  return router;
}
