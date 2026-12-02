import type { GameMode, GameState, LiveGame, RoomView } from '@ludo/shared';
import type { Bus } from './lib/bus';
import { Rpc } from './lib/rpc';
import { logger } from './lib/logger';
import { Emitter, RoomError, RoomService, RoomServiceOptions, RoomUser } from './rooms';

/** Directory set of public rooms whose game is in progress (cluster-wide). */
const LIVE = 'live';
const LIVE_LIST_MAX = 20;

export interface Snapshot { code: string; view: RoomView; game: GameState | null }

/** Everything the socket layer needs from the room system, regardless of which node owns a room. */
export interface RoomPort {
  create(user: RoomUser, opts: { maxPlayers: number; mode: GameMode; isPrivate: boolean }): Promise<string>;
  join(user: RoomUser, code: string): Promise<Snapshot>;
  spectate(user: RoomUser, code: string): Promise<Snapshot>;
  unspectate(userId: string, code: string): Promise<void>;
  quick(user: RoomUser, opts: { maxPlayers: number; mode: GameMode }): Promise<string>;
  liveGames(): Promise<LiveGame[]>;
  practice(user: RoomUser, opts: { maxPlayers: number; mode: GameMode }): Promise<Snapshot>;
  addBot(userId: string): Promise<void>;
  start(userId: string, fillWithBots: boolean): Promise<void>;
  leave(userId: string): Promise<void>;
  roll(userId: string): Promise<void>;
  move(userId: string, token: number): Promise<void>;
  chat(user: { id: string; name: string }, text: string, emoji: boolean, spectating?: string): Promise<void>;
  /** Restores a returning player's seat; undefined when they have no room. */
  reconnect(userId: string): Promise<Snapshot | undefined>;
  disconnect(userId: string): Promise<void>;
  roomOf(userId: string): Promise<string | undefined>;
  /** The view of the room the user is currently seated in. */
  viewOf(userId: string): Promise<RoomView | undefined>;
  isPlaying(userId: string): Promise<boolean>;
}

const ROOM_TTL_MS = 60_000;
const USER_ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const QUICK_TRIES = 5;
const norm = (code: string) => code.trim().toUpperCase();

/**
 * Routes room commands to the node that owns the room.
 *
 * - `room:<code>` -> owner node id (expiring; the owner refreshes it while the room lives)
 * - `urm:<userId>` -> code of the room the user sits in (so any node can find their room)
 * - `quick:<n>:<mode>` -> codes of open public matchmaking rooms
 *
 * With one node this degenerates to direct calls on the local RoomService.
 */
export class RoomGateway implements RoomPort {
  private pending = new Set<Promise<unknown>>();
  private timer?: NodeJS.Timeout;

  constructor(private local: RoomService, private bus: Bus, private rpc: Rpc) {
    const r = rpc;
    r.mapErrors((e) => (e.name === 'RoomError' ? new RoomError(e.message) : null));
    r.register('room.create', ((user: RoomUser, opts: { maxPlayers: number; mode: GameMode; isPrivate: boolean }) => local.create(user, opts)) as never);
    r.register('room.createQuick', ((user: RoomUser, opts: { maxPlayers: number; mode: GameMode }) => local.createQuick(user, opts)) as never);
    r.register('room.join', ((user: RoomUser, code: string) => { local.join(user, code); return this.snapshot(code); }) as never);
    r.register('room.spectate', ((user: RoomUser, code: string) => { local.spectate(user.id, code); return this.snapshot(code); }) as never);
    r.register('room.unspectate', ((userId: string, code: string) => local.unspectate(userId, code)) as never);
    r.register('room.addBot', ((userId: string) => local.addBot(userId)) as never);
    r.register('room.start', ((userId: string, fill: boolean) => local.start(userId, fill)) as never);
    r.register('room.leave', ((userId: string) => local.leave(userId)) as never);
    r.register('room.roll', ((userId: string) => local.roll(userId)) as never);
    r.register('room.move', ((userId: string, token: number) => local.move(userId, token)) as never);
    r.register('room.chat', ((user: { id: string; name: string }, text: string, emoji: boolean) => { local.chat(user, text, emoji); }) as never);
    r.register('room.reconnect', ((userId: string) => { const c = local.reconnect(userId); return c ? this.snapshot(c) : null; }) as never);
    r.register('room.disconnect', ((userId: string) => local.disconnect(userId)) as never);
    r.register('room.release', ((userId: string) => local.releaseFinished(userId)) as never);
    r.register('room.view', ((code: string) => local.view(code)) as never);
    r.register('room.isPlaying', ((userId: string) => local.isPlaying(userId)) as never);
  }

  private snapshot(code: string): Snapshot {
    const c = norm(code);
    return { code: c, view: this.local.view(c), game: this.local.gameOf(c) };
  }

  // ---- hooks for the local RoomService (fire and forget, but tracked so callers can await them) ----

  private track(p: Promise<unknown>) {
    const t = p.catch((err) => logger.error({ err }, 'room directory update failed')).finally(() => this.pending.delete(t));
    this.pending.add(t);
  }

