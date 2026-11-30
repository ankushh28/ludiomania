import type { Bus } from './bus';

/** Who is online. Local for one node, bus-backed (Redis) across nodes. */
export interface PresenceStore {
  /** Registers a socket. Resolves true when the user just came online (no other socket anywhere). */
  connect(userId: string, socketId: string): Promise<boolean>;
  /** Removes a socket. Resolves true when the user just went offline everywhere. */
  disconnect(userId: string, socketId: string): Promise<boolean>;
  isOnline(userId: string): Promise<boolean>;
  onlineSet(userIds: string[]): Promise<Set<string>>;
  count(): Promise<number>;
  start(): void;
  stop(): void;
}

export class LocalPresence implements PresenceStore {
  private sockets = new Map<string, Set<string>>();

  async connect(userId: string, socketId: string) {
    const s = this.sockets.get(userId) ?? new Set();
    this.sockets.set(userId, s);
    s.add(socketId);
    return s.size === 1;
  }

  async disconnect(userId: string, socketId: string) {
    const s = this.sockets.get(userId);
    if (!s) return false;
    s.delete(socketId);
    if (s.size > 0) return false;
    this.sockets.delete(userId);
    return true;
  }

  async isOnline(userId: string) { return this.sockets.has(userId); }
  async onlineSet(ids: string[]) { return new Set(ids.filter((id) => this.sockets.has(id))); }
  async count() { return this.sockets.size; }
  start() { /* nothing to refresh */ }
  stop() { /* nothing to stop */ }
}

const TTL_MS = 45_000;

/**
 * Cluster-wide presence. Each node keeps its own sockets in memory and advertises "this node has
 * the user" as an expiring entry, refreshed by a heartbeat. A crashed node's entries simply expire.
 */
export class BusPresence implements PresenceStore {
  private local = new Map<string, Set<string>>();
  private timer?: NodeJS.Timeout;

  constructor(private bus: Bus, private nodeId: string, private ttlMs = TTL_MS) {}

  private userKey = (id: string) => `pres:u:${id}`;

  private async advertise(userId: string) {
    const until = Date.now() + this.ttlMs;
    await this.bus.zadd(this.userKey(userId), until, this.nodeId);
    await this.bus.zadd('pres:online', until, userId);
  }

  async isOnline(userId: string) {
    return (await this.bus.zcount(this.userKey(userId), Date.now(), Infinity)) > 0;
  }

  async connect(userId: string, socketId: string) {
    const wasOnline = await this.isOnline(userId);
    const s = this.local.get(userId) ?? new Set();
    this.local.set(userId, s);
    s.add(socketId);
    await this.advertise(userId);
    return !wasOnline;
  }

  async disconnect(userId: string, socketId: string) {
    const s = this.local.get(userId);
    if (!s) return false;
    s.delete(socketId);
    if (s.size > 0) return false;
    this.local.delete(userId);
    await this.bus.zrem(this.userKey(userId), this.nodeId);
    if (await this.isOnline(userId)) return false; // still connected to another node
    await this.bus.zrem('pres:online', userId);
    return true;
  }

  async onlineSet(ids: string[]) {
    const flags = await Promise.all(ids.map((id) => this.isOnline(id)));
    return new Set(ids.filter((_, i) => flags[i]));
  }

  async count() {
    await this.bus.zremrangebyscore('pres:online', -Infinity, Date.now());
    return this.bus.zcount('pres:online', Date.now(), Infinity);
  }

  start() {
    this.timer = setInterval(() => {
      for (const id of this.local.keys()) this.advertise(id).catch(() => undefined);
    }, this.ttlMs / 3);
    this.timer.unref?.();
  }

  stop() {
    clearInterval(this.timer);
  }
}

let store: PresenceStore = new LocalPresence();

/** Delegates to whichever store is active (swapped at startup when Redis is configured). */
export const presence: PresenceStore & { use(s: PresenceStore): void } = {
  use: (s) => { store = s; },
  connect: (u, s) => store.connect(u, s),
  disconnect: (u, s) => store.disconnect(u, s),
  isOnline: (u) => store.isOnline(u),
  onlineSet: (ids) => store.onlineSet(ids),
  count: () => store.count(),
  start: () => store.start(),
  stop: () => store.stop(),
};

type Emit = (userId: string, event: string, payload?: unknown) => void;
let emitter: Emit = () => undefined;
let kicker: (userId: string) => void = () => undefined;

/** Lets REST routes push realtime events to a user's sockets (on any node, via the Socket.IO adapter). */
export const notify = {
  setKicker: (fn: (userId: string) => void) => { kicker = fn; },
  /** Removes a user from their room and closes every socket (used on bans). */
  kick: (userId: string) => kicker(userId),
  setEmitter: (fn: Emit) => { emitter = fn; },
  toUser: (userId: string, event: string, payload?: unknown) => emitter(userId, event, payload),
};
