import { Schema, model, InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 24, trim: true },
    email: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
    passwordHash: { type: String, select: false },
    provider: { type: String, enum: ['guest', 'email', 'google', 'apple'], required: true },
    providerId: { type: String },
    avatar: { type: String, default: 'avatar-1' },
    coins: { type: Number, default: 1000, min: 0 },
    diamonds: { type: Number, default: 10, min: 0 },
    xp: { type: Number, default: 0, min: 0 },
    stats: {
      played: { type: Number, default: 0 },
      won: { type: Number, default: 0 },
    },
    dailyStreak: { type: Number, default: 0 },
    lastDailyAt: { type: Date },
    inventory: { type: [String], default: [] },
    equipped: {
      boardTheme: { type: String, default: 'theme-classic' },
      diceSkin: { type: String, default: 'dice-classic' },
      tokenSkin: { type: String, default: 'token-orb' },
      frame: { type: String, default: 'frame-none' },
    },
    lastSpinAt: { type: Date },
    counters: {
      played: { type: Number, default: 0 },
      won: { type: Number, default: 0 },
      cuts: { type: Number, default: 0 },
      home: { type: Number, default: 0 },
      sixes: { type: Number, default: 0 },
      winStreak: { type: Number, default: 0 },
      bestWinStreak: { type: Number, default: 0 },
      flawless: { type: Number, default: 0 },
    },
    achievements: { type: [new Schema({ id: String, at: Date }, { _id: false })], default: [] },
    missions: {
      day: { type: String, default: '' },
      played: { type: Number, default: 0 },
      won: { type: Number, default: 0 },
      claimed: { type: [String], default: [] },
    },
    sessions: { type: [String], default: [] },
    /** Display details for entries in `sessions` (the array above stays the source of truth for validity). `mfa` = signed in with a second factor. */
    sessionMeta: {
      type: [new Schema({ sid: String, createdAt: Date, ip: String, agent: String, mfa: { type: Boolean, default: false } }, { _id: false })],
      default: [],
    },
    /** Password-login brute-force protection (atomic counters, see lib/lockout.ts). */
    loginFailures: { type: Number, default: 0 },
    lockedUntil: { type: Date },
    totp: {
      secret: { type: String, select: false },
      enabled: { type: Boolean, default: false },
      /** Last accepted 30 s step, so a code cannot be replayed. */
      lastStep: { type: Number, default: 0 },
      recovery: { type: [String], default: [], select: false },
    },
    /** True once the address was confirmed by an emailed link (or came verified from Google/Apple). */
    emailVerified: { type: Boolean, default: false },
    /** Set when the player deleted their account: the row stays only as an anonymous shell for the coin ledger and match history. */
    deletedAt: { type: Date },
    banned: { type: Boolean, default: false },
    /** End of a temporary ban; empty on a permanent one. Lifted at the player's next sign-in once it has passed. */
    bannedUntil: { type: Date },
    /** UTC day (YYYY-MM-DD) of the player's latest activity, so activity is recorded once a day (see lib/analytics.ts). */
    lastActiveDay: { type: String },
    role: { type: String, enum: ['user', 'moderator', 'admin'], default: 'user' },
  },
  { timestamps: true },
);

userSchema.index({ provider: 1, providerId: 1 }, { unique: true, sparse: true });
userSchema.index({ 'stats.won': -1 });

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: import('mongoose').Types.ObjectId };
export const User = model('User', userSchema);

export const levelFromXp = (xp: number) => 1 + Math.floor(Math.sqrt(xp / 100));
