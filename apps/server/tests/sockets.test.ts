import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, Socket } from 'socket.io-client';
import type { GameState, InviteView, RoomView } from '@ludo/shared';
import type { FriendsPort } from '../src/friends';
import { RoomService, FinishedGame } from '../src/rooms';
import { createRoomSystem } from '../src/gateway';
import { MemoryBus } from '../src/lib/bus';
import { attachSockets } from '../src/sockets';

let server: http.Server;
let rooms: RoomService;
let url: string;
const finished: FinishedGame[] = [];
const clients: Socket[] = [];
const friendPairs = new Set(['gina|frank', 'frank|gina', 'gina|ivan', 'ivan|gina', 'kate|gina', 'gina|kate']);
const blocked = new Set(['ivan|gina', 'gina|ivan']);
const fakeFriends: FriendsPort = {
  areFriends: async (a, b) => friendPairs.has(`${a}|${b}`),
  isBlocked: async (a, b) => blocked.has(`${a}|${b}`),
  friendIds: async (u) => [...friendPairs].filter((p) => p.startsWith(`${u}|`)).map((p) => p.split('|')[1]),
};

const emit = <T = Record<string, unknown>>(s: Socket, ev: string, payload?: unknown): Promise<{ ok: boolean; error?: string } & T> =>
  new Promise((resolve) => (payload === undefined ? s.emit(ev, resolve) : s.emit(ev, payload, resolve)));

function client(id: string): Socket {
  const s = connect(url, { auth: { token: id }, transports: ['websocket'], reconnection: false });
  clients.push(s);
  return s;
}
const ready = (s: Socket) => new Promise<void>((res, rej) => { s.on('connect', () => res()); s.on('connect_error', rej); });
const waitFor = <T>(s: Socket, ev: string, pred: (v: T) => boolean = () => true) =>
  new Promise<T>((resolve) => { const h = (v: T) => { if (pred(v)) { s.off(ev, h); resolve(v); } }; s.on(ev, h); });

beforeAll(async () => {
  server = http.createServer();
  let io!: ReturnType<typeof attachSockets>;
  const system = createRoomSystem(
    { toRoom: (c, e, p) => (io.to(c) as unknown as { emit: (e: string, p?: unknown) => void }).emit(e, p) },
    { turnSeconds: 0.2, graceSeconds: 0.3, botDelayMs: 5, quickFillMs: 100, onFinish: (g) => void finished.push(g) },
    new MemoryBus(),
    'test-node',
  );
  await system.rpc.start();
  rooms = system.rooms;
  io = attachSockets(server, system.gateway, '*', async (token) => {
    if (!token || token === 'bad') throw new Error('Unauthorized');
    return { id: token, name: `Player ${token}`, avatar: 'avatar-1' };
  }, fakeFriends);
  await new Promise<void>((r) => server.listen(0, r));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  clients.forEach((c) => c.close());
  rooms.shutdown();
  server.close();
});

