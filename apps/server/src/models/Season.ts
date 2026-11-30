import { Schema, model } from 'mongoose';

const seasonSchema = new Schema(
  {
    number: { type: Number, required: true, unique: true },
    name: { type: String, required: true, maxlength: 60, trim: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
  },
  { timestamps: true },
);
seasonSchema.index({ startsAt: 1, endsAt: 1 });

export const Season = model('Season', seasonSchema);
