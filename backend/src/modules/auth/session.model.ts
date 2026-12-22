import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export interface SessionAttrs {
  userId: Types.ObjectId;
  activeCommunityId: Types.ObjectId;
  refreshTokenHash: string;
  previousRefreshTokenHash: string | null;
  userAgent: string;
  ipAddress: string;
  lastActivityAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type SessionDocument = HydratedDocument<SessionAttrs>;

const sessionSchema = new Schema<SessionAttrs>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    activeCommunityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
    },
    refreshTokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    previousRefreshTokenHash: {
      type: String,
      default: null,
      index: true,
    },
    userAgent: {
      type: String,
      default: 'unknown',
    },
    ipAddress: {
      type: String,
      default: 'unknown',
    },
    lastActivityAt: {
      type: Date,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      default: null,
    },
  },
  {
    collection: 'sessions',
    timestamps: true,
    versionKey: false,
  }
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ userId: 1, revokedAt: 1 });

export const SessionModel: Model<SessionAttrs> =
  (mongoose.models.Session as Model<SessionAttrs>) ||
  mongoose.model<SessionAttrs>('Session', sessionSchema);
