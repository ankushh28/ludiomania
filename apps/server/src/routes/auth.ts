import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import xss from '../lib/sanitize';
import { z } from 'zod';
import { config } from '../config';
import { HttpError } from '../lib/errors';
import { signToken, verifyToken } from '../lib/auth';
import { clearFailures, isLocked, minutesLeft, recordFailure } from '../lib/lockout';
import { generateSecret, openSecret, otpauthUrl, sealSecret, verifyTotp } from '../lib/totp';
import { secure, wrap } from './helpers';
import { sendVerificationEmail, type MailContext } from './authEmail';
import { enforceBan } from '../lib/bans';
import { touchActivity } from '../lib/analytics';
import { clearSessionCookie, setSessionCookie, type CookieAuth } from '../lib/cookies';
import { COOKIE_SESSION_TOKEN } from '@ludo/shared';
import { claimMatchesNonce, consumeNonce, issueNonce } from '../lib/nonce';
import { User, UserDoc, levelFromXp } from '../models/User';
import { DEFAULT_EQUIPPED, FREE_ITEM_IDS, normalizeRole, type PublicUser } from '@ludo/shared';

export function toPublic(u: UserDoc): PublicUser {
  return {
    id: String(u._id),
    name: u.name,
    avatar: u.avatar ?? 'avatar-1',
    coins: u.coins ?? 0,
    diamonds: u.diamonds ?? 0,
    xp: u.xp ?? 0,
    level: levelFromXp(u.xp ?? 0),
    stats: { played: u.stats?.played ?? 0, won: u.stats?.won ?? 0 },
    role: normalizeRole(u.role),
    inventory: [...new Set([...FREE_ITEM_IDS, ...(u.inventory ?? [])])],
    equipped: {
      boardTheme: u.equipped?.boardTheme ?? DEFAULT_EQUIPPED.boardTheme,
      diceSkin: u.equipped?.diceSkin ?? DEFAULT_EQUIPPED.diceSkin,
      tokenSkin: u.equipped?.tokenSkin ?? DEFAULT_EQUIPPED.tokenSkin,
      frame: u.equipped?.frame ?? DEFAULT_EQUIPPED.frame,
    },
  };
}

const adminEmails = new Set(config.ADMIN_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean));

/** `mfa` marks a session that was opened with a second factor (required for staff when REQUIRE_STAFF_2FA is on). */
async function issue(user: InstanceType<typeof User>, req: Request, mfa = false) {
  const sid = randomUUID();
  if (user.email && adminEmails.has(user.email) && user.role !== 'admin') user.role = 'admin';
  void touchActivity(user).catch(() => undefined); // a failure to count a visit must never block a sign-in
  user.sessions = [...(user.sessions ?? []).slice(-9), sid];
  const meta = [...(user.sessionMeta ?? []), { sid, createdAt: new Date(), ip: req.ip ?? '', agent: (req.get('user-agent') ?? '').slice(0, 200), mfa }];
  user.sessionMeta = meta.filter((m) => user.sessions.includes(m.sid as string)) as typeof user.sessionMeta;
  await user.save();
  return { token: signToken(String(user._id), sid), user: toPublic(user.toObject() as unknown as UserDoc) };
}

/** Sends a new session. In cookie mode the token goes into an httpOnly cookie and the body carries only a placeholder. */
function respond(res: Response, session: { token: string; user: PublicUser }) {
  const cookie = res.app.locals.cookieAuth as CookieAuth | undefined;
  if (!cookie) return void res.json(session);
  setSessionCookie(res, cookie, session.token);
  res.json({ ...session, token: COOKIE_SESSION_TOKEN });
}

const displayName = z.string().trim().min(2).max(24).transform((v) => xss(v));
// Compared against when the account does not exist, so response time doesn't reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

const googleClient = new OAuth2Client();
const appleJwks = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

export const authRouter = Router();

authRouter.post('/guest', wrap(async (req, res) => {
  const body = z.object({ name: displayName.optional() }).parse(req.body ?? {});
  const user = await User.create({
    name: body.name ?? `Guest${Math.floor(1000 + Math.random() * 9000)}`,
    provider: 'guest',
    providerId: randomUUID(),
    avatar: `avatar-${1 + Math.floor(Math.random() * 8)}`,
  });
  respond(res.status(201), await issue(user, req));
}));

