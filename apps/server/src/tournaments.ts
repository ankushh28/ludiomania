import { randomInt } from 'node:crypto';
import {
  advance, Bracket, buildBracket, computePayouts, DEFAULT_EQUIPPED, isComplete, placements, readyMatches, roundName,
} from '@ludo/shared';
import { HttpError } from './lib/errors';
import { logger } from './lib/logger';
import { notify, presence } from './lib/presence';
import { Transaction } from './models/Transaction';
import { Tournament, TournamentDoc } from './models/Tournament';
import { User } from './models/User';
import { RoomError, FinishedGame, RoomUser } from './rooms';
import type { GameMode } from '@ludo/shared';
import type { Leader } from './lib/leader';
import type { Rpc } from './lib/rpc';

interface ActiveMatch { tid: string; round: number; index: number }

const READY_WINDOW_MS = 45_000;
const BUSY_RETRY_MS = 5_000;
const BUSY_MAX_TRIES = 60;

/** Unbiased Fisher-Yates using the OS CSPRNG. */
export function secureShuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** What the tournament service needs from the room system (the cluster-aware gateway in production). */
export interface TournamentRooms {
  isPlaying(userId: string): Promise<boolean>;
  leave(userId: string): Promise<void>;
  /** Creates a room on THIS node; the leader node therefore owns every tournament room. */
  createFixed(users: (RoomUser & { online: boolean })[], mode: GameMode, readyMs: number): string;
  /** True if the room still exists somewhere in the cluster, or its saved snapshot is waiting to be restored. */
  roomAlive(code: string): Promise<boolean>;
}

/**
 * Runs single-elimination tournaments. Every bracket match is a pre-seated 2-player room.
 * State changes are serialised per tournament, which assumes a single server instance
 * (rooms are in-memory too).
 */
export class TournamentService {
  private locks = new Map<string, Promise<unknown>>();
  private active = new Map<string, ActiveMatch>();
  private timer?: NodeJS.Timeout;
  private leading = false;

  constructor(private rooms: TournamentRooms, private cluster: { leader: Leader; rpc: Rpc }) {
    // Admin actions can land on any node; they are forwarded to whichever node leads.
    cluster.rpc.register('tournament.start', ((tid: string) => this.startLocal(tid)) as never);
    cluster.rpc.register('tournament.cancel', ((tid: string) => this.cancelLocal(tid)) as never);
    // Results arrive on whichever node owned the room; they are forwarded to the leader, which owns the bracket.
    cluster.rpc.register('tournament.gameFinished', ((g: FinishedGame) => this.handleFinished(g)) as never);
  }

  private withLock<T>(tid: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(tid) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(fn);
    this.locks.set(tid, run);
    void run.finally(() => { if (this.locks.get(tid) === run) this.locks.delete(tid); }).catch(() => undefined);
    return run;
  }

  /** Starts the scheduler and recovers matches that were running when the process stopped. */
  async startScheduler(intervalMs = 5_000) {
    const run = async () => {
      const lead = await this.cluster.leader.check();
      if (lead && !this.leading) {
        this.leading = true;
        await this.resume(); // we just took over: replay anything the previous leader left running
      } else if (!lead) {
        this.leading = false;
      }
      if (this.leading) await this.tick();
    };
    await run().catch((err) => logger.error({ err }, 'tournament scheduler failed'));
    this.timer = setInterval(() => void run().catch((err) => logger.error({ err }, 'tournament scheduler failed')), intervalMs);
  }

  async stop() {
    clearInterval(this.timer);
    if (this.leading) await this.cluster.leader.release();
    this.leading = false;
  }

  /** Only the leader calls this. Starts events that are due or already full. */
  async tick() {
    const due = await Tournament.find({
      status: 'registration',
      $or: [{ startsAt: { $lte: new Date() } }, { $expr: { $gte: [{ $size: '$players' }, '$size'] } }],
    }).select('_id').lean();
    for (const t of due) await this.startLocal(String(t._id));
  }

  /** Runs `method` here when leading, otherwise on the current leader node. */
  private async asLeader(method: 'tournament.start' | 'tournament.cancel', tid: string): Promise<void> {
    const target = this.leading ? this.cluster.rpc.nodeId : await this.cluster.leader.leaderId();
    if (!target) throw new HttpError(503, 'The tournament scheduler is unavailable, try again shortly');
    await this.cluster.rpc.call(target, method, [tid]);
  }

