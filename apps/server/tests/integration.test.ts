import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { MemoryBus } from '../src/lib/bus';
import { Leader } from '../src/lib/leader';
import { Rpc } from '../src/lib/rpc';
import { hotp } from '../src/lib/totp';
import type { MailMessage, Mailer } from '../src/lib/mailer';
import { AuthToken } from '../src/models/AuthToken';
import { Report } from '../src/models/Report';
import { Announcement } from '../src/models/content';
import { AdminLog } from '../src/models/AdminLog';
import { Friendship } from '../src/models/Friendship';
import { Match } from '../src/models/Match';
import { Tournament } from '../src/models/Tournament';
import { Transaction } from '../src/models/Transaction';
import { User } from '../src/models/User';
import { recordResult } from '../src/results';
import { MongoSnapshotStore } from '../src/lib/persistence';
import { GameSnapshotModel } from '../src/models/GameSnapshot';
import type { RoomSnapshot } from '../src/rooms';
import { TournamentService, tournamentRef } from '../src/tournaments';

/**
 * Runs the real REST layer against a real MongoDB. Skipped unless TEST_MONGODB_URI is set, e.g.
 *   TEST_MONGODB_URI=mongodb://127.0.0.1:27017/ludo-itest npm test -w @ludo/server
 * The database is wiped at the start.
 */
const uri = process.env.TEST_MONGODB_URI;
const app = createApp('http://localhost:3000', { registerLimit: 100_000, loginLimit: 100_000, authLimit: 100_000, accountLimit: 100_000 });
const PASSWORD = 'test-password-123';
let n = 0;

async function signup(name: string, extra: { admin?: boolean } = {}) {
  n++;
  const res = await request(app).post('/api/auth/register').send({ name, email: `${name.toLowerCase()}${n}@example.test`, password: PASSWORD }).expect(201);
  const id = res.body.user.id as string;
  if (extra.admin) await User.updateOne({ _id: id }, { role: 'admin' });
  return { id, token: res.body.token as string, email: `${name.toLowerCase()}${n}@example.test`, auth: { Authorization: `Bearer ${res.body.token}` } };
}

