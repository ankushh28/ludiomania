import { Schema, model } from 'mongoose';

/** A message every player sees in the lobby between `startsAt` and `endsAt` (news, events, maintenance). */
const announcementSchema = new Schema({
  title: { type: String, required: true, maxlength: 80, trim: true },
  body: { type: String, required: true, maxlength: 400, trim: true },
  kind: { type: String, enum: ['info', 'event', 'warning'], default: 'info' },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
announcementSchema.index({ startsAt: 1, endsAt: 1 });
export const Announcement = model('Announcement', announcementSchema);

/** An admin's change to one built-in store item (see `withOverride` in the shared package). One row per item. */
const catalogOverrideSchema = new Schema({
  itemId: { type: String, required: true, unique: true },
  price: { type: Number, min: 1 },
  disabled: { type: Boolean },
  availableUntil: { type: String },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
export const CatalogOverrideModel = model('CatalogOverride', catalogOverrideSchema);

/** A saved tournament set-up an admin can launch with one click. */
const tournamentTemplateSchema = new Schema({
  name: { type: String, required: true, maxlength: 60, trim: true },
  size: { type: Number, enum: [4, 8, 16], required: true },
  entryFee: { type: Number, min: 0, max: 100_000, default: 0 },
  /** How long after launching the tournament starts (registration window). */
  startsInMinutes: { type: Number, min: 2, max: 10_080, required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
export const TournamentTemplate = model('TournamentTemplate', tournamentTemplateSchema);

/** One row per player per UTC day they were active: the basis for daily-active-user and retention numbers. */
const activitySchema = new Schema({
  day: { type: String, required: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
});
activitySchema.index({ day: 1, user: 1 }, { unique: true });
activitySchema.index({ user: 1 });
export const Activity = model('Activity', activitySchema);
