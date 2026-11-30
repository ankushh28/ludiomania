/** Pure single-elimination bracket logic. Every match is a 2-player Ludo game. */

export type MatchStatus = 'pending' | 'active' | 'done';

export interface BracketMatch {
  a: string | null;
  b: string | null;
  winner: string | null;
  status: MatchStatus;
  /** Room code while the match is being played. */
  roomCode?: string;
  /** Round-0 match where one slot was empty; resolved automatically. */
  bye?: boolean;
}

export type Bracket = BracketMatch[][];

export const TOURNAMENT_SIZES = [4, 8, 16] as const;

export function bracketSize(players: number): number {
  let size = 2;
  while (size < players) size *= 2;
  return size;
}

/** Standard seeding order, e.g. 8 -> [1,8,4,5,2,7,3,6]. Top seeds meet the lowest seeds first and receive byes. */
export function seedOrder(size: number): number[] {
  let order = [1, 2];
  while (order.length < size) {
    const next = order.length * 2 + 1;
    order = order.flatMap((s) => [s, next - s]);
  }
  return order;
}

const blank = (): BracketMatch => ({ a: null, b: null, winner: null, status: 'pending' });

/** `players` are listed in seed order (best first). Byes go to the top seeds and are resolved immediately. */
export function buildBracket(players: string[]): Bracket {
  if (players.length < 2) throw new Error('A tournament needs at least 2 players');
  if (new Set(players).size !== players.length) throw new Error('Duplicate players');
  const size = bracketSize(players.length);
  const slots = seedOrder(size).map((seed) => players[seed - 1] ?? null);

  const rounds: Bracket = [];
  for (let n = size / 2; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, blank));
  rounds[0].forEach((m, i) => { m.a = slots[i * 2]; m.b = slots[i * 2 + 1]; });

  rounds[0].forEach((m, i) => {
    if (m.a && m.b) return;
    m.bye = true;
    m.status = 'done';
    m.winner = m.a ?? m.b;
    place(rounds, 0, i, m.winner!);
  });
  return rounds;
}

function place(rounds: Bracket, round: number, index: number, winner: string) {
  const next = rounds[round + 1]?.[index >> 1];
  if (!next) return;
  if (index % 2 === 0) next.a = winner;
  else next.b = winner;
}

/** Records a result and advances the winner. Throws on invalid input. Returns a new bracket. */
export function advance(bracket: Bracket, round: number, index: number, winner: string): Bracket {
  const next = structuredClone(bracket);
  const m = next[round]?.[index];
  if (!m) throw new Error('No such match');
  if (m.status === 'done') throw new Error('Match already decided');
  if (!m.a || !m.b) throw new Error('Match is not ready');
  if (winner !== m.a && winner !== m.b) throw new Error('Winner is not in this match');
  m.winner = winner;
  m.status = 'done';
  place(next, round, index, winner);
  return next;
}

export interface MatchRef { round: number; index: number }

/** Matches with both players known that have not started. */
export function readyMatches(bracket: Bracket): MatchRef[] {
  const out: MatchRef[] = [];
  bracket.forEach((r, round) => r.forEach((m, index) => { if (m.status === 'pending' && m.a && m.b) out.push({ round, index }); }));
  return out;
}

export const champion = (bracket: Bracket): string | null => bracket[bracket.length - 1][0].winner;
export const isComplete = (bracket: Bracket): boolean => champion(bracket) !== null;

export interface Placements { first: string; second: string; third: string[] }

/** Final standings: champion, runner-up, and semifinal losers (joint third). Only valid once complete. */
export function placements(bracket: Bracket): Placements {
  const final = bracket[bracket.length - 1][0];
  if (!final.winner || !final.a || !final.b) throw new Error('Tournament not finished');
  const third: string[] = [];
  if (bracket.length >= 2) {
    for (const m of bracket[bracket.length - 2]) {
      if (m.winner && !m.bye) third.push(m.winner === m.a ? m.b! : m.a!);
    }
  }
  return { first: final.winner, second: final.winner === final.a ? final.b : final.a, third };
}

/** Prize shares by number of entrants (in percent, per placement; joint-third shares are per player). */
export function payoutShares(entrants: number): { first: number; second: number; third: number } {
  if (entrants <= 2) return { first: 100, second: 0, third: 0 };
  if (entrants === 3) return { first: 70, second: 30, third: 0 };
  return { first: 60, second: 25, third: 7.5 };
}

/** Integer payouts that always sum to exactly `pool` (rounding remainder goes to the winner). */
export function computePayouts(pool: number, entrants: number, p: Placements): Record<string, number> {
  const s = payoutShares(entrants);
  const out: Record<string, number> = {};
  const give = (id: string, amount: number) => { if (amount > 0) out[id] = (out[id] ?? 0) + amount; };
  give(p.second, Math.floor((pool * s.second) / 100));
  for (const id of p.third) give(id, Math.floor((pool * s.third) / 100));
  const paid = Object.values(out).reduce((a, b) => a + b, 0);
  give(p.first, pool - paid);
  return out;
}

export const roundName = (round: number, rounds: number): string => {
  const fromEnd = rounds - 1 - round;
  return fromEnd === 0 ? 'Final' : fromEnd === 1 ? 'Semifinals' : fromEnd === 2 ? 'Quarterfinals' : `Round ${round + 1}`;
};