authRouter.post('/register', wrap(async (req, res) => {
  const body = z.object({ name: displayName, email: z.string().email(), password: z.string().min(8).max(100) }).parse(req.body);
  if (await User.exists({ email: body.email.toLowerCase() })) throw new HttpError(409, 'Email already registered');
  const user = await User.create({
    name: body.name,
    email: body.email,
    passwordHash: await bcrypt.hash(body.password, 12),
    provider: 'email',
    providerId: body.email.toLowerCase(),
  });
  // Fire and forget: a mail problem must never block someone from playing.
  void sendVerificationEmail(res.app.locals.mail as MailContext, user);
  respond(res.status(201), await issue(user, req));
}));

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const normalizeRecovery = (v: string) => v.replace(/[^a-z0-9]/gi, '').toLowerCase();

/** Checks a TOTP code or a one-time recovery code for this user. Replays of a used TOTP step are refused. */
export async function checkSecondFactor(userId: unknown, code: string | undefined, recoveryCode: string | undefined): Promise<boolean> {
  const u = await User.findById(userId).select('+totp.secret +totp.recovery');
  if (!u?.totp?.enabled || !u.totp.secret) return false;
  if (code) {
    const step = verifyTotp(openSecret(u.totp.secret, config.JWT_SECRET), code);
    if (step === null) return false;
    const r = await User.updateOne({ _id: userId, 'totp.lastStep': { $lt: step } }, { $set: { 'totp.lastStep': step } });
    return r.modifiedCount === 1;
  }
  if (recoveryCode) {
    const h = sha(normalizeRecovery(recoveryCode));
    const r = await User.updateOne({ _id: userId, 'totp.recovery': h }, { $pull: { 'totp.recovery': h } });
    return r.modifiedCount === 1;
  }
  return false;
}

authRouter.post('/login', wrap(async (req, res) => {
  const body = z.object({
    email: z.string().email(), password: z.string().min(1).max(100),
    totp: z.string().regex(/^\d{6}$/).optional(), recoveryCode: z.string().min(8).max(40).optional(),
  }).parse(req.body);
  const user = await User.findOne({ email: body.email.toLowerCase() }).select('+passwordHash');
  if (user && isLocked(user)) throw new HttpError(429, `Too many failed attempts. Try again in ${minutesLeft(user)} minutes.`, 'ACCOUNT_LOCKED');
  const ok = await bcrypt.compare(body.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.passwordHash || !ok) {
    if (user) await recordFailure(user._id);
    throw new HttpError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }
  await enforceBan(user);
  let mfa = false;
  if (user.totp?.enabled) {
    if (!body.totp && !body.recoveryCode) throw new HttpError(401, 'Enter the code from your authenticator app', 'TOTP_REQUIRED');
    if (!(await checkSecondFactor(user._id, body.totp, body.recoveryCode))) {
      await recordFailure(user._id);
      throw new HttpError(401, 'Invalid or already used code', 'INVALID_TOTP');
    }
    mfa = true;
  }
  await clearFailures(user._id);
  respond(res, await issue(user, req, mfa));
}));

/** `email` must already be verified by the provider (callers only pass verified addresses). */
async function findOrCreateSocial(provider: 'google' | 'apple', providerId: string, email: string | undefined, name: string) {
  let user = await User.findOne({ provider, providerId });
  if (!user) {
    user = await User.create({
      name: xss(name).slice(0, 24) || 'Player',
      email: email && !(await User.exists({ email })) ? email : undefined,
      emailVerified: !!email,
      provider,
      providerId,
      avatar: `avatar-${1 + Math.floor(Math.random() * 8)}`,
    });
  }
  await enforceBan(user);
  return user;
}

/** Which social providers are configured, so the web client only shows working buttons. */
authRouter.get('/providers', (req, res) => {
  res.json({
    email: (req.app.locals.mail as MailContext).mailer.enabled,
    google: config.GOOGLE_CLIENT_ID ? { clientId: config.GOOGLE_CLIENT_ID } : null,
    apple: config.APPLE_CLIENT_ID ? { clientId: config.APPLE_CLIENT_ID, redirectURI: config.APPLE_REDIRECT_URI || config.CLIENT_ORIGIN } : null,
  });
});

