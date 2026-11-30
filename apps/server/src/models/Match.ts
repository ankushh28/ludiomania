import { Schema, model } from 'mongoose';

const matchSchema = new Schema(
  {
    code: { type: String, required: true },
    mode: { type: String, required: true },
    players: [
      {
        userId: String,
        name: String,
        color: String,
        isBot: Boolean,
        rank: Number,
      },
    ],
    moves: { type: Number, default: 0 },
    startedAt: Date,
    endedAt: Date,
  },
  { timestamps: true },
);
matchSchema.index({ 'players.userId': 1, endedAt: -1 });

export const Match = model('Match', matchSchema);
