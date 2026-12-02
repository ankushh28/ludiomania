import { afterEach, describe, expect, it } from 'vitest';
import { replayFrames } from '@ludo/shared';
import { FinishedGame, RoomService } from '../src/rooms';

const user = (id: string, online = true) => ({ id, name: id, avatar: 'avatar-1', online });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let svc: RoomService;
let finished: FinishedGame[];

function make(opts: { graceSeconds?: number } = {}) {
  finished = [];
  svc = new RoomService({ toRoom: () => undefined }, {
    turnSeconds: 0.05, graceSeconds: opts.graceSeconds ?? 5, botDelayMs: 1, quickFillMs: 1000, onFinish: (g) => void finished.push(g),
  });
  return svc;
}
afterEach(() => svc?.shutdown());

describe('createFixed', () => {
  it('seats everyone and waits until all players arrive', () => {
    make();
    const code = svc.createFixed([user('a'), user('b')], 'classic', 10_000);
    expect(svc.view(code).status).toBe('waiting');
    expect(svc.roomOf('a')).toBe(code);
    expect(svc.roomOf('b')).toBe(code);
    svc.join({ id: 'a', name: 'a', avatar: 'x' }, code);
    expect(svc.view(code).status).toBe('waiting');
    svc.join({ id: 'b', name: 'b', avatar: 'x' }, code);
    expect(svc.view(code).status).toBe('playing');
    expect(svc.gameOf(code)?.seats.map((s) => s.userId)).toEqual(['a', 'b']);
  });

  it('starts after the ready window even if nobody opened the room', async () => {
    make();
    const code = svc.createFixed([user('a'), user('b')], 'classic', 30);
    await sleep(80);
    expect(svc.view(code).status).toBe('playing');
  });

  it('refuses players who are already in a room, without leaving partial state', () => {
    make();
    svc.createFixed([user('a'), user('b')], 'classic', 10_000);
    expect(() => svc.createFixed([user('c'), user('a')], 'classic', 10_000)).toThrow(/already in a room/);
    expect(svc.roomOf('c')).toBeUndefined();
  });

  it('forfeits a player who stays offline past the grace period', async () => {
    make({ graceSeconds: 0.05 });
    const code = svc.createFixed([user('a'), user('ghost', false)], 'classic', 10);
    await sleep(400);
    expect(finished).toHaveLength(1);
    expect(finished[0].code).toBe(code);
    expect(finished[0].players.find((p) => p.userId === 'a')!.rank).toBe(1);
    expect(finished[0].players.find((p) => p.userId === 'ghost')!.rank).toBe(2);
  });

  it('reports whether a user is in a running game', () => {
    make();
    const code = svc.createFixed([user('a'), user('b')], 'classic', 10_000);
    expect(svc.isPlaying('a')).toBe(false);
    svc.join({ id: 'a', name: 'a', avatar: 'x' }, code);
    svc.join({ id: 'b', name: 'b', avatar: 'x' }, code);
    expect(svc.isPlaying('a')).toBe(true);
  });

  it('lets a player start a new room after their previous game finished', () => {
    make();
    const code = svc.createFixed([user('a'), user('b')], 'classic', 10_000);
    svc.join({ id: 'a', name: 'a', avatar: 'x' }, code);
    svc.join({ id: 'b', name: 'b', avatar: 'x' }, code);
    svc.leave('b'); // b abandons, the game ends and a is left sitting in the finished room
    expect(svc.view(code).status).toBe('finished');
    expect(svc.roomOf('a')).toBe(code);
    const next = svc.create({ id: 'a', name: 'a', avatar: 'x' }, { maxPlayers: 2, mode: 'classic', isPrivate: true });
    expect(next).not.toBe(code);
    expect(svc.roomOf('a')).toBe(next);
  });

  it('still refuses players who are in an unfinished room', () => {
    make();
    svc.create({ id: 'c', name: 'c', avatar: 'x' }, { maxPlayers: 2, mode: 'classic', isPrivate: true });
    expect(() => svc.create({ id: 'c', name: 'c', avatar: 'x' }, { maxPlayers: 2, mode: 'classic', isPrivate: true })).toThrow(/Leave your current room/);
  });
});

describe('releasing a player who is done while the game goes on', () => {
  it('lets a player who already finished (took a rank) start a new room', () => {
    make();
    const code = svc.createFixed([user('a'), user('b'), user('c')], 'classic', 10_000);
    for (const id of ['a', 'b', 'c']) svc.join({ id, name: id, avatar: 'x' }, code);
    expect(svc.view(code).status).toBe('playing');
    const g = svc.gameOf(code)!;
    // Player "a" has brought all tokens home and is ranked; b and c are still playing.
    g.rankings.push(g.seats.find((s) => s.userId === 'a')!.color);
    // A player still in the game is refused...
    expect(() => svc.create({ id: 'b', name: 'b', avatar: 'x' }, { maxPlayers: 2, mode: 'classic', isPrivate: true })).toThrow(/Leave your current room/);
    // ...but the one who finished can go on to another room.
    const next = svc.create({ id: 'a', name: 'a', avatar: 'x' }, { maxPlayers: 2, mode: 'classic', isPrivate: true });
    expect(svc.roomOf('a')).toBe(next);
    expect(svc.roomOf('b')).toBe(code);
  });
});

describe('recording a game for replay', () => {
  it('hands the finished game to onFinish with steps that rebuild the exact final state', async () => {
    make();
    const code = svc.create({ id: 'h', name: 'h', avatar: 'x' }, { maxPlayers: 4, mode: 'classic', isPrivate: true });
    svc.start('h', true);
    for (let i = 0; i < 400 && finished.length === 0; i++) await sleep(50); // the host never acts; the turn timer plays for them
    expect(finished).toHaveLength(1);
    const { replay } = finished[0];
    expect(replay.players).toHaveLength(4);
    expect(replay.steps.length).toBeGreaterThan(50);
    const frames = replayFrames(replay);
    expect(frames.at(-1)!.state).toEqual(svc.gameOf(code));
    expect(frames.at(-1)!.state.phase).toBe('finished');
  }, 30_000);
});