/** A fresh one-time nonce to hand to the provider before sign-in. */
authRouter.post('/nonce', wrap(async (_req, res) => {
  res.json({ nonce: await issueNonce() });
}));

const socialBody = z.object({ idToken: z.string().min(10), nonce: z.string().length(32) });

authRouter.post('/google', wrap(async (req, res) => {
  if (!config.GOOGLE_CLIENT_ID) throw new HttpError(503, 'Google login is not configured');
  const { idToken, nonce } = socialBody.parse(req.body);
  const ticket = await googleClient.verifyIdToken({ idToken, audience: config.GOOGLE_CLIENT_ID });
  const p = ticket.getPayload();
  if (!p?.sub) throw new HttpError(401, 'Invalid Google token');
  if (!claimMatchesNonce(p.nonce, nonce) || !(await consumeNonce(nonce))) throw new HttpError(401, 'Sign-in expired, please try again');
  respond(res, await issue(await findOrCreateSocial('google', p.sub, p.email_verified ? p.email : undefined, p.name ?? 'Player'), req));
}));

authRouter.post('/apple', wrap(async (req, res) => {
  if (!config.APPLE_CLIENT_ID) throw new HttpError(503, 'Apple login is not configured');
  const body = socialBody.extend({ name: displayName.optional() }).parse(req.body);
  const { payload } = await jwtVerify(body.idToken, appleJwks, { issuer: 'https://appleid.apple.com', audience: config.APPLE_CLIENT_ID });
  if (!payload.sub) throw new HttpError(401, 'Invalid Apple token');
  if (!claimMatchesNonce(payload.nonce, body.nonce) || !(await consumeNonce(body.nonce))) throw new HttpError(401, 'Sign-in expired, please try again');
  const email = typeof payload.email === 'string' ? payload.email : undefined;
  respond(res, await issue(await findOrCreateSocial('apple', payload.sub, email, body.name ?? 'Player'), req));
}));

authRouter.post('/logout', wrap(async (req, res) => {
  const cookie = res.app.locals.cookieAuth as CookieAuth | undefined;
  if (cookie) clearSessionCookie(res, cookie); // even if the session is already dead, the browser should forget it
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) throw new HttpError(401, 'Unauthorized');
  const p = verifyToken(token);
  await User.updateOne({ _id: p.sub }, { $pull: { sessions: p.sid, sessionMeta: { sid: p.sid } } });
  res.status(204).end();
}));

// ---------- Account security: sessions, password, two-factor ----------

const recoveryCodes = () => Array.from({ length: 8 }, () => { const h = randomBytes(5).toString('hex'); return `${h.slice(0, 5)}-${h.slice(5)}`; });

authRouter.get('/security', ...secure(async (req, res) => {
  const { user, sid } = req.session;
  const sessions = (user.sessionMeta ?? []).filter((m) => user.sessions.includes(m.sid as string))
    .map((m) => ({ id: m.sid, createdAt: m.createdAt, ip: m.ip, agent: m.agent, mfa: !!m.mfa, current: m.sid === sid }))
    .sort((a, b) => +new Date(b.createdAt as Date) - +new Date(a.createdAt as Date));
  const mail = req.app.locals.mail as MailContext;
  res.json({
    provider: user.provider, canUsePassword: user.provider === 'email', totpEnabled: !!user.totp?.enabled, sessions,
    email: user.provider === 'email' ? { address: user.email, verified: !!user.emailVerified, canSend: mail.mailer.enabled } : null,
  });
}));

authRouter.delete('/sessions/:sid', ...secure(async (req, res) => {
  const sid = z.string().uuid().parse(req.params.sid);
  const r = await User.updateOne({ _id: req.session.user._id, sessions: sid }, { $pull: { sessions: sid, sessionMeta: { sid } } });
  if (r.matchedCount === 0) throw new HttpError(404, 'Session not found');
  res.status(204).end();
}));

/** Signs out every other device and keeps the current one. */
authRouter.post('/logout-others', ...secure(async (req, res) => {
  const { user, sid } = req.session;
  await User.updateOne({ _id: user._id }, { $set: { sessions: [sid] }, $pull: { sessionMeta: { sid: { $ne: sid } } } });
  res.status(204).end();
}));

