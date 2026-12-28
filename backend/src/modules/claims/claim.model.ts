import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export const CLAIM_STATUSES = [
  'Requested',
  'Needs More Proof',
  'On Hold',
  'Verified',
  'Rejected',
  'Escalated',
  'Cancelled',
  'Completed',
] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export interface ClaimAttrs {
  communityId: Types.ObjectId;
  itemId: Types.ObjectId;
  itemTitle: string;
  itemCode: string;
  finderId: Types.ObjectId;
  claimantId: Types.ObjectId;
  claimantDisplayName: string;
  /** Private verification answers — select: false (FR-CLAIM-03, FR-PRIV-01). */
  answerToQuestion: string;
  uniqueIdentifierDesc: string;
  proofMediaIds: Types.ObjectId[];
  status: ClaimStatus;
  resubmissionCount: number;
  decisionReason: string | null;
  requiresAdminApproval: boolean;
  handoverPlace: string | null;
  handoverTime: Date | null;
  finderConfirmedHandover: boolean;
  ownerConfirmedHandover: boolean;
  threadId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ClaimDocument = HydratedDocument<ClaimAttrs>;

const claimSchema = new Schema<ClaimAttrs>(
  {
    communityId: { type: Schema.Types.ObjectId, ref: 'Community', required: true, index: true },
    itemId: { type: Schema.Types.ObjectId, ref: 'Item', required: true, index: true },
    itemTitle: { type: String, required: true, trim: true },
    itemCode: { type: String, required: true, trim: true },
    finderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    claimantId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    claimantDisplayName: { type: String, required: true, trim: true },
    answerToQuestion: { type: String, required: true, trim: true, maxlength: 1000, select: false },
    uniqueIdentifierDesc: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
      select: false,
    },
    proofMediaIds: { type: [Schema.Types.ObjectId], default: [] },
    status: { type: String, enum: CLAIM_STATUSES, default: 'Requested', index: true },
    resubmissionCount: { type: Number, default: 0, min: 0 },
    decisionReason: { type: String, default: null, trim: true, maxlength: 500 },
    requiresAdminApproval: { type: Boolean, default: false },
    handoverPlace: { type: String, default: null, trim: true, maxlength: 200 },
    handoverTime: { type: Date, default: null },
    finderConfirmedHandover: { type: Boolean, default: false },
    ownerConfirmedHandover: { type: Boolean, default: false },
    threadId: { type: Schema.Types.ObjectId, ref: 'MessageThread', default: null },
  },
  { collection: 'claims', timestamps: true, versionKey: false }
);

claimSchema.index({ communityId: 1, itemId: 1, status: 1 });
claimSchema.index({ communityId: 1, claimantId: 1, status: 1 });

export const ClaimModel: Model<ClaimAttrs> =
  (mongoose.models.Claim as Model<ClaimAttrs>) || mongoose.model<ClaimAttrs>('Claim', claimSchema);
