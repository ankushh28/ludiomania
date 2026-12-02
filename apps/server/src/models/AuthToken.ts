import { Schema, model } from 'mongoose';

/**
 * One-time links sent by email (password reset, email confirmation). Only a hash of the secret is stored, so a database
 * leak does not hand out working links. MongoDB removes expired rows by itself (TTL index).
 */
const authTokenSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  kind: { type: String, enum: ['reset', 'verify'], required: true },
  hash: { type: String, required: true, unique: true },
  /** The address a `verify` link confirms. */
  email: { type: String },
  expiresAt: { type: Date, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthToken = model('AuthToken', authTokenSchema);
