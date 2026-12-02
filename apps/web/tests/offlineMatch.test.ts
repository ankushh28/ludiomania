import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseBotMove, currentSeat, type GameEvent, type GameState, type RoomView } from '@ludo/shared';
import { OFFLINE_USER_ID, OfflineMatch } from '../src/lib/offlineMatch';

const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

function setup(players: 2 | 3 | 4 = 3, seed = 11) {
  const log = { events: [] as GameEvent[], state: null as GameState | null, room: null as RoomView | null, order: [] as string[] };
  const match = new OfflineMatch({
    players, mode: 'classic', name: 'Me', avatar: 'avatar-1', rand: seeded(seed), botDelayMs: 1,
    sink: {
      room: (v) => { log.room = v; },
      events: (e) => { log.events.push(...e); log.order.push('events'); },
      state: (s) => { log.state = s; log.order.push('state'); },
    },
  });
  return { match, log };
}

/** The human plays with the bot brain; bots play on their own timer. */
function playHumanTurn(match: OfflineMatch) {
  const g = match.state!;
  if (g.phase === 'roll') match.roll();
  else match.move(chooseBotMove(g));
}

afterEach(() => vi.useRealTimers());

describe('offline match', () => {
  it('seats you first against bots and announces the room and the opening position', () => {
    const { match, log } = setup(4);
    match.start();
    expect(log.room?.members.map((m) => m.isBot)).toEqual([false, true, true, true]);
    expect(log.room).toMatchObject({ code: 'OFFLINE', status: 'playing', mode: 'classic' });
    expect(currentSeat(log.state!).userId).toBe(OFFLINE_USER_ID);
    match.stop();
  });

  it('plays a complete game to the end, sending events before the state like the server does', () => {
    vi.useFakeTimers();
    const { match, log } = setup(3);
    match.start();
    for (let i = 0; i < 20_000 && match.state!.phase !== 'finished'; i++) {
      if (currentSeat(match.state!).userId === OFFLINE_USER_ID) playHumanTurn(match);
      else vi.advanceTimersByTime(2);
    }
    expect(match.state!.phase).toBe('finished');
    expect(match.state!.rankings).toHaveLength(3);
    expect(log.room?.status).toBe('finished');
    expect(log.events.some((e) => e.type === 'gameOver')).toBe(true);
    // every state update after the first is preceded by its events
    expect(log.order.slice(1).join(',')).not.toMatch(/state,state/);
  });

  it('refuses to act out of turn', () => {
    vi.useFakeTimers();
    const { match } = setup(2, 3);
    match.start();
    while (currentSeat(match.state!).userId === OFFLINE_USER_ID) playHumanTurn(match);
    expect(() => match.roll()).toThrow('Not your turn');
    expect(() => match.move(0)).toThrow(/Not in move phase|Not your turn/);
  });

  it('stops the bots when you leave', () => {
    vi.useFakeTimers();
    const { match } = setup(2, 3);
    match.start();
    while (currentSeat(match.state!).userId === OFFLINE_USER_ID) playHumanTurn(match);
    const version = match.state!.version;
    match.stop();
    vi.advanceTimersByTime(10_000);
    expect(match.state!.version).toBe(version);
  });
});
