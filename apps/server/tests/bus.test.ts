import RedisMock from 'ioredis-mock';
import { afterEach, describe, expect, it } from 'vitest';
import { Bus, MemoryBus, RedisBus, RedisClientLike } from '../src/lib/bus';
import { BusPresence, LocalPresence } from '../src/lib/presence';
import { Rpc, RemoteError } from '../src/lib/rpc';
import { HttpError } from '../src/lib/errors';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitUntil = async (fn: () => boolean, ms = 1000) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await sleep(5); };

/** Every Bus implementation must pass the same behavioural tests. */
const factories: [string, () => Bus][] = [
  ['MemoryBus', () => new MemoryBus()],
  ['RedisBus (ioredis-mock)', () => new RedisBus(new RedisMock() as unknown as RedisClientLike, new RedisMock() as unknown as RedisClientLike, `t${Math.random()}:`)],
];

const open: Bus[] = [];
afterEach(async () => { for (const b of open.splice(0)) await b.close(); });
const make = (f: () => Bus) => { const b = f(); open.push(b); return b; };

for (const [name, factory] of factories) {
  describe(`${name}`, () => {
    it('stores values with nx and expiry', async () => {
      const bus = make(factory);
      expect(await bus.get('a')).toBeNull();
      expect(await bus.set('a', '1', { nx: true })).toBe(true);
      expect(await bus.set('a', '2', { nx: true })).toBe(false);
      expect(await bus.get('a')).toBe('1');
      await bus.set('b', 'x', { px: 40 });
      expect(await bus.get('b')).toBe('x');
      await sleep(80);
      expect(await bus.get('b')).toBeNull();
      await bus.del('a');
      expect(await bus.get('a')).toBeNull();
    });

    it('supports sets', async () => {
      const bus = make(factory);
      await bus.sadd('s', 'x');
      await bus.sadd('s', 'y');
      await bus.sadd('s', 'x');
      expect((await bus.smembers('s')).sort()).toEqual(['x', 'y']);
      await bus.srem('s', 'x');
      expect(await bus.smembers('s')).toEqual(['y']);
    });

    it('supports sorted sets with open-ended ranges', async () => {
      const bus = make(factory);
      await bus.zadd('z', 10, 'a');
      await bus.zadd('z', 20, 'b');
      await bus.zadd('z', 30, 'c');
      expect(await bus.zcount('z', 15, Infinity)).toBe(2);
      expect(await bus.zcount('z', -Infinity, 20)).toBe(2);
      await bus.zremrangebyscore('z', -Infinity, 15);
      expect(await bus.zcount('z', -Infinity, Infinity)).toBe(2);
      await bus.zrem('z', 'b');
      expect(await bus.zcount('z', -Infinity, Infinity)).toBe(1);
    });

    it('delivers published messages to every subscriber until unsubscribed', async () => {
      const bus = make(factory);
      const got: string[] = [];
      const off = await bus.subscribe('ch', (m) => got.push(`1:${m}`));
      await bus.subscribe('ch', (m) => got.push(`2:${m}`));
      await bus.publish('ch', 'hello');
      await waitUntil(() => got.length >= 2);
      expect(got.sort()).toEqual(['1:hello', '2:hello']);
      await off();
      await bus.publish('ch', 'again');
      await waitUntil(() => got.length >= 3);
      await sleep(20);
      expect(got.filter((g) => g.endsWith('again'))).toEqual(['2:again']);
    });
  });
}

describe('Rpc across two nodes', () => {
  async function pair() {
    const bus = new MemoryBus();
    open.push(bus);
    const a = new Rpc(bus, 'A');
    const b = new Rpc(bus, 'B');
    await Promise.all([a.start(), b.start()]);
    return { a, b };
  }

  it('calls a handler on another node and returns its result', async () => {
    const { a, b } = await pair();
    b.register('add', ((x: number, y: number) => x + y) as never);
    expect(await a.call('B', 'add', [2, 3])).toBe(5);
  });

  it('runs calls to itself directly', async () => {
    const { a } = await pair();
    a.register('echo', ((v: unknown) => v) as never);
    expect(await a.call('A', 'echo', [{ n: 1 }])).toEqual({ n: 1 });
  });

  it('preserves domain error types across nodes', async () => {
    const { a, b } = await pair();
    class Boom extends Error { name = 'Boom'; }
    a.mapErrors((e) => (e.name === 'Boom' ? new Boom(e.message) : null));
    b.register('fail', (() => { throw new Boom('nope'); }) as never);
    b.register('http', (() => { throw new HttpError(409, 'conflict'); }) as never);
    await expect(a.call('B', 'fail')).rejects.toBeInstanceOf(Boom);
    await expect(a.call('B', 'http')).rejects.toMatchObject({ status: 409, message: 'conflict' });
  });

  it('reports unknown methods and unreachable nodes', async () => {
    const { a } = await pair();
    await expect(a.call('B', 'missing')).rejects.toBeInstanceOf(RemoteError);
    await expect(a.call('ghost', 'x', [], 50)).rejects.toThrow(/did not respond/);
  });
});

describe('presence', () => {
  it('LocalPresence tracks multiple sockets per user', async () => {
    const p = new LocalPresence();
    expect(await p.connect('u', 's1')).toBe(true);
    expect(await p.connect('u', 's2')).toBe(false);
    expect(await p.disconnect('u', 's1')).toBe(false);
    expect(await p.isOnline('u')).toBe(true);
    expect(await p.disconnect('u', 's2')).toBe(true);
    expect(await p.isOnline('u')).toBe(false);
    expect(await p.count()).toBe(0);
  });

  it('BusPresence is cluster-wide: a user stays online while any node has a socket', async () => {
    const bus = new MemoryBus();
    open.push(bus);
    const n1 = new BusPresence(bus, 'n1');
    const n2 = new BusPresence(bus, 'n2');
    expect(await n1.connect('u', 's1')).toBe(true);
    expect(await n2.connect('u', 's2')).toBe(false); // already online via n1
    expect(await n2.isOnline('u')).toBe(true);
    expect(await n1.disconnect('u', 's1')).toBe(false); // n2 still has them
    expect(await n1.isOnline('u')).toBe(true);
    expect(await n2.disconnect('u', 's2')).toBe(true);
    expect(await n1.isOnline('u')).toBe(false);
    expect(await n1.count()).toBe(0);
  });

  it('BusPresence forgets a crashed node once its entries expire', async () => {
    const bus = new MemoryBus();
    open.push(bus);
    const crashed = new BusPresence(bus, 'dead', 40); // never heartbeats, never disconnects
    await crashed.connect('u', 's');
    const survivor = new BusPresence(bus, 'live');
    expect(await survivor.isOnline('u')).toBe(true);
    await sleep(80);
    expect(await survivor.isOnline('u')).toBe(false);
    expect(await survivor.count()).toBe(0);
    expect(await survivor.onlineSet(['u', 'x'])).toEqual(new Set());
  });
});
