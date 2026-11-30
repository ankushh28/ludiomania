import { EventEmitter } from 'node:events';

/**
 * The only Redis surface the server uses. `MemoryBus` implements it in-process (single node, and
 * in tests several simulated nodes can share one instance); `RedisBus` implements it on ioredis.
 */
export interface Bus {
  get(key: string): Promise<string | null>;
  /** Returns false when `nx` is set and the key already exists. */
  set(key: string, value: string, opts?: { px?: number; nx?: boolean }): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  pexpire(key: string, ms: number): Promise<void>;
  sadd(key: string, member: string): Promise<void>;
  srem(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
  zadd(key: string, score: number, member: string): Promise<void>;
  zrem(key: string, member: string): Promise<void>;
  /** Members with min <= score <= max (use +/-Infinity for open ends). */
  zcount(key: string, min: number, max: number): Promise<number>;
  zremrangebyscore(key: string, min: number, max: number): Promise<void>;
  publish(channel: string, message: string): Promise<void>;
  /** Resolves once subscribed; the returned function unsubscribes this handler. */
  subscribe(channel: string, handler: (message: string) => void): Promise<() => Promise<void>>;
  close(): Promise<void>;
}

export class MemoryBus implements Bus {
  private kv = new Map<string, { value: string; expires: number | null }>();
  private sets = new Map<string, Set<string>>();
  private zsets = new Map<string, Map<string, number>>();
  private events = new EventEmitter().setMaxListeners(0);

  private live(key: string) {
    const e = this.kv.get(key);
    if (e && e.expires !== null && e.expires <= Date.now()) {
      this.kv.delete(key);
      return undefined;
    }
    return e;
  }

  async get(key: string) {
    return this.live(key)?.value ?? null;
  }

  async set(key: string, value: string, opts: { px?: number; nx?: boolean } = {}) {
    if (opts.nx && this.live(key)) return false;
    this.kv.set(key, { value, expires: opts.px ? Date.now() + opts.px : null });
    return true;
  }

  async del(...keys: string[]) {
    for (const k of keys) { this.kv.delete(k); this.sets.delete(k); this.zsets.delete(k); }
  }

  async pexpire(key: string, ms: number) {
    const e = this.live(key);
    if (e) e.expires = Date.now() + ms;
  }

  async sadd(key: string, member: string) {
    if (!this.sets.has(key)) this.sets.set(key, new Set());
    this.sets.get(key)!.add(member);
  }

  async srem(key: string, member: string) {
    this.sets.get(key)?.delete(member);
  }

  async smembers(key: string) {
    return [...(this.sets.get(key) ?? [])];
  }

  async zadd(key: string, score: number, member: string) {
    if (!this.zsets.has(key)) this.zsets.set(key, new Map());
    this.zsets.get(key)!.set(member, score);
  }

  async zrem(key: string, member: string) {
    this.zsets.get(key)?.delete(member);
  }

  async zcount(key: string, min: number, max: number) {
    let n = 0;
    for (const s of this.zsets.get(key)?.values() ?? []) if (s >= min && s <= max) n++;
    return n;
  }

  async zremrangebyscore(key: string, min: number, max: number) {
    const z = this.zsets.get(key);
    if (!z) return;
    for (const [m, s] of z) if (s >= min && s <= max) z.delete(m);
  }

  async publish(channel: string, message: string) {
    // Deliver asynchronously, like a network hop.
    setImmediate(() => this.events.emit(channel, message));
  }

  async subscribe(channel: string, handler: (message: string) => void) {
    this.events.on(channel, handler);
    return async () => { this.events.off(channel, handler); };
  }

  async close() {
    this.events.removeAllListeners();
  }
}

/** Minimal slice of ioredis that RedisBus needs (lets tests pass ioredis-mock). */
export interface RedisClientLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: (string | number)[]): Promise<string | null>;
  del(...keys: string[]): Promise<number>;
  pexpire(key: string, ms: number): Promise<number>;
  sadd(key: string, member: string): Promise<number>;
  srem(key: string, member: string): Promise<number>;
  smembers(key: string): Promise<string[]>;
  zadd(key: string, score: number, member: string): Promise<number | string>;
  zrem(key: string, member: string): Promise<number>;
  zcount(key: string, min: number | string, max: number | string): Promise<number>;
  zremrangebyscore(key: string, min: number | string, max: number | string): Promise<number>;
  publish(channel: string, message: string): Promise<number>;
  subscribe(channel: string): Promise<unknown>;
  unsubscribe(channel: string): Promise<unknown>;
  on(event: 'message', cb: (channel: string, message: string) => void): unknown;
  quit(): Promise<unknown>;
}

const bound = (n: number) => (n === Infinity ? '+inf' : n === -Infinity ? '-inf' : n);

/** Redis implementation. `sub` must be a dedicated connection: a subscribed connection cannot run other commands. */
export class RedisBus implements Bus {
  private handlers = new Map<string, Set<(m: string) => void>>();

  constructor(private main: RedisClientLike, private sub: RedisClientLike, private prefix = 'ludo:') {
    sub.on('message', (channel, message) => {
      for (const h of this.handlers.get(channel) ?? []) h(message);
    });
  }

  private k = (key: string) => this.prefix + key;

  get(key: string) { return this.main.get(this.k(key)); }

  async set(key: string, value: string, opts: { px?: number; nx?: boolean } = {}) {
    const args: (string | number)[] = [];
    if (opts.px) args.push('PX', opts.px);
    if (opts.nx) args.push('NX');
    return (await this.main.set(this.k(key), value, ...args)) === 'OK';
  }

  async del(...keys: string[]) { if (keys.length) await this.main.del(...keys.map(this.k)); }
  async pexpire(key: string, ms: number) { await this.main.pexpire(this.k(key), ms); }
  async sadd(key: string, member: string) { await this.main.sadd(this.k(key), member); }
  async srem(key: string, member: string) { await this.main.srem(this.k(key), member); }
  smembers(key: string) { return this.main.smembers(this.k(key)); }
  async zadd(key: string, score: number, member: string) { await this.main.zadd(this.k(key), score, member); }
  async zrem(key: string, member: string) { await this.main.zrem(this.k(key), member); }
  zcount(key: string, min: number, max: number) { return this.main.zcount(this.k(key), bound(min), bound(max)); }
  async zremrangebyscore(key: string, min: number, max: number) { await this.main.zremrangebyscore(this.k(key), bound(min), bound(max)); }
  async publish(channel: string, message: string) { await this.main.publish(this.k(channel), message); }

  async subscribe(channel: string, handler: (message: string) => void) {
    const name = this.k(channel);
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
      await this.sub.subscribe(name);
    }
    set.add(handler);
    return async () => {
      set!.delete(handler);
      if (set!.size === 0) {
        this.handlers.delete(name);
        await this.sub.unsubscribe(name);
      }
    };
  }

  async close() {
    await Promise.allSettled([this.main.quit(), this.sub.quit()]);
  }
}
