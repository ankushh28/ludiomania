import { Schema, model } from 'mongoose';

/** Append-only record of every moderation or admin action. */
const adminLogSchema = new Schema(
  {
    admin: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, required: true, maxlength: 40 },
    target: { type: Schema.Types.ObjectId, ref: 'User' },
    details: { type: String, maxlength: 500, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
adminLogSchema.index({ createdAt: -1 });
adminLogSchema.index({ target: 1, createdAt: -1 });

export const AdminLog = model('AdminLog', adminLogSchema);

export const logAdmin = (admin: unknown, action: string, target?: unknown, details = '') =>
  AdminLog.create({ admin, action, target, details: details.slice(0, 500) });
