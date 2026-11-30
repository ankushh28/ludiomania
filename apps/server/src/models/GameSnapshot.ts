import { Schema, model } from 'mongoose';

/** Latest snapshot of every game in progress, so a restart or crashed node does not lose it. */
const gameSnapshotSchema = new Schema({
  code: { type: String, required: true, unique: true },
  /** Node that currently owns the game; changed by compare-and-set when another node adopts it. */
  owner: { type: String, required: true, index: true },
  snapshot: { type: Schema.Types.Mixed, required: true },
  updatedAt: { type: Date, default: Date.now },
});
// A game nobody has touched for a day is abandoned; let MongoDB clean it up.
gameSnapshotSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export const GameSnapshotModel = model('GameSnapshot', gameSnapshotSchema);
