import { Schema, model, Types } from 'mongoose';

/** One directed row per relationship: pending/accepted (requester -> recipient) or blocked (blocker = requester). */
const friendshipSchema = new Schema(
  {
    requester: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['pending', 'accepted', 'blocked'], required: true },
  },
  { timestamps: true },
);
friendshipSchema.index({ requester: 1, recipient: 1 }, { unique: true });
friendshipSchema.index({ recipient: 1, status: 1 });
friendshipSchema.index({ requester: 1, status: 1 });

export const Friendship = model('Friendship', friendshipSchema);
export type Id = Types.ObjectId | string;
