import mongoose from 'mongoose';
import {
  AchievementDef, dayKey, evaluateAchievements, MIN_MOVES_FOR_PROGRESS, seasonXpForGame,
} from '@ludo/shared';
import { logger } from './lib/logger';
import { notify } from './lib/presence';
import { awardSeasonXp } from './lib/season';
import { Match } from './models/Match';
import { Transaction } from './models/Transaction';
import { User } from './models/User';
import type { FinishedGame } from './rooms';

type Player = FinishedGame['players'][number];

/** Mongo aggregation expression: counters.<field> (missing -> 0) plus `add`. */
const plus = (field: string, add: unknown) => ({ $add: [{ $ifNull: [`$counters.${field}`, 0] }, add] });

/** Updates lifetime counters in one atomic pipeline update, mirroring `applyGameToCounters`. */
async function updateCounters(p: Player, won: boolean) {
  const streak = won ? plus('winStreak', 1) : 0;
  await User.updateOne({ _id: p.userId }, [
    {
      $set: {
        'counters.played': plus('played', 1),
        'counters.won': plus('won', won ? 1 : 0),
        'counters.cuts': plus('cuts', p.stats.cuts),
        'counters.home': plus('home', p.stats.home),
        'counters.sixes': plus('sixes', p.stats.sixes),
        'counters.winStreak': streak,
        'counters.bestWinStreak': { $max: [{ $ifNull: ['$counters.bestWinStreak', 0] }, streak] },
        'counters.flawless': plus('flawless', won && p.stats.timesCut === 0 ? 1 : 0),
      },
    },
  ]);
}

/** Unlocks newly completed achievements. Each unlock is claimed atomically so rewards are paid exactly once. */
async function unlockAchievements(userId: string) {
  const user = await User.findById(userId).select('counters achievements').lean();
  if (!user) return;
  const done = evaluateAchievements(user.counters ?? {}, (user.achievements ?? []).map((a) => a.id ?? ''));
  for (const def of done) {
    const claimed = await User.updateOne(
      { _id: userId, 'achievements.id': { $ne: def.id } },
      {
        $push: { achievements: { id: def.id, at: new Date() } },
        $inc: { coins: def.reward.coins ?? 0, diamonds: def.reward.diamonds ?? 0, xp: def.reward.xp ?? 0 },
      },
    );
    if (claimed.modifiedCount === 0) continue;
    await Transaction.create({ user: userId, kind: 'achievement', itemId: def.id, coins: def.reward.coins ?? 0, diamonds: def.reward.diamonds ?? 0, xp: def.reward.xp ?? 0 });
    announce(userId, def);
  }
}

const announce = (userId: string, d: AchievementDef) =>
  notify.toUser(userId, 'achievement:unlocked', { id: d.id, title: d.title, icon: d.icon, reward: d.reward });

/** Persists a finished game and pays out coins / XP / stats / missions / achievements to human players. */
export async function recordResult(g: FinishedGame): Promise<void> {
  await Match.create({
    code: g.code, mode: g.mode, players: g.players.map(({ stats: _s, ...p }) => p), moves: g.moves,
    startedAt: new Date(g.startedAt), endedAt: new Date(),
  });
  const n = g.players.length;
  const today = dayKey();
  const counts = g.moves >= MIN_MOVES_FOR_PROGRESS;
  const results = await Promise.allSettled(
    g.players
      .filter((p) => !p.isBot && mongoose.isValidObjectId(p.userId))
      .map(async (p) => {
        const won = p.rank === 1;
        const coins = won ? 50 * n : p.rank === 2 && n > 2 ? 20 : 5;
        const xp = won ? 40 : 15;
        // Daily missions roll over when the UTC day changes.
        await User.updateOne({ _id: p.userId, 'missions.day': { $ne: today } }, { $set: { missions: { day: today, played: 0, won: 0, claimed: [] } } });
        await User.updateOne({ _id: p.userId }, {
          $inc: { coins, xp, 'stats.played': 1, 'stats.won': won ? 1 : 0, 'missions.played': 1, 'missions.won': won ? 1 : 0 },
        });
        await Transaction.create({ user: p.userId, kind: 'match', itemId: g.code, coins, xp });
        await awardSeasonXp(p.userId, seasonXpForGame(won));
        if (counts) {
          await updateCounters(p, won);
          await unlockAchievements(p.userId);
        }
      }),
  );
  for (const r of results) if (r.status === 'rejected') logger.error({ err: r.reason }, 'failed to settle a player result');
}