  /** Wait until directory writes triggered by the last command are visible to other nodes. */
  private async settle() {
    while (this.pending.size) await Promise.all([...this.pending]);
  }

  onMembership = (userId: string, code: string, active: boolean) => {
    if (active) this.track(this.bus.set(`urm:${userId}`, code, { px: USER_ROOM_TTL_MS }));
    else this.track(this.bus.get(`urm:${userId}`).then((v) => (v === code ? this.bus.del(`urm:${userId}`) : undefined)));
  };

  onRoom = (code: string, event: 'open' | 'started' | 'closed', info: { quick: boolean; maxPlayers: number; mode: GameMode; isPrivate: boolean }) => {
    const lobby = `quick:${info.maxPlayers}:${info.mode}`;
    if (event === 'open') {
      this.track(this.bus.set(`room:${code}`, this.rpc.nodeId, { px: ROOM_TTL_MS }));
      if (info.quick && !info.isPrivate) this.track(this.bus.sadd(lobby, code));
    } else {
      if (info.quick) this.track(this.bus.srem(lobby, code));
      if (event === 'started' && !info.isPrivate) this.track(this.bus.sadd(LIVE, code));
      if (event === 'closed') {
        this.track(this.bus.srem(LIVE, code));
        this.track(this.bus.del(`room:${code}`));
      }
    }
  };

  /** Keeps this node's rooms registered; entries of a crashed node expire on their own. */
  beginHeartbeat() {
    this.timer = setInterval(() => {
      for (const code of this.local.codes()) this.bus.set(`room:${code}`, this.rpc.nodeId, { px: ROOM_TTL_MS }).catch(() => undefined);
    }, ROOM_TTL_MS / 3);
    this.timer.unref?.();
  }

  async stop() {
    clearInterval(this.timer);
    await this.settle();
    // Release the directory entries of rooms that die with this node.
    for (const code of this.local.codes()) await this.bus.del(`room:${code}`);
  }

  // ---- lookups ----

  private async ownerOf(code: string): Promise<string | undefined> {
    return (await this.bus.get(`room:${norm(code)}`)) ?? undefined;
  }

  /** Code of the user's room, ignoring entries whose room (or owner node) no longer exists. */
  async roomOf(userId: string): Promise<string | undefined> {
    const code = await this.bus.get(`urm:${userId}`);
    if (!code) return undefined;
    if (!(await this.ownerOf(code))) {
      await this.bus.del(`urm:${userId}`);
      return undefined;
    }
    return code;
  }

  private async mustOwner(code: string): Promise<string> {
    const owner = await this.ownerOf(code);
    if (!owner) throw new RoomError('Room not found');
    return owner;
  }

  private async mine(userId: string): Promise<{ code: string; owner: string }> {
    const code = await this.roomOf(userId);
    if (!code) throw new RoomError('You are not in a room');
    return { code, owner: await this.mustOwner(code) };
  }

  /** Lets a user whose previous game ended start a new room; errors if they are still in an active one. */
  private async free(userId: string, exceptCode?: string) {
    const code = await this.roomOf(userId);
    if (!code || code === exceptCode) return;
    const owner = await this.ownerOf(code);
    if (owner) await this.rpc.call(owner, 'room.release', [userId]);
    await this.settle();
    if ((await this.roomOf(userId)) && (await this.roomOf(userId)) !== exceptCode) throw new RoomError('Leave your current room first');
  }

  // ---- commands ----

  async create(user: RoomUser, opts: { maxPlayers: number; mode: GameMode; isPrivate: boolean }) {
    await this.free(user.id);
    const code = this.local.create(user, opts);
    await this.settle();
    return code;
  }

  async join(user: RoomUser, code: string) {
    const c = norm(code);
    const owner = await this.mustOwner(c);
    await this.free(user.id, c);
    const snap = await this.rpc.call<Snapshot>(owner, 'room.join', [user, c]);
    await this.settle();
    return snap;
  }

  async spectate(user: RoomUser, code: string) {
    const c = norm(code);
    const owner = await this.mustOwner(c);
    await this.free(user.id, c);
    return this.rpc.call<Snapshot>(owner, 'room.spectate', [user, c]);
  }

  async unspectate(userId: string, code: string) {
    const owner = await this.ownerOf(code);
    if (owner) await this.rpc.call(owner, 'room.unspectate', [userId, norm(code)]).catch(() => undefined);
  }

  async quick(user: RoomUser, opts: { maxPlayers: number; mode: GameMode }) {
    await this.free(user.id);
    const lobby = `quick:${opts.maxPlayers}:${opts.mode}`;
    const candidates = (await this.bus.smembers(lobby)).slice(0, QUICK_TRIES);
    for (const code of candidates) {
      const owner = await this.ownerOf(code);
      if (!owner) { await this.bus.srem(lobby, code); continue; }
      try {
        await this.rpc.call<Snapshot>(owner, 'room.join', [user, code]);
        await this.settle();
        return code;
      } catch (e) {
        if (!(e instanceof RoomError)) throw e;
        await this.bus.srem(lobby, code); // full, started or gone
      }
    }
    const code = this.local.createQuick(user, opts);
    await this.settle();
    return code;
  }

