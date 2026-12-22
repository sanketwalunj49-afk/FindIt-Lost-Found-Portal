import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import type { UserRole } from '../../common/types/api.js';

export interface AuditEventAttrs {
  communityId: Types.ObjectId | null;
  actorId: Types.ObjectId | null;
  actorName: string;
  actorRole: UserRole | 'system';
  action: string;
  targetEntity: string;
  targetId: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string;
  details: string;
  ipAddress?: string;
  userAgent?: string;
  deviceClass?: 'mobile' | 'tablet' | 'desktop' | 'api' | 'unknown';
  timestamp: Date;
}

export type AuditEventDocument = HydratedDocument<AuditEventAttrs>;

const auditEventSchema = new Schema<AuditEventAttrs>(
  {
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      default: null,
      index: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
    },
    actorRole: {
      type: String,
      enum: ['member', 'admin', 'super_admin', 'system'],
      required: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    targetEntity: {
      type: String,
      required: true,
      trim: true,
    },
    targetId: {
      type: String,
      required: true,
      trim: true,
    },
    previousValue: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
    newValue: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
    reason: {
      type: String,
      default: undefined,
    },
    details: {
      type: String,
      required: true,
    },
    ipAddress: {
      type: String,
      default: undefined,
    },
    userAgent: {
      type: String,
      default: undefined,
    },
    deviceClass: {
      type: String,
      enum: ['mobile', 'tablet', 'desktop', 'api', 'unknown'],
      default: 'unknown',
    },
    timestamp: {
      type: Date,
      default: () => new Date(),
      immutable: true,
    },
  },
  {
    collection: 'audit_events',
    timestamps: false,
    versionKey: false,
  }
);

auditEventSchema.index({ communityId: 1, timestamp: -1 });
auditEventSchema.index({ action: 1, timestamp: -1 });

// Enforce append-only semantics at the Mongoose middleware level
auditEventSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany'],
  function () {
    throw new Error('Audit events are append-only and cannot be modified or deleted.');
  }
);

export const AuditEventModel: Model<AuditEventAttrs> =
  (mongoose.models.AuditEvent as Model<AuditEventAttrs>) ||
  mongoose.model<AuditEventAttrs>('AuditEvent', auditEventSchema);
