import { Schema, model } from 'mongoose';

const tournamentSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 60, trim: true },
    size: { type: Number, enum: [4, 8, 16], required: true },
    entryFee: { type: Number, min: 0, max: 100_000, default: 0 },
    status: { type: String, enum: ['registration', 'running', 'finished', 'cancelled'], default: 'registration' },
    startsAt: { type: Date, required: true },
    players: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    /** Bracket from @ludo/shared (rounds of matches). Only mutated under a per-tournament lock. */
    bracket: { type: Schema.Types.Mixed },
    results: {
      first: String,
      second: String,
      third: { type: [String], default: undefined },
      payouts: { type: Map, of: Number },
    },
    /** Users whose prize was already credited; claimed atomically before crediting so nobody is paid twice. */
    paidTo: { type: [String], default: [] },
    /** Users whose entry fee was already refunded (cancellation). */
    refunded: { type: [String], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
tournamentSchema.index({ status: 1, startsAt: 1 });

export const Tournament = model('Tournament', tournamentSchema);
export type TournamentDoc = InstanceType<typeof Tournament>;