  /** Public games in progress, busiest first. Entries for rooms that have ended or whose node is gone are cleaned out as they are found. */
  async liveGames(): Promise<LiveGame[]> {
    const codes = await this.bus.smembers(LIVE);
    const found = await Promise.all(codes.map(async (code) => {
      const owner = await this.ownerOf(code);
      const view = owner ? await this.rpc.call<RoomView>(owner, 'room.view', [code]).catch(() => null) : null;
      if (!view || view.status !== 'playing' || view.isPrivate) {
        if (!view || view.status === 'finished') await this.bus.srem(LIVE, code);
        return null;
      }
      return {
        code, mode: view.mode, spectators: view.spectators,
        players: view.members.map((m) => ({ name: m.name, avatar: m.avatar, userId: m.userId, color: m.color, isBot: m.isBot })),
      } satisfies LiveGame;
    }));
    return found.filter((g): g is LiveGame => g !== null).sort((a, b) => b.spectators - a.spectators).slice(0, LIVE_LIST_MAX);
  }

  /** A private room that starts at once with bots in the other seats. If starting fails the room is removed again, so the player is never stuck in a half-made room. */
  async practice(user: RoomUser, opts: { maxPlayers: number; mode: GameMode }) {
    await this.create(user, { ...opts, isPrivate: true });
    try {
      await this.start(user.id, true);
      const snap = await this.reconnect(user.id);
      if (!snap) throw new RoomError('Could not start the practice game');
      return snap;
    } catch (e) {
      await this.leave(user.id).catch(() => undefined);
      throw e;
    }
  }

  private async onOwner<T>(userId: string, method: string, ...args: unknown[]): Promise<T> {
    const { owner } = await this.mine(userId);
    return this.rpc.call<T>(owner, method, [userId, ...args]);
  }

  addBot(userId: string) { return this.onOwner<void>(userId, 'room.addBot'); }
  async start(userId: string, fill: boolean) { await this.onOwner<void>(userId, 'room.start', fill); await this.settle(); }
  async leave(userId: string) {
    const code = await this.roomOf(userId);
    if (code) {
      const owner = await this.ownerOf(code);
      if (owner) await this.rpc.call(owner, 'room.leave', [userId]);
      await this.settle();
    }
  }
  roll(userId: string) { return this.onOwner<void>(userId, 'room.roll'); }
  move(userId: string, token: number) { return this.onOwner<void>(userId, 'room.move', token); }

  async chat(user: { id: string; name: string }, text: string, emoji: boolean, spectating?: string) {
    const code = (await this.roomOf(user.id)) ?? (spectating ? norm(spectating) : undefined);
    if (!code) throw new RoomError('You are not in a room');
    await this.rpc.call(await this.mustOwner(code), 'room.chat', [user, text, emoji]);
  }

  async reconnect(userId: string) {
    const code = await this.roomOf(userId);
    if (!code) return undefined;
    const owner = await this.ownerOf(code);
    if (!owner) return undefined;
    return (await this.rpc.call<Snapshot | null>(owner, 'room.reconnect', [userId])) ?? undefined;
  }

  async disconnect(userId: string) {
    const code = await this.roomOf(userId);
    const owner = code ? await this.ownerOf(code) : undefined;
    if (owner) await this.rpc.call(owner, 'room.disconnect', [userId]).catch(() => undefined);
  }

  async viewOf(userId: string) {
    const code = await this.roomOf(userId);
    if (!code) return undefined;
    const owner = await this.ownerOf(code);
    return owner ? this.rpc.call<RoomView>(owner, 'room.view', [code]) : undefined;
  }

  async isPlaying(userId: string) {
    const code = await this.roomOf(userId);
    const owner = code ? await this.ownerOf(code) : undefined;
    return owner ? this.rpc.call<boolean>(owner, 'room.isPlaying', [userId]) : false;
  }
}

/**
 * Builds the room system for one node: the in-memory RoomService, the RPC endpoint other nodes call,
 * and the gateway that sockets talk to. The RoomService reports membership/lifecycle to the gateway,
 * which keeps the cluster-wide directory in the bus.
 */
export function createRoomSystem(emitter: Emitter, opts: Omit<RoomServiceOptions, 'onMembership' | 'onRoom'>, bus: Bus, nodeId: string) {
  let gateway!: RoomGateway;
  const rooms = new RoomService(emitter, {
    ...opts,
    onMembership: (u, c, a) => gateway.onMembership(u, c, a),
    onRoom: (c, e, i) => gateway.onRoom(c, e, i),
  });
  const rpc = new Rpc(bus, nodeId);
  gateway = new RoomGateway(rooms, bus, rpc);
  return { rooms, rpc, gateway };
}
