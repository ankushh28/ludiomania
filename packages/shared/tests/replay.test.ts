import { describe, expect, it } from 'vitest';
import {
  applyMove, applyRoll, chooseBotMove, createGame, describeStep, dropPlayer, replayFrames, stepOf, type GameEvent, type GameState, type ReplayData, type ReplayStep,
} from '../src';

/** Small seeded generator so the games in these tests are the same on every run. */
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

const players = (n: number) => Array.from({ length: n }, (_, i) => ({ userId: `p${i}`, name: `Player ${i}`, isBot: true }));

/** Plays a whole game with bots, recording steps the same way the server does. */
function play(n: number, seed: number, mode: 'classic' | 'master' = 'classic', dropAfter?: number) {
  const rand = seeded(seed);
  let state: GameState = createGame(players(n), mode);
  const steps: ReplayStep[] = [];
  const record = (events: GameEvent[]) => { const s = stepOf(events); if (s) steps.push(s); };
  for (let i = 0; i < 6000 && state.phase !== 'finished'; i++) {
    if (dropAfter === i) {
      const color = state.seats[1].color;
      const res = dropPlayer(state, color);
      state = res.state;
      record(res.events);
      continue;
    }
    const res = state.phase === 'roll' ? applyRoll(state, rand) : applyMove(state, chooseBotMove(state));
    state = res.state;
    record(res.events);
  }
  const data: ReplayData = { mode, players: players(n), steps };
  return { state, data };
}

describe('replays', () => {
  it('rebuild a finished game exactly from the recorded steps', () => {
    for (const [n, seed] of [[2, 1], [3, 7], [4, 42]] as const) {
      const { state, data } = play(n, seed);
      expect(state.phase).toBe('finished');
      const frames = replayFrames(data);
      expect(frames).toHaveLength(data.steps.length + 1);
      expect(frames.at(-1)!.state).toEqual(state);
    }
  });

  it('works for master mode and for a player leaving mid-game', () => {
    const master = play(4, 9, 'master');
    expect(replayFrames(master.data).at(-1)!.state).toEqual(master.state);
    const dropped = play(3, 5, 'classic', 40);
    expect(dropped.data.steps.some((s) => s.t === 'drop')).toBe(true);
    expect(replayFrames(dropped.data).at(-1)!.state).toEqual(dropped.state);
  });

  it('starts from the opening position and shows what each step did', () => {
    const { data } = play(2, 3);
    const frames = replayFrames(data);
    expect(frames[0].events).toEqual([]);
    expect(frames[0].state.phase).toBe('roll');
    expect(frames[1].events[0]).toMatchObject({ type: 'rolled', value: (data.steps[0] as { v: number }).v });
    const busy = replayFrames(play(4, 42).data);
    expect(busy.some((f) => f.events.some((e) => e.type === 'cut'))).toBe(true);
  });

  it('stepOf names the step for each kind of change', () => {
    expect(stepOf([{ type: 'rolled', color: 'red', value: 6 }, { type: 'skipped', color: 'red', reason: 'no-moves' }])).toEqual({ t: 'roll', v: 6 });
    expect(stepOf([{ type: 'moved', color: 'red', token: 2, from: -1, to: 0 }])).toEqual({ t: 'move', k: 2 });
    expect(stepOf([{ type: 'skipped', color: 'red', reason: 'timeout' }])).toEqual({ t: 'skip' });
    expect(stepOf([{ type: 'left', color: 'blue' }])).toEqual({ t: 'drop', c: 'blue' });
    expect(stepOf([])).toBeNull();
  });
});

describe('describeStep', () => {
  const name = (c: string) => ({ red: 'Asha', blue: 'Ben', green: 'Gia', yellow: 'Yan' })[c] as string;
  it('puts events into plain sentences', () => {
    expect(describeStep([{ type: 'rolled', color: 'red', value: 6 }], name)).toBe('Asha rolled a 6.');
    expect(describeStep([{ type: 'moved', color: 'red', token: 0, from: -1, to: 0 }], name)).toBe('Asha brought a token out.');
    expect(describeStep([{ type: 'moved', color: 'red', token: 0, from: 4, to: 5 }], name)).toBe('Asha moved a token 1 square.');
    expect(describeStep([{ type: 'moved', color: 'red', token: 0, from: 4, to: 8 }, { type: 'cut', color: 'blue', token: 1, by: 'red' }], name)).toContain('Asha cut Ben');
    expect(describeStep([{ type: 'skipped', color: 'blue', reason: 'three-sixes' }], name)).toContain('three sixes');
    expect(describeStep([{ type: 'cut', color: 'blue', token: 0, by: 'red' }], (c) => (c === 'blue' ? 'You' : 'Asha'))).toBe('Asha cut your token and sent it back to the yard.');
    expect(describeStep([], name)).toBe('');
  });
});
