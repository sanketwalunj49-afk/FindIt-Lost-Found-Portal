import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export type ModerationTargetType = 'item' | 'claim' | 'message' | 'user';
export type ModerationCaseStatus = 'Open' | 'In Review' | 'Actioned' | 'Dismissed';

export interface ModerationCaseAttrs {
  communityId: Types.ObjectId;
  targetType: ModerationTargetType;
  targetId: string;
  targetTitle: string;
  reporterId: Types.ObjectId;
  reporterDisplayName: string;
  reason: string;
  status: ModerationCaseStatus;
  resolutionNote: string | null;
  resolvedBy: Types.ObjectId | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ModerationCaseDocument = HydratedDocument<ModerationCaseAttrs>;

const moderationCaseSchema = new Schema<ModerationCaseAttrs>(
  {
    communityId: { type: Schema.Types.ObjectId, ref: 'Community', required: true, index: true },
    targetType: { type: String, enum: ['item', 'claim', 'message', 'user'], required: true },
    targetId: { type: String, required: true, trim: true },
    targetTitle: { type: String, required: true, trim: true, maxlength: 200 },
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reporterDisplayName: { type: String, required: true, trim: true },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ['Open', 'In Review', 'Actioned', 'Dismissed'],
      default: 'Open',
      index: true,
    },
    resolutionNote: { type: String, default: null, trim: true, maxlength: 500 },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
  },
  { collection: 'moderation_cases', timestamps: true, versionKey: false }
);

moderationCaseSchema.index({ communityId: 1, status: 1, createdAt: 1 });
moderationCaseSchema.index({ reporterId: 1, targetType: 1, targetId: 1 }, { unique: true });

export const ModerationCaseModel: Model<ModerationCaseAttrs> =
  (mongoose.models.ModerationCase as Model<ModerationCaseAttrs>) ||
  mongoose.model<ModerationCaseAttrs>('ModerationCase', moderationCaseSchema);
