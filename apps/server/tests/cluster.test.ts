import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createAdapter } from '@socket.io/redis-adapter';
import RedisMock from 'ioredis-mock';
import { io as connect, Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameState, RoomView } from '@ludo/shared';
import type { FriendsPort } from '../src/friends';
import { createRoomSystem } from '../src/gateway';
import { MemoryBus } from '../src/lib/bus';
import { Leader } from '../src/lib/leader';
import { attachSockets } from '../src/sockets';

/**
 * Two complete server nodes in one process: separate HTTP servers, Socket.IO servers and room systems,
 * sharing one bus (room directory + RPC) and a real Socket.IO Redis adapter running on ioredis-mock.
 */
const bus = new MemoryBus();
const channelPrefix = `cluster-${Math.random()}`;
const noFriends: FriendsPort = { areFriends: async () => false, isBlocked: async () => false, friendIds: async () => [] };

interface Node { id: string; url: string; server: http.Server; system: ReturnType<typeof createRoomSystem> }
const nodes: Record<'A' | 'B', Node> = {} as never;
const clients: Socket[] = [];

async function startNode(id: 'A' | 'B'): Promise<Node> {
  const server = http.createServer();
  let io!: ReturnType<typeof attachSockets>;
  const system = createRoomSystem(
    { toRoom: (c, e, p) => (io.to(c) as unknown as { emit: (e: string, p?: unknown) => void }).emit(e, p) },
    { turnSeconds: 5, graceSeconds: 5, botDelayMs: 5, quickFillMs: 60_000 },
    bus,
    id,
  );
  await system.rpc.start();
  const adapter = createAdapter(new RedisMock() as never, new RedisMock() as never, { key: channelPrefix });
  io = attachSockets(server, system.gateway, '*', async (token) => {
    if (!token) throw new Error('Unauthorized');
    return { id: token, name: token, avatar: 'avatar-1' };
  }, noFriends, { adapter: adapter as never });
  await new Promise<void>((r) => server.listen(0, r));
  return { id, url: `http://localhost:${(server.address() as AddressInfo).port}`, server, system };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function client(node: Node, userId: string): Promise<Socket> {
  const s = connect(node.url, { auth: { token: userId }, transports: ['websocket'], reconnection: false });
  clients.push(s);
  return new Promise((res, rej) => { s.on('connect', () => res(s)); s.on('connect_error', rej); });
}
const emit = <T = Record<string, unknown>>(s: Socket, ev: string, payload?: unknown): Promise<{ ok: boolean; error?: string } & T> =>
  new Promise((resolve) => (payload === undefined ? s.emit(ev, resolve) : s.emit(ev, payload, resolve)));
const waitFor = <T>(s: Socket, ev: string, pred: (v: T) => boolean = () => true, ms = 3000) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${ev}`)), ms);
    const h = (v: T) => { if (pred(v)) { clearTimeout(timer); s.off(ev, h); resolve(v); } };
    s.on(ev, h);
  });

beforeAll(async () => {
  nodes.A = await startNode('A');
  nodes.B = await startNode('B');
});

afterAll(async () => {
  clients.forEach((c) => c.close());
  for (const n of Object.values(nodes)) { n.system.rooms.shutdown(); await n.system.rpc.stop(); n.server.close(); }
  await bus.close();
});

describe('two-node cluster', () => {
  it('lets a player on node B join and play in a room owned by node A', async () => {
    const alice = await client(nodes.A, 'alice');
    const bob = await client(nodes.B, 'bob');
    const { code } = await emit<{ code: string }>(alice, 'room:create', { maxPlayers: 2, mode: 'classic', isPrivate: true });
    expect(nodes.A.system.rooms.codes()).toContain(code);
    expect(nodes.B.system.rooms.codes()).not.toContain(code);

    // join across nodes (RPC to the owner), then both see each other through the adapter
    const aliceSees = waitFor<RoomView>(alice, 'room:update', (r) => r.members.length === 2);
    expect((await emit(bob, 'room:join', { code })).ok).toBe(true);
    expect((await aliceSees).members.map((m) => m.userId).sort()).toEqual(['alice', 'bob']);

    // only the host can start; the check runs on the owner node even when asked from B
    expect((await emit(bob, 'room:start', { fillWithBots: false })).error).toMatch(/host/);
    const bobState = waitFor<GameState>(bob, 'game:state');
    expect((await emit(alice, 'room:start', { fillWithBots: false })).ok).toBe(true);
    const state = await bobState;
    expect(state.seats.map((s) => s.userId)).toEqual(['alice', 'bob']);

    // turn enforcement is the owner's, and the error type survives the node hop
    expect((await emit(bob, 'game:roll')).error).toBe('Not your turn');
    const events = waitFor<unknown[]>(bob, 'game:events');
    expect((await emit(alice, 'game:roll')).ok).toBe(true);
    expect(Array.isArray(await events)).toBe(true);
  });

  it('delivers chat across nodes', async () => {
    const alice = await client(nodes.A, 'alice');
    const bob = await client(nodes.B, 'bob');
    // alice and bob are already seated together from the previous test; re-attach to the room channel
    await sleep(50);
    const got = waitFor<{ name: string; text: string }>(bob, 'chat:message', (m) => m.text === 'hello from A');
    expect((await emit(alice, 'chat:send', { text: 'hello from A' })).ok).toBe(true);
    expect((await got).name).toBe('alice');
  });

  it('matches quick-match players across nodes into the same room', async () => {
    const carol = await client(nodes.A, 'carol');
    const dave = await client(nodes.B, 'dave');
    const first = await emit<{ code: string }>(carol, 'room:quick', { maxPlayers: 2, mode: 'classic' });
    const second = await emit<{ code: string }>(dave, 'room:quick', { maxPlayers: 2, mode: 'classic' });
    expect(second.code).toBe(first.code);
    expect(nodes.A.system.rooms.view(first.code).members.map((m) => m.userId).sort()).toEqual(['carol', 'dave']);
  });

  it('restores a seat when the player reconnects on a different node', async () => {
    const erin = await client(nodes.A, 'erin');
    const { code } = await emit<{ code: string }>(erin, 'room:create', { maxPlayers: 2, mode: 'classic', isPrivate: true });
    expect((await emit(erin, 'room:addBot')).ok).toBe(true);
    expect((await emit(erin, 'room:start', { fillWithBots: false })).ok).toBe(true);
    erin.close();
    await sleep(50);

    const again = connect(nodes.B.url, { auth: { token: 'erin' }, transports: ['websocket'], reconnection: false });
    clients.push(again);
    const room = waitFor<RoomView>(again, 'room:update');
    const state = waitFor<GameState>(again, 'game:state');
    expect((await room).code).toBe(code);
    expect((await state).seats[0].userId).toBe('erin');
    expect((await emit(again, 'room:leave')).ok).toBe(true);
  });

  it('starts a practice game in one step, with bots in every other seat', async () => {
    const gina = await client(nodes.A, 'gina');
    const state = waitFor<GameState>(gina, 'game:state');
    const { code } = await emit<{ code: string }>(gina, 'room:practice', { maxPlayers: 4, mode: 'classic' });
    const view = nodes.A.system.rooms.view(code);
    expect(view.status).toBe('playing');
    expect(view.isPrivate).toBe(true);
    expect(view.members.filter((m) => m.isBot)).toHaveLength(3);
    expect((await state).seats).toHaveLength(4);
    // while that game runs, a second practice game is refused and leaves no extra room behind
    const before = nodes.A.system.rooms.codes().length;
    expect((await emit(gina, 'room:practice', { maxPlayers: 2, mode: 'classic' })).error).toMatch(/Leave your current room/);
    expect(nodes.A.system.rooms.codes()).toHaveLength(before);
    expect((await emit(gina, 'room:leave')).ok).toBe(true);
  });

  it('lists public games in progress, from any node, and not private or finished ones', async () => {
    const hugo = await client(nodes.A, 'hugo');
    const iris = await client(nodes.B, 'iris');
    const jack = await client(nodes.A, 'jack');
    const first = await emit<{ code: string }>(hugo, 'room:quick', { maxPlayers: 2, mode: 'master' });
    await emit(iris, 'room:quick', { maxPlayers: 2, mode: 'master' }); // fills the table: the game starts
    const practice = await emit<{ code: string }>(jack, 'room:practice', { maxPlayers: 2, mode: 'classic' }); // private: never listed

    const seen = await emit<{ games: { code: string; mode: string; players: { name: string }[] }[] }>(jack, 'games:live');
    expect(seen.ok).toBe(true);
    const game = seen.games.find((g) => g.code === first.code);
    expect(game).toMatchObject({ mode: 'master' });
    expect(game!.players.map((p) => p.name).sort()).toEqual(['hugo', 'iris']);
    expect(seen.games.some((g) => g.code === practice.code)).toBe(false);

    // once a player leaves and the room closes, it is gone from the list
    await emit(hugo, 'room:leave');
    await emit(iris, 'room:leave');
    await sleep(50);
    expect((await emit<{ games: { code: string }[] }>(jack, 'games:live')).games.some((g) => g.code === first.code)).toBe(false);
    await emit(jack, 'room:leave');
  });

  it('refuses to create a second room while seated in an active one on another node', async () => {
    const frank = await client(nodes.A, 'frank');
    await emit(frank, 'room:create', { maxPlayers: 2, mode: 'classic', isPrivate: true });
    const frankOnB = await client(nodes.B, 'frank');
    const r = await emit(frankOnB, 'room:create', { maxPlayers: 2, mode: 'classic', isPrivate: true });
    expect(r.error).toMatch(/Leave your current room/);
  });

  it('reports a missing room once its owner node has gone away', async () => {
    const gina = await client(nodes.A, 'gina');
    const { code } = await emit<{ code: string }>(gina, 'room:create', { maxPlayers: 2, mode: 'classic', isPrivate: true });
    const harry = await client(nodes.B, 'harry');
    await nodes.A.system.gateway.stop(); // node A shuts down: its room registrations are removed
    const r = await emit(harry, 'room:join', { code });
    expect(r.error).toBe('Room not found');
    // a user whose room vanished is simply "not in a room" instead of being stuck forever
    expect((await emit(gina, 'game:roll')).error).toBe('You are not in a room');
  });
});

describe('leader election', () => {
  it('elects exactly one leader and hands over on release or lease expiry', async () => {
    const b = new MemoryBus();
    const a = new Leader(b, 'A', 'k', 60);
    const c = new Leader(b, 'B', 'k', 60);
    expect(await a.check()).toBe(true);
    expect(await c.check()).toBe(false);
    expect(await a.check()).toBe(true); // renewal keeps the lease
    expect(await c.leaderId()).toBe('A');
    await a.release();
    expect(await c.check()).toBe(true);
    // B stops renewing (crashed); after the lease expires A can take over
    await sleep(90);
    expect(await a.check()).toBe(true);
    expect(await c.check()).toBe(false);
    await b.close();
  });
});
