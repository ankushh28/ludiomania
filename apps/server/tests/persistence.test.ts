import { afterEach, describe, expect, it } from 'vitest';
import { GamePersistence, MemorySnapshotStore, SnapshotStore } from '../src/lib/persistence';
import { FinishedGame, RoomService, RoomSnapshot } from '../src/rooms';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const human = (id: string) => ({ id, name: id.toUpperCase(), avatar: 'avatar-1', online: true });
const services: RoomService[] = [];
afterEach(() => { services.splice(0).forEach((s) => s.shutdown()); });

function node(opts: { graceSeconds?: number; turnSeconds?: number } = {}) {
  const snaps = new Map<string, RoomSnapshot | null>();
  const nulls: string[] = [];
  const finished: FinishedGame[] = [];
  const svc = new RoomService({ toRoom: () => undefined }, {
    turnSeconds: opts.turnSeconds ?? 0.02, graceSeconds: opts.graceSeconds ?? 0.15, botDelayMs: 1, quickFillMs: 60_000,
    onFinish: (g) => void finished.push(g),
    onPersist: (code, snap) => { snaps.set(code, snap); if (!snap) nulls.push(code); },
  });
  services.push(svc);
  return { svc, snaps, nulls, finished };
}

/** A 3-human game that has been running (on autopilot timeouts) for a moment. */
async function runningGame() {
  const a = node();
  const code = a.svc.createFixed([human('a'), human('b'), human('c')], 'classic', 60_000);
  for (const id of ['a', 'b', 'c']) a.svc.join({ id, name: id, avatar: 'x' }, code);
  expect(a.svc.view(code).status).toBe('playing');
  await sleep(250);
  return { a, code, snap: a.snaps.get(code)! };
}

describe('game snapshots', () => {
  it('are produced while a game is in progress and cleared when it ends', async () => {
    const { a, code, snap } = await runningGame();
    expect(snap.members.map((m) => m.userId)).toEqual(['a', 'b', 'c']);
    expect(snap.game.phase).not.toBe('finished');
    expect(snap.game.version).toBeGreaterThan(0); // dice have been rolled
    a.svc.leave('a'); a.svc.leave('b'); // two of three leave: the last one wins and the game ends
    expect(a.nulls).toContain(code);
  });

  it('survive the process shutting down (shutdown must not delete them)', async () => {
    const { a, code } = await runningGame();
    const before = a.nulls.length;
    a.svc.shutdown();
    expect(a.nulls.length).toBe(before);
    expect(a.snaps.get(code)).not.toBeNull();
  });
});

describe('restore', () => {
  it('brings the exact game back, with players seated but disconnected', async () => {
    const { a, code, snap } = await runningGame();
    a.svc.shutdown();
    const b = node();
    expect(b.svc.restore(snap)).toBe(code);
    const view = b.svc.view(code);
    expect(view.status).toBe('playing');
    expect(view.members.map((m) => [m.userId, m.connected])).toEqual([['a', false], ['b', false], ['c', false]]);
    expect(b.svc.gameOf(code)).toEqual(snap.game);
    for (const id of ['a', 'b', 'c']) expect(b.svc.roomOf(id)).toBe(code);
  });

  it('lets players reconnect and keeps the game going, dropping only those who never return', async () => {
    const { a, code, snap } = await runningGame();
    a.svc.shutdown();
    const b = node({ graceSeconds: 0.12, turnSeconds: 5 });
    b.svc.restore(snap);
    expect(b.svc.reconnect('a')).toBe(code);
    expect(b.svc.reconnect('b')).toBe(code);
    await sleep(350); // c never comes back and is dropped after the grace period
    const g = b.svc.gameOf(code)!;
    expect(b.svc.view(code).status).toBe('playing');
    const colorOfC = snap.members.find((m) => m.userId === 'c')!.color!;
    expect(g.out).toContain(colorOfC);
    expect(b.svc.view(code).members.find((m) => m.userId === 'a')!.connected).toBe(true);
  });

  it('finishes the game when nobody comes back', async () => {
    const { a, code, snap } = await runningGame();
    a.svc.shutdown();
    const b = node({ graceSeconds: 0.05 });
    b.svc.restore(snap);
    await sleep(500);
    expect(b.finished.map((g) => g.code)).toContain(code);
    expect(b.nulls).toContain(code); // and its snapshot is deleted
  });

  it('refuses duplicates and finished games', async () => {
    const { a, code, snap } = await runningGame();
    expect(a.svc.restore(snap)).toBeNull(); // already running on this node
    a.svc.shutdown();
    const b = node();
    expect(b.svc.restore({ ...snap, game: { ...snap.game, phase: 'finished' } })).toBeNull();
    expect(b.svc.restore(snap)).toBe(code);
  });
});