  /** Rooms are in memory, so after a restart interrupted matches are replayed from scratch. */
  async resume() {
    const running = await Tournament.find({ status: 'running' });
    for (const t of running) {
      await this.withLock(String(t._id), async () => {
        const bracket = t.bracket as Bracket;
        for (const r of bracket) for (const m of r) {
          if (m.status !== 'active') continue;
          // A match whose room survived (still running, or saved and about to be restored) keeps playing; only lost ones restart.
          if (m.roomCode && (await this.rooms.roomAlive(m.roomCode))) continue;
          m.status = 'pending';
          delete m.roomCode;
        }
        t.markModified('bracket');
        await t.save();
        await this.launchReady(t);
      });
    }
  }

  private notifyPlayers(t: TournamentDoc) {
    for (const p of t.players) notify.toUser(String(p), 'tournament:update', { tournamentId: String(t._id) });
  }

  // ---- registration -------------------------------------------------------

  async join(userId: string, tid: string) {
    const t = await Tournament.findById(tid);
    if (!t) throw new HttpError(404, 'Tournament not found');
    if (t.status !== 'registration') throw new HttpError(409, 'Registration is closed');

    const slot = await Tournament.updateOne(
      { _id: tid, status: 'registration', players: { $ne: userId }, $expr: { $lt: [{ $size: '$players' }, '$size'] } },
      { $push: { players: userId } },
    );
    if (slot.modifiedCount === 0) {
      const fresh = await Tournament.findById(tid).lean();
      if (fresh?.players.some((p) => String(p) === userId)) throw new HttpError(409, 'You are already registered');
      throw new HttpError(409, 'Tournament is full or closed');
    }
    if (t.entryFee > 0) {
      const paid = await User.updateOne({ _id: userId, coins: { $gte: t.entryFee } }, { $inc: { coins: -t.entryFee } });
      if (paid.modifiedCount === 0) {
        await Tournament.updateOne({ _id: tid }, { $pull: { players: userId } });
        throw new HttpError(402, 'Not enough coins for the entry fee');
      }
      await Transaction.create({ user: userId, kind: 'tournament', itemId: `entry:${tid}`, coins: -t.entryFee });
    }
    const after = await Tournament.findById(tid);
    if (after) {
      this.notifyPlayers(after);
      // A full event starts right away on the leader; other nodes leave it to the leader's next tick.
      if (after.players.length >= after.size && this.leading) void this.startLocal(tid).catch((err) => logger.error({ err }, 'tournament start failed'));
    }
  }

  async leave(userId: string, tid: string) {
    const t = await Tournament.findById(tid).lean();
    if (!t) throw new HttpError(404, 'Tournament not found');
    const r = await Tournament.updateOne({ _id: tid, status: 'registration', players: userId }, { $pull: { players: userId } });
    if (r.modifiedCount === 0) throw new HttpError(409, 'You cannot leave this tournament');
    if (t.entryFee > 0) {
      await User.updateOne({ _id: userId }, { $inc: { coins: t.entryFee } });
      await Transaction.create({ user: userId, kind: 'tournament', itemId: `refund:${tid}`, coins: t.entryFee });
    }
    const after = await Tournament.findById(tid);
    if (after) this.notifyPlayers(after);
  }

  // ---- lifecycle ----------------------------------------------------------

  start(tid: string): Promise<void> {
    return this.asLeader('tournament.start', tid);
  }

  cancel(tid: string): Promise<void> {
    return this.asLeader('tournament.cancel', tid);
  }

  private startLocal(tid: string): Promise<void> {
    return this.withLock(tid, async () => {
      const t = await Tournament.findById(tid);
      if (!t || t.status !== 'registration') return;
      if (t.players.length < 2) {
        await this.cancelLocked(t);
        return;
      }
      const order = secureShuffle(t.players.map(String));
      t.bracket = buildBracket(order);
      t.status = 'running';
      await t.save();
      this.notifyPlayers(t);
      await this.launchReady(t);
      await this.completeIfDone(t);
    });
  }

  private cancelLocal(tid: string): Promise<void> {
    return this.withLock(tid, async () => {
      const t = await Tournament.findById(tid);
      if (!t || (t.status !== 'registration' && t.status !== 'running')) throw new HttpError(409, 'Tournament cannot be cancelled');
      await this.cancelLocked(t);
    });
  }

