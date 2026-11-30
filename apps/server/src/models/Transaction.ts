import { Schema, model } from 'mongoose';

/** Append-only ledger of every coin/diamond movement for auditing. */
const transactionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: ['purchase', 'spin', 'mission', 'daily', 'match', 'admin', 'achievement', 'tournament', 'season'], required: true },
    itemId: String,
    coins: { type: Number, default: 0 },
    diamonds: { type: Number, default: 0 },
    xp: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const Transaction = model('Transaction', transactionSchema);