describe('socket server', () => {
  it('rejects unauthenticated sockets', async () => {
    const s = client('bad');
    await expect(ready(s)).rejects.toThrow('Unauthorized');
  });

  it('enforces turn order, validates input and syncs state to both players', async () => {
    const a = client('alice');
    const b = client('bob');
    await Promise.all([ready(a), ready(b)]);
    const created = await emit<{ code: string }>(a, 'room:create', { maxPlayers: 2, mode: 'classic', isPrivate: true });
    expect(created.ok).toBe(true);
    expect((await emit(a, 'room:create', { maxPlayers: 9, mode: 'classic', isPrivate: true })).ok).toBe(false);
    expect((await emit(b, 'room:join', { code: 'ZZZZZ' })).ok).toBe(false);

    expect((await emit(b, 'room:join', { code: created.code })).ok).toBe(true);
    expect((await emit(b, 'room:start', { fillWithBots: false })).error).toMatch(/host/);

    const stateA = waitFor<GameState>(a, 'game:state');
    const stateB = waitFor<GameState>(b, 'game:state');
    expect((await emit(a, 'room:start', { fillWithBots: false })).ok).toBe(true);
    const [sa, sb] = await Promise.all([stateA, stateB]);
    expect(sa).toEqual(sb);
    expect(sa.seats[0].userId).toBe('alice');

    expect((await emit(b, 'game:roll')).error).toBe('Not your turn');
    expect((await emit(a, 'game:move', { token: 9 })).ok).toBe(false);
    expect((await emit(a, 'game:move', { token: 0 })).error).toMatch(/phase/);
    expect((await emit(a, 'game:roll')).ok).toBe(true);
    // a second roll is rejected: either the move phase is pending or the turn has passed
    expect((await emit(a, 'game:roll')).ok).toBe(false);
  });

  it('plays a full quick match against bots to completion and records the result', async () => {
    const c = client('carol');
    await ready(c);
    const quick = await emit<{ code: string }>(c, 'room:quick', { maxPlayers: 2, mode: 'classic' });
    expect(quick.ok).toBe(true);
    const room = await waitFor<RoomView>(c, 'room:update', (r) => r.status === 'playing');
    expect(room.members.filter((m) => m.isBot)).toHaveLength(1);
    // carol never acts: turn timeouts push her to autopilot, so the game still finishes.
    const done = await waitFor<RoomView>(c, 'room:update', (r) => r.status === 'finished');
    expect(done.status).toBe('finished');
    await new Promise((r) => setTimeout(r, 20));
    expect(finished.some((g) => g.code === quick.code)).toBe(true);
    const g = finished.find((x) => x.code === quick.code)!;
    expect(g.players.map((p) => p.rank).sort()).toEqual([1, 2]);
    // per-player stats feed achievements: the winner must have brought all 4 tokens home
    expect(g.players.find((p) => p.rank === 1)!.stats.home).toBe(4);
    expect(g.players.reduce((n, p) => n + p.stats.cuts, 0)).toBe(g.players.reduce((n, p) => n + p.stats.timesCut, 0));
  }, 60000);

  it('lets a disconnected player resume the same game', async () => {
    const d = client('dave');
    const e = client('erin');
    await Promise.all([ready(d), ready(e)]);
    const created = await emit<{ code: string }>(d, 'room:create', { maxPlayers: 2, mode: 'classic', isPrivate: true });
    await emit(e, 'room:join', { code: created.code });
    await emit(d, 'room:start', { fillWithBots: false });
    d.close();
    const d2 = client('dave');
    const restored = waitFor<RoomView>(d2, 'room:update');
    await ready(d2);
    const view = await restored;
    expect(view.code).toBe(created.code);
    expect(view.members.find((m) => m.userId === 'dave')?.connected).toBe(true);
  });

  it('delivers invites only to online, unblocked friends and lets them join', async () => {
    const frank = client('frank');
    const gina = client('gina');
    await Promise.all([ready(frank), ready(gina)]);
    expect((await emit(gina, 'invite:send', { userId: 'frank' })).error).toMatch(/room/);
    const created = await emit<{ code: string }>(gina, 'room:create', { maxPlayers: 2, mode: 'classic', isPrivate: true });

    const got = waitFor<InviteView>(frank, 'invite:received');
    expect((await emit(gina, 'invite:send', { userId: 'frank' })).ok).toBe(true);
    const invite = await got;
    expect(invite.code).toBe(created.code);
    expect(invite.from.id).toBe('gina');
    expect((await emit(gina, 'invite:send', { userId: 'frank' })).error).toMatch(/already sent/);

    expect((await emit(gina, 'invite:send', { userId: 'stranger' })).error).toMatch(/friends/);
    expect((await emit(gina, 'invite:send', { userId: 'gina' })).error).toMatch(/friends/);
    expect((await emit(gina, 'invite:send', { userId: 'ivan' })).error).toMatch(/Unable/);

    expect((await emit(frank, 'room:join', { code: invite.code })).ok).toBe(true);
    // room is now full
    expect((await emit(gina, 'invite:send', { userId: 'ivan' })).ok).toBe(false);
  });

  it('notifies friends when a player comes online or goes offline', async () => {
    const gina = client('gina');
    await ready(gina);
    const online = waitFor<{ userId: string; online: boolean }>(gina, 'friends:presence', (p) => p.userId === 'kate');
    const kate = client('kate');
    await ready(kate);
    expect((await online).online).toBe(true);
    const offline = waitFor<{ userId: string; online: boolean }>(gina, 'friends:presence', (p) => p.userId === 'kate' && !p.online);
    kate.close();
    expect((await offline).online).toBe(false);
  });
});