  /** Refunds each entry fee exactly once (claimed atomically per player). */
  private async cancelLocked(t: TournamentDoc) {
    t.status = 'cancelled';
    await t.save();
    for (const p of t.players.map(String)) {
      if (t.entryFee <= 0) break;
      const claim = await Tournament.updateOne({ _id: t._id, refunded: { $ne: p } }, { $push: { refunded: p } });
      if (claim.modifiedCount === 0) continue;
      await User.updateOne({ _id: p }, { $inc: { coins: t.entryFee } });
      await Transaction.create({ user: p, kind: 'tournament', itemId: `refund:${t._id}`, coins: t.entryFee });
    }
    for (const [code, ref] of this.active) if (ref.tid === String(t._id)) this.active.delete(code);
    this.notifyPlayers(t);
  }

  // ---- matches ------------------------------------------------------------

  /** Must run inside the tournament lock. */
  private async launchReady(t: TournamentDoc) {
    for (const ref of readyMatches(t.bracket as Bracket)) {
      const m = (t.bracket as Bracket)[ref.round][ref.index];
      if (!m.a || !m.b) continue;
      await this.tryLaunch(t, ref.round, ref.index, 0);
    }
  }

  private async tryLaunch(t: TournamentDoc, round: number, index: number, tries: number) {
    const bracket = t.bracket as Bracket;
    const m = bracket[round][index];
    if (m.status !== 'pending' || !m.a || !m.b) return;
    const tid = String(t._id);

    const playing = await Promise.all([m.a, m.b].map((id) => this.rooms.isPlaying(id)));
    const busy = [m.a, m.b].filter((_, i) => playing[i]);
    if (busy.length > 0) {
      if (tries >= BUSY_MAX_TRIES) {
        // Still stuck in another game after five minutes: that player forfeits (a wins if both are busy).
        const winner = busy.length === 2 ? m.a : busy.includes(m.a) ? m.b : m.a;
        await this.applyResult(t, round, index, winner);
        return;
      }
      setTimeout(() => {
        void this.withLock(tid, async () => {
          const fresh = await Tournament.findById(tid);
          if (fresh && fresh.status === 'running') await this.tryLaunch(fresh, round, index, tries + 1);
        }).catch((err) => logger.error({ err }, 'tournament retry failed'));
      }, BUSY_RETRY_MS);
      return;
    }

    const users = await User.find({ _id: { $in: [m.a, m.b] } }).select('name avatar equipped').lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    const online = await presence.onlineSet([m.a, m.b]);
    const seated = [m.a, m.b].map((id) => {
      const u = byId.get(id);
      return {
        id, name: u?.name ?? 'Player', avatar: u?.avatar ?? 'avatar-1', online: online.has(id),
        equipped: { ...DEFAULT_EQUIPPED, ...(u?.equipped ?? {}) } as typeof DEFAULT_EQUIPPED,
      };
    });
    // Players idling in a lobby (not mid-game) are moved into their match.
    for (const s of seated) await this.rooms.leave(s.id);
    let code: string;
    try {
      code = this.rooms.createFixed(seated, 'classic', READY_WINDOW_MS);
    } catch (e) {
      if (e instanceof RoomError) {
        logger.warn({ err: e, tid }, 'could not create tournament room, retrying');
        setTimeout(() => void this.withLock(tid, async () => {
          const fresh = await Tournament.findById(tid);
          if (fresh && fresh.status === 'running') await this.tryLaunch(fresh, round, index, tries + 1);
        }).catch(() => undefined), BUSY_RETRY_MS);
        return;
      }
      throw e;
    }

    m.status = 'active';
    m.roomCode = code;
    t.markModified('bracket');
    await t.save();
    this.active.set(code, { tid, round, index });

    const label = roundName(round, bracket.length);
    const name = (id: string) => seated.find((s) => s.id === id)!.name;
    notify.toUser(m.a, 'tournament:match', { tournamentId: tid, tournament: t.name, code, round: label, opponent: name(m.b) });
    notify.toUser(m.b, 'tournament:match', { tournamentId: tid, tournament: t.name, code, round: label, opponent: name(m.a) });
    this.notifyPlayers(t);
  }

  /** Room finished: record the winner. */
  async onGameFinished(g: FinishedGame): Promise<void> {
    if (!g.fixed) return; // only pre-seated tournament matches can belong to a bracket
    if (this.leading) return this.handleFinished(g);
    const leader = await this.cluster.leader.leaderId();
    if (leader) await this.cluster.rpc.call(leader, 'tournament.gameFinished', [g]);
  }

