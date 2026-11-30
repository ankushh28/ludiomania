import { Schema, model } from 'mongoose';

export const REPORT_REASONS = ['cheating', 'abusive-chat', 'offensive-name', 'spam', 'afk', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

const reportSchema = new Schema(
  {
    reporter: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    target: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, maxlength: 500, default: '' },
    roomCode: { type: String, maxlength: 8 },
    status: { type: String, enum: ['open', 'actioned', 'dismissed'], default: 'open' },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resolutionNote: { type: String, maxlength: 500 },
    resolvedAt: Date,
  },
  { timestamps: true },
);
reportSchema.index({ reporter: 1, target: 1, createdAt: -1 });
reportSchema.index({ reporter: 1, createdAt: -1 });
reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ target: 1, status: 1 });

export const Report = model('Report', reportSchema);
