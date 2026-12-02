import { Schema, model } from 'mongoose';

/** A player's uploaded profile picture (already shrunk by the browser, so only a few kilobytes). One per player. */
const avatarImageSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  contentType: { type: String, enum: ['image/png', 'image/jpeg', 'image/webp'], required: true },
  data: { type: Buffer, required: true },
}, { timestamps: true });

export const AvatarImage = model('AvatarImage', avatarImageSchema);