describe('GamePersistence', () => {
  const fakeSnap = (code: string, n = 0): RoomSnapshot => ({ code, n } as unknown as RoomSnapshot);

  function counting(inner = new MemorySnapshotStore()) {
    const calls = { save: 0, remove: 0 };
    const store: SnapshotStore = {
      save: async (r) => { calls.save++; return inner.save(r); },
      remove: async (c) => { calls.remove++; await inner.remove(c); },
      has: (c) => inner.has(c), ownedBy: (o) => inner.ownedBy(o), listForeign: (m) => inner.listForeign(m), claim: (r, m) => inner.claim(r, m),
    };
    return { store, calls, inner };
  }

  it('coalesces bursts of changes into one write per game (latest wins)', async () => {
    const { store, calls, inner } = counting();
    const p = new GamePersistence(store, { restore: () => null }, async () => false, 'n1', 20);
    for (let i = 0; i < 25; i++) p.queue('ROOM1', fakeSnap('ROOM1', i));
    await sleep(80);
    expect(calls.save).toBe(1);
    expect(((await inner.ownedBy('n1'))[0].snapshot as unknown as { n: number }).n).toBe(24);
    p.queue('ROOM1', null);
    await p.stop();
    expect(calls.remove).toBe(1);
    expect(await inner.has('ROOM1')).toBe(false);
  });

  it('flushes pending writes on stop and survives a failing store', async () => {
    const { store, calls } = counting();
    const failing: SnapshotStore = { ...store, save: async () => { calls.save++; throw new Error('db down'); } };
    const p = new GamePersistence(failing, { restore: () => null }, async () => false, 'n1', 10_000);
    p.queue('R', fakeSnap('R'));
    await expect(p.stop()).resolves.toBeUndefined();
    expect(calls.save).toBe(1);
  });

  it('restores only its own games at boot', async () => {
    const store = new MemorySnapshotStore();
    await store.save({ code: 'MINE1', owner: 'n1', snapshot: fakeSnap('MINE1') });
    await store.save({ code: 'THEIRS', owner: 'n2', snapshot: fakeSnap('THEIRS') });
    const restored: string[] = [];
    const p = new GamePersistence(store, { restore: (s) => { restored.push(s.code); return s.code; } }, async () => true, 'n1');
    expect(await p.restoreMine()).toBe(1);
    expect(restored).toEqual(['MINE1']);
  });

  it('adopts games whose owner is gone, but not ones whose owner is alive', async () => {
    const store = new MemorySnapshotStore();
    await store.save({ code: 'DEAD1', owner: 'crashed', snapshot: fakeSnap('DEAD1') });
    await store.save({ code: 'LIVE1', owner: 'healthy', snapshot: fakeSnap('LIVE1') });
    const restored: string[] = [];
    const p = new GamePersistence(store, { restore: (s) => { restored.push(s.code); return s.code; } }, async (c) => c === 'LIVE1', 'n1');
    expect(await p.adoptOrphans()).toBe(1);
    expect(restored).toEqual(['DEAD1']);
    expect((await store.ownedBy('n1')).map((r) => r.code)).toEqual(['DEAD1']);
  });

  it('lets exactly one of several racing nodes adopt a game', async () => {
    const store = new MemorySnapshotStore();
    await store.save({ code: 'RACE1', owner: 'crashed', snapshot: fakeSnap('RACE1') });
    const winners: string[] = [];
    const nodes = ['n1', 'n2', 'n3', 'n4'].map((id) => new GamePersistence(store, { restore: (s) => { winners.push(id); return s.code; } }, async () => false, id));
    const results = await Promise.all(nodes.map((p) => p.adoptOrphans()));
    expect(results.reduce((a, b) => a + b, 0)).toBe(1);
    expect(winners).toHaveLength(1);
    expect(await store.ownedBy(winners[0])).toHaveLength(1);
  });

  it('refuses to overwrite a game another node adopted, and makes the stale node forget it', async () => {
    const store = new MemorySnapshotStore();
    await store.save({ code: 'SPLIT', owner: 'old', snapshot: fakeSnap('SPLIT', 1) });
    // another node adopts it while 'old' is still running its copy (e.g. it lost its connection to Redis for a moment)
    const adopter = new GamePersistence(store, { restore: (s) => s.code }, async () => false, 'new');
    expect(await adopter.adoptOrphans()).toBe(1);
    const forgotten: string[] = [];
    const stale = new GamePersistence(store, { restore: () => null, forget: (c) => void forgotten.push(c) }, async () => true, 'old', 10);
    stale.queue('SPLIT', fakeSnap('SPLIT', 2));
    await stale.stop();
    expect(forgotten).toEqual(['SPLIT']);
    expect(((await store.ownedBy('new'))[0].snapshot as unknown as { n: number }).n).toBe(1); // untouched by the stale node
  });
});

describe('draining', () => {
  it('stops new rooms and games but lets games in progress carry on', async () => {
    const { a, code } = await runningGame();
    a.svc.setDraining(true);
    expect(a.svc.isDraining).toBe(true);
    expect(() => a.svc.create({ id: 'z', name: 'z', avatar: 'x' }, { maxPlayers: 2, mode: 'classic', isPrivate: true })).toThrow(/restarting/);
    expect(() => a.svc.createQuick({ id: 'y', name: 'y', avatar: 'x' }, { maxPlayers: 2, mode: 'classic' })).toThrow(/restarting/);
    expect(() => a.svc.createFixed([human('p'), human('q')], 'classic', 1000)).toThrow(/restarting/);
    // the running game is untouched and keeps being played
    const v = a.svc.gameOf(code)!.version;
    await sleep(200);
    expect(a.svc.gameOf(code)!.version).toBeGreaterThan(v);
    expect(a.svc.stats().playing).toBe(1);
  });

  it('can be turned off again', () => {
    const a = node();
    a.svc.setDraining(true);
    a.svc.setDraining(false);
    expect(() => a.svc.create({ id: 'z', name: 'z', avatar: 'x' }, { maxPlayers: 2, mode: 'classic', isPrivate: true })).not.toThrow();
  });
});