authRouter.post('/password', ...secure(async (req, res) => {
  const body = z.object({ currentPassword: z.string().min(1).max(100), newPassword: z.string().min(8).max(100) }).parse(req.body);
  const { user, sid } = req.session;
  if (user.provider !== 'email') throw new HttpError(400, 'This account signs in with Google, Apple or as a guest and has no password');
  const full = await User.findById(user._id).select('+passwordHash');
  if (!full?.passwordHash) throw new HttpError(400, 'This account has no password');
  if (isLocked(full)) throw new HttpError(429, `Too many failed attempts. Try again in ${minutesLeft(full)} minutes.`, 'ACCOUNT_LOCKED');
  if (!(await bcrypt.compare(body.currentPassword, full.passwordHash))) {
    await recordFailure(user._id);
    throw new HttpError(401, 'Current password is incorrect', 'INVALID_CREDENTIALS');
  }
  if (body.currentPassword === body.newPassword) throw new HttpError(400, 'Choose a different password');
  // Guarded on the old hash so two concurrent changes cannot both succeed. Every other device is signed out.
  const r = await User.updateOne(
    { _id: user._id, passwordHash: full.passwordHash },
    { $set: { passwordHash: await bcrypt.hash(body.newPassword, 12), sessions: [sid] }, $pull: { sessionMeta: { sid: { $ne: sid } } } },
  );
  if (r.modifiedCount === 0) throw new HttpError(409, 'Password changed elsewhere, try again');
  await clearFailures(user._id);
  res.status(204).end();
}));

authRouter.post('/2fa/setup', ...secure(async (req, res) => {
  const { user } = req.session;
  if (user.provider !== 'email') throw new HttpError(400, 'Two-factor sign-in is for accounts that use an email and password');
  if (user.totp?.enabled) throw new HttpError(409, 'Two-factor is already on; turn it off first to set it up again');
  const secret = generateSecret();
  await User.updateOne({ _id: user._id }, { $set: { 'totp.secret': sealSecret(secret, config.JWT_SECRET), 'totp.enabled': false, 'totp.lastStep': 0 } });
  res.json({ secret, otpauthUrl: otpauthUrl(secret, user.email ?? user.name) });
}));

authRouter.post('/2fa/enable', ...secure(async (req, res) => {
  const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(req.body);
  const u = await User.findById(req.session.user._id).select('+totp.secret');
  if (!u?.totp?.secret || u.totp.enabled) throw new HttpError(409, 'Start two-factor setup first');
  const step = verifyTotp(openSecret(u.totp.secret, config.JWT_SECRET), code);
  if (step === null) throw new HttpError(401, 'That code is not right. Check the time on your phone and try again.', 'INVALID_TOTP');
  const codes = recoveryCodes();
  const r = await User.updateOne({ _id: u._id, 'totp.enabled': false }, { $set: { 'totp.enabled': true, 'totp.lastStep': step, 'totp.recovery': codes.map((c) => sha(normalizeRecovery(c))) } });
  if (r.modifiedCount === 0) throw new HttpError(409, 'Two-factor is already on');
  // Shown once. Only hashes are stored.
  res.json({ recoveryCodes: codes });
}));

authRouter.post('/2fa/disable', ...secure(async (req, res) => {
  const body = z.object({ password: z.string().min(1).max(100), totp: z.string().regex(/^\d{6}$/).optional(), recoveryCode: z.string().min(8).max(40).optional() }).parse(req.body);
  const { user } = req.session;
  const full = await User.findById(user._id).select('+passwordHash');
  if (!full?.totp?.enabled) throw new HttpError(409, 'Two-factor is not on');
  if (isLocked(full)) throw new HttpError(429, `Too many failed attempts. Try again in ${minutesLeft(full)} minutes.`, 'ACCOUNT_LOCKED');
  if (!full.passwordHash || !(await bcrypt.compare(body.password, full.passwordHash))) {
    await recordFailure(user._id);
    throw new HttpError(401, 'Password is incorrect', 'INVALID_CREDENTIALS');
  }
  if (!(await checkSecondFactor(user._id, body.totp, body.recoveryCode))) {
    await recordFailure(user._id);
    throw new HttpError(401, 'Invalid or already used code', 'INVALID_TOTP');
  }
  await User.updateOne({ _id: user._id }, { $set: { 'totp.enabled': false, 'totp.recovery': [] }, $unset: { 'totp.secret': 1 } });
  res.status(204).end();
}));
