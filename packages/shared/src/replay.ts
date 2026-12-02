import { applyMove, applyRoll, createGame, dropPlayer, skipTurn, type Color, type GameEvent, type GameMode, type GameState } from './engine';

/**
 * One thing that happened in a game, in the order it happened. Dice are recorded as the number rolled, so a replay never needs the
 * server's random source: the same steps always rebuild the same game.
 */
export type ReplayStep =
  | { t: 'roll'; v: number }
  | { t: 'move'; k: number }
  /** A turn that timed out and was passed without a roll. */
  | { t: 'skip' }
  /** A player left the game. */
  | { t: 'drop'; c: Color };

export interface ReplayData {
  mode: GameMode;
  /** Seats in turn order. */
  players: { userId: string; name: string; isBot: boolean }[];
  steps: ReplayStep[];
}

export interface ReplayFrame {
  /** The game after this step (frame 0 is the starting position). */
  state: GameState;
  /** What the step did: rolls, moves, captures, and so on (empty for frame 0). */
  events: GameEvent[];
}

/** Which step an engine result corresponds to (what a server should append to the log after every state change). */
export function stepOf(events: readonly GameEvent[]): ReplayStep | null {
  const rolled = events.find((e) => e.type === 'rolled');
  if (rolled && rolled.type === 'rolled') return { t: 'roll', v: rolled.value };
  const moved = events.find((e) => e.type === 'moved');
  if (moved && moved.type === 'moved') return { t: 'move', k: moved.token };
  const left = events.find((e) => e.type === 'left');
  if (left && left.type === 'left') return { t: 'drop', c: left.color };
  return events.some((e) => e.type === 'skipped') ? { t: 'skip' } : null;
}

/** Plays the recorded steps through the real game rules and returns the game after every step. */
export function replayFrames(replay: ReplayData): ReplayFrame[] {
  let state = createGame(replay.players, replay.mode);
  const frames: ReplayFrame[] = [{ state, events: [] }];
  for (const step of replay.steps) {
    const res =
      step.t === 'roll' ? applyRoll(state, () => (step.v - 0.5) / 6)
        : step.t === 'move' ? applyMove(state, step.k)
          : step.t === 'drop' ? dropPlayer(state, step.c)
            : skipTurn(state);
    state = res.state;
    frames.push({ state, events: res.events });
  }
  return frames;
}

const possessive = (name: string) => (name === 'You' ? 'your' : `${name}'s`);

/** One short sentence for what a replay step did, for example "Asha rolled a 6. Her token left the yard." */
export function describeStep(events: readonly GameEvent[], nameOf: (color: Color) => string): string {
  const parts: string[] = [];
  for (const e of events) {
    switch (e.type) {
      case 'rolled': parts.push(`${nameOf(e.color)} rolled a ${e.value}.`); break;
      case 'moved': parts.push(e.from === -1 ? `${nameOf(e.color)} brought a token out.` : `${nameOf(e.color)} moved a token ${e.to - e.from} ${e.to - e.from === 1 ? 'square' : 'squares'}.`); break;
      case 'cut': parts.push(`${nameOf(e.by)} cut ${possessive(nameOf(e.color))} token and sent it back to the yard.`); break;
      case 'finishedToken': parts.push(`${nameOf(e.color)} got a token home.`); break;
      case 'skipped': parts.push(e.reason === 'three-sixes' ? `${nameOf(e.color)} rolled three sixes and loses the turn.` : e.reason === 'timeout' ? `${nameOf(e.color)} ran out of time.` : `${nameOf(e.color)} has no move.`); break;
      case 'left': parts.push(`${nameOf(e.color)} left the game.`); break;
      case 'ranked': parts.push(`${nameOf(e.color)} finished in place ${e.rank}.`); break;
      case 'gameOver': parts.push('Game over.'); break;
      default: break;
    }
  }
  return parts.join(' ');
}