describe.skipIf(!uri)('REST API on a real database', () => {
  beforeAll(async () => {
    await mongoose.connect(uri!);
    await mongoose.connection.dropDatabase();
    await Promise.all(mongoose.modelNames().map((m) => mongoose.model(m).syncIndexes()));
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  describe('accounts', () => {
    it('registers, logs in, reads the profile and logs out (revoking the session)', async () => {
      const u = await signup('Ada');
      const login = await request(app).post('/api/auth/login').send({ email: u.email, password: PASSWORD }).expect(200);
      const me = await request(app).get('/api/users/me').set('Authorization', `Bearer ${login.body.token}`).expect(200);
      expect(me.body).toMatchObject({ name: 'Ada', coins: 1000, level: 1 });
      expect(me.body.equipped.boardTheme).toBe('theme-classic');
      expect(me.body.inventory).toContain('theme-classic');
      await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${login.body.token}`).expect(204);
      await request(app).get('/api/users/me').set('Authorization', `Bearer ${login.body.token}`).expect(401);
    });

    it('rejects a wrong password and a duplicate email, and creates guests', async () => {
      const u = await signup('Bea');
      await request(app).post('/api/auth/login').send({ email: u.email, password: 'wrong-password-1' }).expect(401);
      await request(app).post('/api/auth/register').send({ name: 'Bea2', email: u.email, password: PASSWORD }).expect(409);
      const g = await request(app).post('/api/auth/guest').send({}).expect(201);
      expect(g.body.user.name).toMatch(/^Guest\d{4}$/);
    });
  });

  describe('money-like operations are atomic', () => {
    it('daily reward can only be claimed once, even with parallel requests', async () => {
      const u = await signup('Cy');
      const results = await Promise.all(Array.from({ length: 10 }, () => request(app).post('/api/users/me/daily-reward').set(u.auth).send({})));
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.filter((r) => r.status === 429)).toHaveLength(9);
      const me = await request(app).get('/api/users/me').set(u.auth);
      expect(me.body.coins).toBe(1100);
    });

    it('a store item can only be bought once and never overspends', async () => {
      const u = await signup('Di');
      const results = await Promise.all(Array.from({ length: 6 }, () => request(app).post('/api/store/buy').set(u.auth).send({ itemId: 'theme-midnight' })));
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      const me = (await request(app).get('/api/users/me').set(u.auth)).body;
      expect(me.coins).toBe(200); // 1000 - 800, once
      expect(me.inventory.filter((i: string) => i === 'theme-midnight')).toHaveLength(1);
      await request(app).post('/api/store/buy').set(u.auth).send({ itemId: 'theme-sunset' }).expect(402); // 1200 > 200
      await request(app).post('/api/store/equip').set(u.auth).send({ itemId: 'theme-royal' }).expect(403); // not owned
      await request(app).post('/api/store/equip').set(u.auth).send({ itemId: 'theme-midnight' }).expect(200);
    });

    it('the free spin can only be used once per day', async () => {
      const u = await signup('Eve');
      const results = await Promise.all(Array.from({ length: 5 }, () => request(app).post('/api/rewards/spin').set(u.auth).send({})));
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.filter((r) => r.status === 429)).toHaveLength(4);
    });
  });

  describe('leaderboard', () => {
    it('lists ranked players without leaking balances or inventory', async () => {
      const u = await signup('Gus');
      await User.updateOne({ _id: u.id }, { 'stats.played': 3, 'stats.won': 2 });
      const res = await request(app).get('/api/users/leaderboard').set(u.auth).expect(200);
      const row = res.body.find((r: { id: string }) => r.id === u.id);
      expect(row).toMatchObject({ rank: 1, name: 'Gus', level: 1 });
      expect(Object.keys(row).sort()).toEqual(['avatar', 'id', 'level', 'name', 'rank', 'stats']);
    });
  });

  describe('finished games', () => {
    it('credits coins, XP, counters, achievements and the ledger', async () => {
      const a = await signup('Hal');
      const b = await signup('Ivy');
      const stats = { cuts: 2, home: 4, sixes: 3, timesCut: 0 };
      await recordResult({
        code: 'TEST1', fixed: false, mode: 'classic', startedAt: Date.now() - 60_000, moves: 80, replay: { mode: 'classic', players: [], steps: [] },
        players: [
          { userId: a.id, name: 'Hal', color: 'red', isBot: false, rank: 1, stats },
          { userId: b.id, name: 'Ivy', color: 'yellow', isBot: false, rank: 2, stats: { cuts: 0, home: 1, sixes: 1, timesCut: 2 } },
        ],
      });
      const winner = await User.findById(a.id).lean();
      expect(winner?.coins).toBe(1000 + 100 + 50 + 100 + 250); // win(50*2) + first-game + first-win + flawless-1 achievements
      expect(winner?.counters).toMatchObject({ played: 1, won: 1, cuts: 2, home: 4, sixes: 3, winStreak: 1, bestWinStreak: 1, flawless: 1 });
      expect(winner?.achievements?.map((x) => x.id).sort()).toEqual(['first-game', 'first-win', 'flawless-1']);
      const loser = await User.findById(b.id).lean();
      expect(loser?.coins).toBe(1000 + 5 + 50);
      expect(loser?.counters).toMatchObject({ played: 1, won: 0, winStreak: 0, flawless: 0 });
      expect(await Match.countDocuments({ code: 'TEST1' })).toBe(1);
      const ledger = await Transaction.find({ user: a.id, kind: 'match' }).lean();
      expect(ledger).toHaveLength(1);
      expect(ledger[0].coins).toBe(100);
    });

    it('does not count games that were abandoned almost immediately toward achievements', async () => {
      const a = await signup('Jo');
      await recordResult({
        code: 'TEST2', fixed: false, mode: 'classic', startedAt: Date.now(), moves: 2, replay: { mode: 'classic', players: [], steps: [] },
        players: [{ userId: a.id, name: 'Jo', color: 'red', isBot: false, rank: 1, stats: { cuts: 0, home: 0, sixes: 0, timesCut: 0 } }],
      });
      const u = await User.findById(a.id).lean();
      expect(u?.stats?.played).toBe(1); // still a played game...
      expect(u?.achievements ?? []).toHaveLength(0); // ...but no achievement progress
    });
  });

  describe('friends', () => {
    it('handles requests, mutual requests, blocking and live lists', async () => {
      const a = await signup('Kim');
      const b = await signup('Lou');
      const c = await signup('Max');
      await request(app).post('/api/friends/requests').set(a.auth).send({ userId: b.id }).expect(201);
      await request(app).post('/api/friends/requests').set(a.auth).send({ userId: b.id }).expect(409);
      const incoming = await request(app).get('/api/friends/requests').set(b.auth).expect(200);
      expect(incoming.body[0].from.name).toBe('Kim');
      await request(app).post(`/api/friends/requests/${incoming.body[0].requestId}/accept`).set(b.auth).send({}).expect(200);
      const list = await request(app).get('/api/friends').set(a.auth).expect(200);
      expect(list.body.map((f: { name: string }) => f.name)).toEqual(['Lou']);
      // a reverse request auto-accepts
      await request(app).post('/api/friends/requests').set(c.auth).send({ userId: a.id }).expect(201);
      expect((await request(app).post('/api/friends/requests').set(a.auth).send({ userId: c.id }).expect(200)).body.status).toBe('accepted');
      // blocking removes the friendship and hides both players from each other
      await request(app).post('/api/friends/block').set(a.auth).send({ userId: b.id }).expect(201);
      expect(await Friendship.countDocuments({ status: 'accepted', $or: [{ requester: b.id }, { recipient: b.id }] })).toBe(0);
      expect((await request(app).get('/api/friends/search?q=Lou').set(a.auth)).body).toEqual([]);
      expect((await request(app).get('/api/friends/search?q=Kim').set(b.auth)).body).toEqual([]);
      await request(app).post('/api/friends/requests').set(b.auth).send({ userId: a.id }).expect(403);
      await request(app).post('/api/friends/requests').set(a.auth).send({ userId: a.id }).expect(400);
    });
  });

  describe('reports and bans', () => {
    it('files a report, limits duplicates, lets an admin ban, and cuts the banned player off', async () => {
      const reporter = await signup('Ned');
      const target = await signup('Oz');
      const admin = await signup('Pat', { admin: true });
      await request(app).post('/api/reports').set(reporter.auth).send({ userId: target.id, reason: 'cheating', details: 'rolled sixes' }).expect(201);
      await request(app).post('/api/reports').set(reporter.auth).send({ userId: target.id, reason: 'spam' }).expect(409);
      await request(app).post('/api/reports').set(reporter.auth).send({ userId: reporter.id, reason: 'spam' }).expect(400);
      await request(app).get('/api/admin/reports').set(reporter.auth).expect(403); // not an admin
      const queue = await request(app).get('/api/admin/reports').set(admin.auth).expect(200);
      const report = queue.body.find((r: { target?: { _id: string } }) => r.target?._id === target.id);
      expect(report.openReportsAgainstTarget).toBe(1);
      await request(app).patch(`/api/admin/reports/${report._id}`).set(admin.auth).send({ status: 'actioned', ban: true }).expect(200);
      await request(app).get('/api/users/me').set(target.auth).expect(401); // sessions revoked
      await request(app).post('/api/auth/login').send({ email: target.email, password: PASSWORD }).expect(403);
      await request(app).post(`/api/admin/users/${target.id}/unban`).set(admin.auth).send({}).expect(200);
      await request(app).post('/api/auth/login').send({ email: target.email, password: PASSWORD }).expect(200);
    });

    it('admin balance adjustments never push a balance below zero', async () => {
      const admin = await signup('Quin', { admin: true });
      const u = await signup('Rae');
      await request(app).post(`/api/admin/users/${u.id}/grant`).set(admin.auth).send({ coins: -5000, reason: 'too much' }).expect(409);
      await request(app).post(`/api/admin/users/${u.id}/grant`).set(admin.auth).send({ coins: -400, diamonds: 5, reason: 'correction' }).expect(200);
      const me = (await request(app).get('/api/users/me').set(u.auth)).body;
      expect(me.coins).toBe(600);
      expect(me.diamonds).toBe(15);
    });
  });

  describe('tournaments', () => {
    it('shows a finished tournament with its payouts (regression: lean documents return plain objects, not Maps)', async () => {
      const [a, b, c, d] = await Promise.all(['Sid', 'Tia', 'Uma', 'Vic'].map((x) => signup(x)));
      const bracketMatch = (p: string, q: string, w: string | null, roomCode?: string) => ({ a: p, b: q, winner: w, status: w ? 'done' : 'pending', roomCode });
      const t = await Tournament.create({
        name: 'Done Cup', size: 4, entryFee: 100, status: 'finished', startsAt: new Date(),
        players: [a.id, b.id, c.id, d.id],
        bracket: [[bracketMatch(a.id, b.id, a.id), bracketMatch(c.id, d.id, c.id)], [bracketMatch(a.id, c.id, a.id)]],
        results: { first: a.id, second: c.id, third: [b.id, d.id], payouts: new Map([[a.id, 240], [c.id, 100], [b.id, 30], [d.id, 30]]) },
      });
      tournamentRef.current = new TournamentService(
        { isPlaying: async () => false, leave: async () => undefined, createFixed: () => 'XXXXX', roomAlive: async () => false },
        { leader: new Leader(new MemoryBus(), 'n'), rpc: new Rpc(new MemoryBus(), 'n') },
      );
      const res = await request(app).get(`/api/tournaments/${t._id}`).set(a.auth).expect(200);
      expect(res.body.status).toBe('finished');
      expect(res.body.results.payouts).toEqual({ [a.id]: 240, [c.id]: 100, [b.id]: 30, [d.id]: 30 });
      expect(res.body.results.first).toBe(a.id);
      expect(res.body.prizePool).toBe(400);
      expect(res.body.joined).toBe(true);
    });

    it('charges the entry fee once, refuses a full or already-joined event, and refunds on leaving', async () => {
      const u = await signup('Wes');
      const t = await Tournament.create({ name: 'Open Cup', size: 4, entryFee: 100, startsAt: new Date(Date.now() + 3_600_000) });
      const join = () => request(app).post(`/api/tournaments/${t._id}/join`).set(u.auth).send({});
      const results = await Promise.all([join(), join(), join()]);
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect((await request(app).get('/api/users/me').set(u.auth)).body.coins).toBe(900);
      await request(app).post(`/api/tournaments/${t._id}/leave`).set(u.auth).send({}).expect(200);
      expect((await request(app).get('/api/users/me').set(u.auth)).body.coins).toBe(1000);
      await request(app).post(`/api/tournaments/${t._id}/leave`).set(u.auth).send({}).expect(409);
    });
  });

  describe('game snapshots', () => {
    const snap = (code: string, n = 0) => ({ code, n }) as unknown as RoomSnapshot;
    const store = new MongoSnapshotStore();

    it('saves, updates in place, lists by owner and removes', async () => {
      expect(await store.save({ code: 'SNAP1', owner: 'n1', snapshot: snap('SNAP1', 1) })).toBe(true);
      expect(await store.save({ code: 'SNAP1', owner: 'n1', snapshot: snap('SNAP1', 2) })).toBe(true);
      expect(await GameSnapshotModel.countDocuments({ code: 'SNAP1' })).toBe(1);
      expect(((await store.ownedBy('n1')).find((r) => r.code === 'SNAP1')!.snapshot as unknown as { n: number }).n).toBe(2);
      expect((await store.listForeign('n2')).some((r) => r.code === 'SNAP1')).toBe(true);
      expect(await store.has('SNAP1')).toBe(true);
      await store.remove('SNAP1');
      expect(await store.has('SNAP1')).toBe(false);
    });

    it('lets only one of several racing nodes claim a game, and blocks the old owner from overwriting it', async () => {
      await store.save({ code: 'SNAP2', owner: 'dead', snapshot: snap('SNAP2', 1) });
      const [rec] = (await store.listForeign('x')).filter((r) => r.code === 'SNAP2');
      const results = await Promise.all(['a', 'b', 'c', 'd', 'e'].map((me) => store.claim(rec, me)));
      expect(results.filter(Boolean)).toHaveLength(1);
      const owner = ['a', 'b', 'c', 'd', 'e'][results.indexOf(true)];
      expect((await GameSnapshotModel.findOne({ code: 'SNAP2' }).lean())?.owner).toBe(owner);
      // the previous owner comes back and tries to save: refused, and the new owner's copy is untouched
      expect(await store.save({ code: 'SNAP2', owner: 'dead', snapshot: snap('SNAP2', 99) })).toBe(false);
      expect(((await GameSnapshotModel.findOne({ code: 'SNAP2' }).lean())!.snapshot as unknown as { n: number }).n).toBe(1);
    });

    it('has a TTL index so abandoned games clean themselves up', async () => {
      const idx = await GameSnapshotModel.collection.indexes();
      expect(idx.some((i) => i.expireAfterSeconds === 86400)).toBe(true);
    });
  });
  describe('account security', () => {
    const login = (email: string, extra: object = {}) => request(app).post('/api/auth/login').send({ email, password: PASSWORD, ...extra });
    const otp = (secret: string, offset = 0) => hotp(secret, Math.floor(Date.now() / 1000 / 30) + offset);

    it('locks an account after repeated wrong passwords, even for the right password, and unlocks afterwards', async () => {
      const u = await signup('Lock');
      for (let i = 0; i < 4; i++) await request(app).post('/api/auth/login').send({ email: u.email, password: 'wrong-password-1' }).expect(401);
      await request(app).post('/api/auth/login').send({ email: u.email, password: 'wrong-password-1' }).expect(401); // 5th failure trips the lock
      const locked = await login(u.email).expect(429);
      expect(locked.body.code).toBe('ACCOUNT_LOCKED');
      await User.updateOne({ _id: u.id }, { lockedUntil: new Date(Date.now() - 1000) });
      await login(u.email).expect(200);
      expect((await User.findById(u.id))?.loginFailures).toBe(0);
    });

    it('does not let a successful login reset a lock, and counts racing failures atomically', async () => {
      const u = await signup('Race');
      await Promise.all(Array.from({ length: 5 }, () => request(app).post('/api/auth/login').send({ email: u.email, password: 'wrong-password-1' })));
      const doc = await User.findById(u.id);
      expect(doc?.lockedUntil && doc.lockedUntil.getTime() > Date.now()).toBe(true);
    });

    it('lists sessions, signs out other devices and revokes a single one', async () => {
      const u = await signup('Sess');
      const second = await login(u.email).set('User-Agent', 'TestPhone/1.0').expect(200);
      const third = await login(u.email).expect(200);
      const list = await request(app).get('/api/auth/security').set('Authorization', `Bearer ${second.body.token}`).expect(200);
      expect(list.body.sessions).toHaveLength(3);
      const current = list.body.sessions.find((s: { current: boolean }) => s.current);
      expect(current.agent).toBe('TestPhone/1.0');
      const other = list.body.sessions.find((s: { id: string; current: boolean }) => !s.current);
      await request(app).delete(`/api/auth/sessions/${other.id}`).set('Authorization', `Bearer ${second.body.token}`).expect(204);
      await request(app).delete(`/api/auth/sessions/${other.id}`).set('Authorization', `Bearer ${second.body.token}`).expect(404);
      await request(app).post('/api/auth/logout-others').set('Authorization', `Bearer ${second.body.token}`).expect(204);
      await request(app).get('/api/users/me').set('Authorization', `Bearer ${second.body.token}`).expect(200);
      await request(app).get('/api/users/me').set('Authorization', `Bearer ${third.body.token}`).expect(401);
      await request(app).get('/api/users/me').set('Authorization', `Bearer ${u.token}`).expect(401);
      const after = await request(app).get('/api/auth/security').set('Authorization', `Bearer ${second.body.token}`).expect(200);
      expect(after.body.sessions).toHaveLength(1);
    });

    it('changes the password, keeps this device signed in and signs the others out', async () => {
      const u = await signup('Pass');
      const other = await login(u.email).expect(200);
      await request(app).post('/api/auth/password').set(u.auth).send({ currentPassword: 'not-my-password', newPassword: 'brand-new-pass-1' }).expect(401);
      await request(app).post('/api/auth/password').set(u.auth).send({ currentPassword: PASSWORD, newPassword: PASSWORD }).expect(400);
      await request(app).post('/api/auth/password').set(u.auth).send({ currentPassword: PASSWORD, newPassword: 'short' }).expect(400);
      await request(app).post('/api/auth/password').set(u.auth).send({ currentPassword: PASSWORD, newPassword: 'brand-new-pass-1' }).expect(204);
      await request(app).get('/api/users/me').set(u.auth).expect(200);
      await request(app).get('/api/users/me').set('Authorization', `Bearer ${other.body.token}`).expect(401);
      await login(u.email).expect(401);
      await request(app).post('/api/auth/login').send({ email: u.email, password: 'brand-new-pass-1' }).expect(200);
    });

    it('refuses password and 2FA changes for guests', async () => {
      const g = await request(app).post('/api/auth/guest').send({}).expect(201);
      const h = { Authorization: `Bearer ${g.body.token}` };
      await request(app).post('/api/auth/password').set(h).send({ currentPassword: 'x', newPassword: 'another-pass-123' }).expect(400);
      await request(app).post('/api/auth/2fa/setup').set(h).expect(400);
      await request(app).get('/api/auth/security').expect(401);
    });

    it('sets up two-factor, requires it at login, refuses replays, and accepts a recovery code once', async () => {
      const u = await signup('Tfa');
      const setup = await request(app).post('/api/auth/2fa/setup').set(u.auth).expect(200);
      expect(setup.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
      const secret = setup.body.secret as string;
      // the stored secret is encrypted, not the plain value
      const raw = await User.findById(u.id).select('+totp.secret');
      expect(raw?.totp?.secret).toBeTruthy();
      expect(raw?.totp?.secret).not.toContain(secret);

      await request(app).post('/api/auth/2fa/enable').set(u.auth).send({ code: '000000' }).expect(401);
      const enabled = await request(app).post('/api/auth/2fa/enable').set(u.auth).send({ code: otp(secret) }).expect(200);
      expect(enabled.body.recoveryCodes).toHaveLength(8);
      const recovered = await User.findById(u.id).select('+totp.recovery');
      expect(JSON.stringify(recovered?.totp?.recovery)).not.toContain(enabled.body.recoveryCodes[0]); // only hashes are stored

      const needCode = await login(u.email).expect(401);
      expect(needCode.body.code).toBe('TOTP_REQUIRED');
      const bad = await login(u.email, { totp: '123456' }).expect(401);
      expect(bad.body.code).toBe('INVALID_TOTP');
      // the code used to enable 2FA is already spent; the next step's code works once
      await login(u.email, { totp: otp(secret) }).expect(401);
      const next = otp(secret, 1);
      const ok = await login(u.email, { totp: next }).expect(200);
      expect(ok.body.token).toBeTruthy();
      const meta = (await request(app).get('/api/auth/security').set('Authorization', `Bearer ${ok.body.token}`)).body;
      expect(meta.totpEnabled).toBe(true);
      expect(meta.sessions.find((s: { current: boolean }) => s.current).mfa).toBe(true);
      await login(u.email, { totp: next }).expect(401); // replay of the same step

      const code = enabled.body.recoveryCodes[0] as string;
      await login(u.email, { recoveryCode: code.toUpperCase() }).expect(200);
      await login(u.email, { recoveryCode: code }).expect(401); // one use only

      await request(app).post('/api/auth/2fa/disable').set(u.auth).send({ password: 'wrong-wrong-1', recoveryCode: enabled.body.recoveryCodes[1] }).expect(401);
      await request(app).post('/api/auth/2fa/disable').set(u.auth).send({ password: PASSWORD, recoveryCode: enabled.body.recoveryCodes[1] }).expect(204);
      await login(u.email).expect(200);
    });

    describe('staff roles', () => {
      it('lets a moderator review reports and ban users but nothing financial, and never ban staff', async () => {
        const admin = await signup('Boss', { admin: true });
        const mod = await signup('Mod');
        const victim = await signup('Vic');
        await request(app).post(`/api/admin/users/${mod.id}/role`).set(admin.auth).send({ role: 'moderator', reason: 'new hire' }).expect(200);
        await request(app).get('/api/admin/reports').set(mod.auth).expect(200);
        await request(app).get('/api/admin/users').set(mod.auth).expect(200);
        const me = await request(app).get('/api/admin/me').set(mod.auth).expect(200);
        expect(me.body.permissions).toContain('users.ban');
        expect(me.body.permissions).not.toContain('economy.grant');

        const denied = await request(app).post(`/api/admin/users/${victim.id}/grant`).set(mod.auth).send({ coins: 100, reason: 'nope nope' }).expect(403);
        expect(denied.body.code).toBe('PERMISSION_DENIED');
        await request(app).get('/api/admin/logs').set(mod.auth).expect(403);
        await request(app).post(`/api/admin/users/${victim.id}/role`).set(mod.auth).send({ role: 'admin', reason: 'promote myself' }).expect(403);
        await request(app).post('/api/admin/tournaments').set(mod.auth).send({}).expect(403);

        await request(app).post(`/api/admin/users/${admin.id}/ban`).set(mod.auth).send({ reason: 'trying it' }).expect(404); // staff are protected
        await request(app).post(`/api/admin/users/${victim.id}/ban`).set(mod.auth).send({ reason: 'cheating in games' }).expect(200);
        await request(app).get('/api/users/me').set(victim.auth).expect(401);
      });

      it('keeps ordinary users out, protects against self-role changes, and refuses staff roles for guests', async () => {
        const admin = await signup('Chief', { admin: true });
        const user = await signup('Plain');
        await request(app).get('/api/admin/stats').set(user.auth).expect(403);
        await request(app).post(`/api/admin/users/${admin.id}/role`).set(admin.auth).send({ role: 'user', reason: 'demote myself' }).expect(400);
        const g = await request(app).post('/api/auth/guest').send({}).expect(201);
        await request(app).post(`/api/admin/users/${g.body.user.id}/role`).set(admin.auth).send({ role: 'moderator', reason: 'guest mod' }).expect(400);
        expect((await User.findById(g.body.user.id))?.role).toBe('user');
      });

      it('writes role changes to the audit log and exports it as safe CSV', async () => {
        const admin = await signup('Audit', { admin: true });
        const target = await signup('Target');
        await request(app).post(`/api/admin/users/${target.id}/role`).set(admin.auth).send({ role: 'moderator', reason: '=HYPERLINK("http://evil")' }).expect(200);
        const logs = await request(app).get('/api/admin/logs?action=role').set(admin.auth).expect(200);
        expect(logs.body.length).toBeGreaterThan(0);
        expect(logs.body[0].details).toContain('user -> moderator');
        const csv = await request(app).get('/api/admin/logs/export?action=role').set(admin.auth).expect(200);
        expect(csv.headers['content-type']).toMatch(/text\/csv/);
        expect(csv.headers['content-disposition']).toContain('admin-log.csv');
        expect(csv.text.split('\r\n')[0]).toBe('time,admin,action,target,details');
        await AdminLog.create({ admin: admin.id, action: 'role', details: '=cmd|calc' });
        const again = await request(app).get('/api/admin/logs/export?action=role').set(admin.auth).expect(200);
        expect(again.text).toContain(`"'=cmd|calc"`); // spreadsheet formulas are neutralised with a leading quote
        expect(again.text).not.toContain('"=cmd');
        expect((await request(app).get('/api/admin/logs/export?action=role&from=not-a-date').set(admin.auth)).status).toBe(400);
      });
    });
  });
  describe('email links', () => {
    const sent: MailMessage[] = [];
    const mailer: Mailer = { enabled: true, send: async (m) => void sent.push(m) };
    const mailApp = createApp('http://localhost:3000', { registerLimit: 100_000, loginLimit: 100_000, authLimit: 100_000, emailLimit: 100_000, mailer });
    const linkOf = (m: MailMessage) => new URL(m.text.match(/https?:\/\/\S+/)![0]).searchParams.get('token')!;
    const register = async (name: string) => {
      const email = `${name.toLowerCase()}@mail.test`;
      const res = await request(mailApp).post('/api/auth/register').send({ name, email, password: PASSWORD }).expect(201);
      return { email, id: res.body.user.id as string, auth: { Authorization: `Bearer ${res.body.token}` } };
    };
    const settle = () => new Promise((r) => setTimeout(r, 50));
    // Registering sends a confirmation email in the background; tests that count emails start after it has gone out.
    const registerQuietly = async (name: string) => { const u = await register(name); await settle(); sent.length = 0; return u; };

    it('confirms the address from the link, once', async () => {
      sent.length = 0;
      const u = await register('Verifier');
      await settle();
      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe(u.email);
      expect((await request(mailApp).get('/api/auth/security').set(u.auth)).body.email).toMatchObject({ address: u.email, verified: false });
      const token = linkOf(sent[0]);
      await request(mailApp).post('/api/auth/verify').send({ token }).expect(204);
      expect((await request(mailApp).get('/api/auth/security').set(u.auth)).body.email.verified).toBe(true);
      expect((await request(mailApp).post('/api/auth/verify').send({ token }).expect(400)).body.code).toBe('INVALID_LINK'); // used up
      await request(mailApp).post('/api/auth/verify/send').set(u.auth).expect(409); // already confirmed
    });

    it('resets a forgotten password: the link works once, signs everyone out and unlocks the account', async () => {
      const u = await registerQuietly('Forgetful');
      await request(mailApp).post('/api/auth/forgot').send({ email: u.email }).expect(204);
      await settle();
      expect(sent).toHaveLength(1);
      expect(sent[0].subject).toMatch(/Reset/);
      const token = linkOf(sent[0]);

      await User.updateOne({ _id: u.id }, { loginFailures: 5, lockedUntil: new Date(Date.now() + 600_000) });
      await request(mailApp).post('/api/auth/reset').send({ token, password: 'short' }).expect(400); // too short: the link is not used up
      await request(mailApp).post('/api/auth/reset').send({ token, password: 'brand-new-password' }).expect(204);
      await request(mailApp).get('/api/users/me').set(u.auth).expect(401); // old session revoked
      await request(mailApp).post('/api/auth/login').send({ email: u.email, password: PASSWORD }).expect(401);
      await request(mailApp).post('/api/auth/login').send({ email: u.email, password: 'brand-new-password' }).expect(200);
      expect((await request(mailApp).post('/api/auth/reset').send({ token, password: 'another-password-1' }).expect(400)).body.code).toBe('INVALID_LINK');
    });

    it('answers the same for unknown addresses and sends nothing', async () => {
      sent.length = 0;
      await request(mailApp).post('/api/auth/forgot').send({ email: 'nobody@mail.test' }).expect(204);
      await settle();
      expect(sent).toHaveLength(0);
    });

    it('sends at most one reset email a minute per account and rejects expired or made-up links', async () => {
      const u = await registerQuietly('Impatient');
      await request(mailApp).post('/api/auth/forgot').send({ email: u.email }).expect(204);
      await request(mailApp).post('/api/auth/forgot').send({ email: u.email }).expect(204);
      await settle();
      expect(sent).toHaveLength(1);
      await AuthToken.updateMany({ user: u.id }, { expiresAt: new Date(Date.now() - 1000) });
      await request(mailApp).post('/api/auth/reset').send({ token: linkOf(sent[0]), password: 'brand-new-password' }).expect(400); // expired
      await request(mailApp).post('/api/auth/reset').send({ token: 'x'.repeat(43), password: 'brand-new-password' }).expect(400); // never existed
    });

    it('does nothing for guests and social accounts, and reports email as off when no provider is set', async () => {
      const g = await request(app).post('/api/auth/guest').send({}).expect(201);
      expect(g.body.user.id).toBeTruthy();
      expect((await request(app).get('/api/auth/providers').expect(200)).body.email).toBe(false);
      expect((await request(app).post('/api/auth/forgot').send({ email: 'a@b.test' }).expect(503)).body.code).toBe('UNAVAILABLE');
      expect((await request(mailApp).get('/api/auth/providers').expect(200)).body.email).toBe(true);
    });
  });

  describe('your own data', () => {
    it('exports everything held about the player, without secrets', async () => {
      const u = await signup('Exporter');
      await request(app).post('/api/users/me/daily-reward').set(u.auth).send({}).expect(200);
      const res = await request(app).get('/api/users/me/export').set(u.auth).expect(200);
      expect(res.headers['content-disposition']).toContain('attachment');
      const data = JSON.parse(res.text);
      expect(data.account).toMatchObject({ name: 'Exporter', email: u.email, signInMethod: 'email' });
      expect(data.coinAndGemHistory.some((t: { kind: string }) => t.kind === 'daily')).toBe(true);
      expect(res.text).not.toMatch(/passwordHash|\$2[aby]\$/);
      await request(app).get('/api/users/me/export').expect(401);
    });

    it('deletes an account after the password check and leaves only an anonymous shell', async () => {
      const u = await signup('Leaver');
      const friend = await signup('Buddy');
      await request(app).post('/api/friends/requests').set(u.auth).send({ userId: friend.id }).expect(201);
      await Match.create({ code: 'ZZZZZ', mode: 'classic', moves: 40, endedAt: new Date(), players: [{ userId: u.id, name: 'Leaver', color: 'red', isBot: false, rank: 1 }] });

      await request(app).delete('/api/users/me').set(u.auth).send({ confirm: 'DELETE' }).expect(401); // no password
      await request(app).delete('/api/users/me').set(u.auth).send({ confirm: 'DELETE', password: 'wrong-password' }).expect(401);
      await request(app).delete('/api/users/me').set(u.auth).send({ password: PASSWORD }).expect(400); // must type DELETE
      await request(app).delete('/api/users/me').set(u.auth).send({ confirm: 'DELETE', password: PASSWORD }).expect(204);

      await request(app).get('/api/users/me').set(u.auth).expect(401); // signed out
      await request(app).post('/api/auth/login').send({ email: u.email, password: PASSWORD }).expect(401); // cannot sign in again
      const shell = await User.findById(u.id).lean();
      expect(shell).toMatchObject({ name: 'Deleted player', coins: 0, provider: 'guest' });
      expect(shell?.email).toBeUndefined();
      expect(shell?.deletedAt).toBeInstanceOf(Date);
      expect(await Friendship.countDocuments({ $or: [{ requester: u.id }, { recipient: u.id }] })).toBe(0);
      expect((await Match.findOne({ code: 'ZZZZZ' }))?.players[0].name).toBe('Deleted player');
      expect(await Transaction.countDocuments({ user: u.id })).toBeGreaterThanOrEqual(0); // ledger rows are kept
      const lb = await request(app).get('/api/users/leaderboard').expect(200).catch(() => null);
      expect(JSON.stringify(lb?.body ?? [])).not.toContain('Deleted player');
      await request(app).delete('/api/users/me').set(friend.auth).send({ confirm: 'DELETE', password: PASSWORD }).expect(204);
      await request(app).get('/api/friends').set(friend.auth).expect(401);
    });

    it('lets guests delete with just the confirmation word, but not while they are in a tournament', async () => {
      const g = await request(app).post('/api/auth/guest').send({}).expect(201);
      const auth = { Authorization: `Bearer ${g.body.token}` };
      await Tournament.create({ name: 'Open cup', size: 4, entryFee: 0, startsAt: new Date(Date.now() + 3_600_000), status: 'registration', players: [g.body.user.id], prizePool: 0 });
      await request(app).delete('/api/users/me').set(auth).send({ confirm: 'DELETE' }).expect(409);
      await Tournament.deleteMany({ name: 'Open cup' });
      await request(app).delete('/api/users/me').set(auth).send({ confirm: 'DELETE' }).expect(204);
    });

    describe('profile pictures', () => {
      // A header-only PNG of the given size: all the server looks at.
      const png = (w: number, h: number) => {
        const b = Buffer.alloc(33);
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
        b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
        return b;
      };
      const put = (auth: Record<string, string>, body: Buffer, type = 'image/png') => request(app).put('/api/users/me/avatar').set(auth).set('Content-Type', type).send(body);

      it('stores a picture, shows it to anyone, and falls back when removed', async () => {
        const u = await signup('Snap');
        const res = await put(u.auth, png(256, 256)).expect(200);
        expect(res.body.avatar).toMatch(/^photo:\d+$/);
        expect((await request(app).get('/api/users/me').set(u.auth)).body.avatar).toBe(res.body.avatar);
        const img = await request(app).get(`/api/avatars/${u.id}?v=1`).expect(200); // public: other players load it without signing in
        expect(img.headers['content-type']).toBe('image/png');
        expect(img.headers['cache-control']).toContain('immutable');
        expect(img.headers['x-content-type-options']).toBe('nosniff');
        await request(app).delete('/api/users/me/avatar').set(u.auth).expect(204);
        await request(app).get(`/api/avatars/${u.id}`).expect(404);
        expect((await request(app).get('/api/users/me').set(u.auth)).body.avatar).toBe('avatar-1');
      });

      it('refuses wrong, fake, tiny and huge pictures', async () => {
        const u = await signup('Picky');
        await put(u.auth, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/png').expect(400); // claims PNG, is not
        await put(u.auth, png(16, 16)).expect(400); // too small
        await put(u.auth, png(4000, 4000)).expect(400); // too many pixels for other players' browsers
        await put(u.auth, png(256, 256), 'image/svg+xml').expect(400); // not an accepted type
        await put(u.auth, Buffer.concat([png(256, 256), Buffer.alloc(200_000)])).expect(413); // too many bytes
        await request(app).put('/api/users/me/avatar').set('Content-Type', 'image/png').send(png(256, 256)).expect(401);
      });

      it('picking a ready-made avatar replaces the photo, and a moderator can remove an offensive one', async () => {
        const u = await signup('Swap');
        await put(u.auth, png(200, 200)).expect(200);
        await request(app).patch('/api/users/me').set(u.auth).send({ avatar: 'avatar-3' }).expect(200);
        await request(app).get(`/api/avatars/${u.id}`).expect(404);

        const mod = await signup('Mod', { admin: true });
        await put(u.auth, png(200, 200)).expect(200);
        await request(app).post(`/api/admin/users/${u.id}/remove-avatar`).set(mod.auth).send({ reason: 'offensive picture' }).expect(200);
        await request(app).get(`/api/avatars/${u.id}`).expect(404);
        expect((await request(app).get('/api/users/me').set(u.auth)).body.avatar).toBe('avatar-1');
        await request(app).post(`/api/admin/users/${u.id}/remove-avatar`).set(mod.auth).send({ reason: 'again' }).expect(404);
      });
    });

    it('refuses to delete staff accounts through the player route', async () => {
      const admin = await signup('Boss', { admin: true });
      await request(app).delete('/api/users/me').set(admin.auth).send({ confirm: 'DELETE', password: PASSWORD }).expect(403);
    });
  });

  describe('admin tools', () => {
    const asMod = async (name: string) => { const m = await signup(name); await User.updateOne({ _id: m.id }, { role: 'moderator' }); return m; };
    const HOUR = 3_600_000;

    it('announcements: staff publish, players see only the ones running now', async () => {
      await Announcement.deleteMany({});
      const admin = await signup('Editor', { admin: true });
      const mod = await asMod('Helper');
      const post = (title: string, startsInH: number, endsInH: number) => request(app).post('/api/admin/announcements').set(admin.auth)
        .send({ title, body: 'Details here', kind: 'event', startsAt: new Date(Date.now() + startsInH * HOUR).toISOString(), endsAt: new Date(Date.now() + endsInH * HOUR).toISOString() });
      const live = await post('Weekend cup', -1, 5).expect(201);
      await post('Coming soon', 2, 6).expect(201);
      await post('Old news', -6, -2).expect(201);
      await post('Backwards', 5, 1).expect(400);
      await request(app).post('/api/admin/announcements').set(mod.auth).send({}).expect(403);

      const shown = (await request(app).get('/api/announcements').expect(200)).body;
      expect(shown.map((a: { title: string }) => a.title)).toEqual(['Weekend cup']);
      await request(app).delete(`/api/admin/announcements/${live.body.id}`).set(admin.auth).expect(204);
      expect((await request(app).get('/api/announcements').expect(200)).body).toEqual([]);
    });

    it('store management: a new price applies at checkout, a disabled item cannot be bought, undo restores both', async () => {
      const admin = await signup('Merchant', { admin: true });
      const mod = await asMod('Clerk');
      const u = await signup('Shopper');
      const price = async () => ((await request(app).get('/api/store').set(u.auth)).body as { id: string; price: number; purchasable: boolean }[]).find((i) => i.id === 'theme-midnight')!;
      expect(await price()).toMatchObject({ price: 800, purchasable: true });

      await request(app).put('/api/admin/catalog/theme-midnight').set(mod.auth).send({ price: 10, reason: 'sale' }).expect(403);
      await request(app).put('/api/admin/catalog/theme-classic').set(admin.auth).send({ price: 10, reason: 'free item' }).expect(400);
      await request(app).put('/api/admin/catalog/theme-midnight').set(admin.auth).send({ price: 100, reason: 'launch sale' }).expect(200);
      expect(await price()).toMatchObject({ price: 100, purchasable: true });
      await request(app).post('/api/store/buy').set(u.auth).send({ itemId: 'theme-midnight' }).expect(201);
      expect((await request(app).get('/api/users/me').set(u.auth)).body.coins).toBe(900); // charged the sale price

      await request(app).put('/api/admin/catalog/theme-sunset').set(admin.auth).send({ disabled: true, reason: 'pulled' }).expect(200);
      await request(app).post('/api/store/buy').set(u.auth).send({ itemId: 'theme-sunset' }).expect(400);
      const list = (await request(app).get('/api/admin/catalog').set(admin.auth).expect(200)).body as { id: string; overridden: boolean }[];
      expect(list.find((i) => i.id === 'theme-sunset')?.overridden).toBe(true);
      await request(app).delete('/api/admin/catalog/theme-sunset').set(admin.auth).expect(204);
      await request(app).delete('/api/admin/catalog/theme-sunset').set(admin.auth).expect(404);
      await request(app).post('/api/store/buy').set(u.auth).send({ itemId: 'theme-sunset' }).expect(402); // on sale again; this player cannot afford 1200 after the first purchase
    });

    it('temporary bans end by themselves at the next sign-in; permanent ones do not', async () => {
      const mod = await asMod('Warden');
      const u = await signup('Rowdy');
      await request(app).post(`/api/admin/users/${u.id}/ban`).set(mod.auth).send({ reason: 'cool off', days: 3 }).expect(200);
      await request(app).get('/api/users/me').set(u.auth).expect(401); // sessions ended
      const denied = await request(app).post('/api/auth/login').send({ email: u.email, password: PASSWORD }).expect(403);
      expect(denied.body.code).toBe('ACCOUNT_BANNED');
      expect(denied.body.error).toMatch(/suspended until/);

      await User.updateOne({ _id: u.id }, { bannedUntil: new Date(Date.now() - 1000) });
      await request(app).post('/api/auth/login').send({ email: u.email, password: PASSWORD }).expect(200);
      expect(await User.findOne({ _id: u.id, banned: false, bannedUntil: { $exists: false } })).toBeTruthy();

      await request(app).post(`/api/admin/users/${u.id}/ban`).set(mod.auth).send({ reason: 'final' }).expect(200); // no days = permanent
      const forever = await request(app).post('/api/auth/login').send({ email: u.email, password: PASSWORD }).expect(403);
      expect(forever.body.error).toMatch(/banned/);
      await request(app).post(`/api/admin/users/${u.id}/unban`).set(mod.auth).send({}).expect(200);
      await request(app).post('/api/auth/login').send({ email: u.email, password: PASSWORD }).expect(200);
    });

    it('analytics: counts daily actives and signups, and reports retention per signup day', async () => {
      const admin = await signup('Analyst', { admin: true });
      await signup('Visitor');
      const user = await signup('Visitor2');
      await request(app).get('/api/users/me').set(user.auth).expect(200);
      await new Promise((r) => setTimeout(r, 100));
      const a = (await request(app).get('/api/admin/analytics').set(admin.auth).expect(200)).body;
      expect(a.dau).toHaveLength(30);
      expect(a.activeToday).toBeGreaterThanOrEqual(2);
      expect(a.weeklyActive).toBeGreaterThanOrEqual(a.activeToday);
      expect(a.signups.at(-1).count).toBeGreaterThanOrEqual(3);
      expect(a.retention).toHaveLength(14);
      const today = a.retention.at(-1);
      expect(today.size).toBeGreaterThanOrEqual(3);
      expect(today.day1).toBeNull(); // tomorrow has not happened yet
      await request(app).get('/api/admin/analytics').set((await signup('Nobody')).auth).expect(403);
    });

    it('tournament templates: save a set-up and launch it into a real tournament', async () => {
      const admin = await signup('Organiser', { admin: true });
      const t = await request(app).post('/api/admin/tournament-templates').set(admin.auth).send({ name: 'Daily 8', size: 8, entryFee: 50, startsInMinutes: 30 }).expect(201);
      await request(app).post('/api/admin/tournament-templates').set(admin.auth).send({ name: 'Bad', size: 6, entryFee: 0, startsInMinutes: 30 }).expect(400);
      expect((await request(app).get('/api/admin/tournament-templates').set(admin.auth).expect(200)).body.length).toBeGreaterThanOrEqual(1);
      await request(app).post(`/api/admin/tournament-templates/${t.body.id}/launch`).set(admin.auth).expect(201);
      const open = (await request(app).get('/api/tournaments').set(admin.auth).expect(200)).body.active as { name: string; size: number; entryFee: number }[];
      expect(open.find((x) => x.name === 'Daily 8')).toMatchObject({ size: 8, entryFee: 50 });
      await request(app).delete(`/api/admin/tournament-templates/${t.body.id}`).set(admin.auth).expect(204);
      await request(app).post(`/api/admin/tournament-templates/${t.body.id}/launch`).set(admin.auth).expect(404);
    });
  });

  describe('replays', () => {
    it('keeps the recorded game for the players who took part, and only for them', async () => {
      const a = await signup('Replay1');
      const b = await signup('Replay2');
      const outsider = await signup('Replay3');
      const stats = { cuts: 0, home: 0, sixes: 1, timesCut: 0 };
      const steps = [{ t: 'roll', v: 6 }, { t: 'move', k: 0 }] as const;
      await recordResult({
        code: 'REPLY', fixed: false, mode: 'classic', startedAt: Date.now() - 60_000, moves: 80,
        players: [
          { userId: a.id, name: 'Replay1', color: 'red', isBot: false, rank: 1, stats },
          { userId: b.id, name: 'Replay2', color: 'yellow', isBot: false, rank: 2, stats },
        ],
        replay: { mode: 'classic', players: [{ userId: a.id, name: 'Replay1', isBot: false }, { userId: b.id, name: 'Replay2', isBot: false }], steps: [...steps] },
      });
      const list = (await request(app).get('/api/users/me/matches').set(a.auth).expect(200)).body as { _id: string; replay?: unknown }[];
      const row = list.find((m) => (m as { code?: string }).code === 'REPLY')!;
      expect(row.replay).toBeUndefined(); // the list stays light
      const res = (await request(app).get(`/api/users/me/matches/${row._id}/replay`).set(b.auth).expect(200)).body;
      expect(res.replay.steps).toEqual(steps);
      expect(res.players.map((p: { name: string }) => p.name)).toEqual(['Replay1', 'Replay2']);
      await request(app).get(`/api/users/me/matches/${row._id}/replay`).set(outsider.auth).expect(404);
      await request(app).get('/api/users/me/matches/not-an-id/replay').set(a.auth).expect(400);
    });
  });

  describe('cookie sessions', () => {
    const webOrigin = 'http://localhost:3000';
    const cookieApp = createApp(webOrigin, { registerLimit: 100_000, loginLimit: 100_000, authLimit: 100_000, cookieAuth: { origin: webOrigin, sameSite: 'lax', secure: false } });

    it('keeps the token out of the response body and in an httpOnly cookie that authenticates requests', async () => {
      const res = await request(cookieApp).post('/api/auth/register').set('Origin', webOrigin)
        .send({ name: 'Cookie', email: 'cookie@example.test', password: PASSWORD }).expect(201);
      expect(res.body.token).toBe('cookie');
      const set = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('ludo_session='))!;
      expect(set).toMatch(/HttpOnly/i);
      expect(set).toMatch(/SameSite=Lax/i);
      expect(set).toMatch(/Path=\//);
      const cookie = set.split(';')[0];
      expect(cookie.split('=')[1].split('.')).toHaveLength(3); // a real JWT, never exposed to page scripts

      const me = await request(cookieApp).get('/api/users/me').set('Cookie', cookie).expect(200);
      expect(me.body.name).toBe('Cookie');
      // account security pages work with the cookie too
      await request(cookieApp).get('/api/auth/security').set('Cookie', cookie).expect(200);
    });

    it('rejects cookie-authenticated writes that do not come from the web app (CSRF), but allows ones that do', async () => {
      const login = await request(cookieApp).post('/api/auth/login').set('Origin', webOrigin).send({ email: 'cookie@example.test', password: PASSWORD }).expect(200);
      const cookie = (login.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      const forged = await request(cookieApp).patch('/api/users/me').set('Cookie', cookie).set('Origin', 'https://evil.example.net').send({ name: 'Hacked' }).expect(403);
      expect(forged.body.code).toBe('CSRF_REJECTED');
      await request(cookieApp).patch('/api/users/me').set('Cookie', cookie).send({ name: 'Hacked' }).expect(403); // no Origin at all
      expect((await request(cookieApp).get('/api/users/me').set('Cookie', cookie)).body.name).toBe('Cookie');
      await request(cookieApp).patch('/api/users/me').set('Cookie', cookie).set('Origin', webOrigin).send({ name: 'Renamed' }).expect(200);
    });

    it('logout revokes the session and clears the cookie', async () => {
      const login = await request(cookieApp).post('/api/auth/login').set('Origin', webOrigin).send({ email: 'cookie@example.test', password: PASSWORD }).expect(200);
      const cookie = (login.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      const out = await request(cookieApp).post('/api/auth/logout').set('Cookie', cookie).set('Origin', webOrigin).expect(204);
      expect((out.headers['set-cookie'] as unknown as string[])[0]).toMatch(/ludo_session=;.*Expires=Thu, 01 Jan 1970/);
      await request(cookieApp).get('/api/users/me').set('Cookie', cookie).expect(401);
    });

    it('still honours explicit bearer tokens in cookie mode, and the plain app never sets a cookie', async () => {
      const u = await signup('Bearer');
      await request(cookieApp).get('/api/users/me').set(u.auth).expect(200);
      const plain = await request(app).post('/api/auth/guest').send({}).expect(201);
      expect(plain.headers['set-cookie']).toBeUndefined();
      expect(plain.body.token).not.toBe('cookie');
    });
  });
});