  /** Finds the bracket match played in a room: from memory, or (after a restart or failover) by searching running tournaments. */
  private async matchOfRoom(code: string): Promise<ActiveMatch | undefined> {
    const known = this.active.get(code);
    if (known) return known;
    for (const t of await Tournament.find({ status: 'running' }).select('bracket').lean()) {
      const bracket = (t.bracket ?? []) as Bracket;
      for (let round = 0; round < bracket.length; round++) {
        const index = bracket[round].findIndex((m) => m.roomCode === code && m.status === 'active');
        if (index >= 0) return { tid: String(t._id), round, index };
      }
    }
    return undefined;
  }

  private async handleFinished(g: FinishedGame): Promise<void> {
    const ref = await this.matchOfRoom(g.code);
    if (!ref) return;
    this.active.delete(g.code);
    const winner = g.players.find((p) => p.rank === 1)?.userId;
    if (!winner) return;
    await this.withLock(ref.tid, async () => {
      const t = await Tournament.findById(ref.tid);
      if (!t || t.status !== 'running') return;
      await this.applyResult(t, ref.round, ref.index, winner);
    });
  }

  /** Must run inside the lock. */
  private async applyResult(t: TournamentDoc, round: number, index: number, winner: string) {
    t.bracket = advance(t.bracket as Bracket, round, index, winner);
    t.markModified('bracket');
    await t.save();
    this.notifyPlayers(t);
    await this.launchReady(t);
    await this.completeIfDone(t);
  }

  /** Must run inside the lock. Pays prizes once the final is decided. */
  private async completeIfDone(t: TournamentDoc) {
    const bracket = t.bracket as Bracket;
    if (t.status !== 'running' || !isComplete(bracket)) return;
    const p = placements(bracket);
    const pool = t.entryFee * t.players.length;
    const payouts = computePayouts(pool, t.players.length, p);
    t.status = 'finished';
    t.results = { first: p.first, second: p.second, third: p.third, payouts: new Map(Object.entries(payouts)) } as never;
    await t.save();
    for (const [userId, amount] of Object.entries(payouts)) {
      const claim = await Tournament.updateOne({ _id: t._id, paidTo: { $ne: userId } }, { $push: { paidTo: userId } });
      if (claim.modifiedCount === 0) continue;
      await User.updateOne({ _id: userId }, { $inc: { coins: amount } });
      await Transaction.create({ user: userId, kind: 'tournament', itemId: `prize:${t._id}`, coins: amount });
    }
    this.notifyPlayers(t);
  }

  // ---- read model ---------------------------------------------------------

  async detail(tid: string, viewerId: string) {
    const t = await Tournament.findById(tid).lean();
    if (!t) throw new HttpError(404, 'Tournament not found');
    const ids = t.players.map(String);
    const users = await User.find({ _id: { $in: ids } }).select('name').lean();
    const names = Object.fromEntries(users.map((u) => [String(u._id), u.name]));
    const bracket = (t.bracket ?? null) as Bracket | null;
    let myMatch: { code: string; round: string } | null = null;
    bracket?.forEach((r, ri) => r.forEach((m) => {
      if (m.status === 'active' && m.roomCode && (m.a === viewerId || m.b === viewerId)) myMatch = { code: m.roomCode, round: roundName(ri, bracket.length) };
    }));
    return {
      id: String(t._id), name: t.name, size: t.size, entryFee: t.entryFee, status: t.status, startsAt: t.startsAt,
      prizePool: t.entryFee * ids.length, players: ids.map((id) => ({ id, name: names[id] ?? 'Player' })),
      joined: ids.includes(viewerId), bracket, myMatch,
      rounds: bracket ? bracket.map((_, i) => roundName(i, bracket.length)) : [],
      results: t.results ? { first: t.results.first, second: t.results.second, third: t.results.third ?? [], payouts: asRecord(t.results.payouts) } : null,
    };
  }
}

/** Map (hydrated document) or plain object (lean query) -> plain object. */
export function asRecord(v: unknown): Record<string, number> {
  if (v instanceof Map) return Object.fromEntries(v);
  return v && typeof v === 'object' ? { ...(v as Record<string, number>) } : {};
}

export const tournamentRef: { current: TournamentService | null } = { current: null };
export const tournaments = (): TournamentService => {
  if (!tournamentRef.current) throw new HttpError(503, 'Tournaments are not available');
  return tournamentRef.current;
};
