import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import type { UserRole } from '../../common/types/api.js';

export type UserStatus = 'pending' | 'active' | 'suspended';

export interface NotificationPreferences {
  inAppMatches: boolean;
  inAppClaims: boolean;
  inAppMessages: boolean;
  emailMatches: boolean;
  emailClaims: boolean;
  emailMessages: boolean;
  dailyDigest: boolean;
}

export interface ConsentRecord {
  version: string;
  acceptedAt: Date;
}

export interface UserAttrs {
  displayName: string;
  email: string;
  secondaryCommunityEmails: string[];
  passwordHash: string;
  role: UserRole;
  activeCommunityId: Types.ObjectId;
  status: UserStatus;
  trustScore: number;
  initials: string;
  titleOrUnit: string;
  phoneNumber?: string | null;
  avatarDataUrl: string | null;
  notificationPrefs: NotificationPreferences;
  blockedUserIds: Types.ObjectId[];
  consentVersion: string;
  consentTimestamp: Date;
  consentHistory: ConsentRecord[];
  deletionRequestedAt: Date | null;
  deletionScheduledFor: Date | null;
  deletionReason: string | null;
  emailVerifiedAt: Date | null;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  mustChangePassword: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<UserAttrs>;

const consentRecordSchema = new Schema<ConsentRecord>(
  {
    version: { type: String, required: true, trim: true },
    acceptedAt: { type: Date, required: true },
  },
  { _id: false }
);

const notificationPrefsSchema = new Schema<NotificationPreferences>(
  {
    inAppMatches: { type: Boolean, default: true },
    inAppClaims: { type: Boolean, default: true },
    inAppMessages: { type: Boolean, default: true },
    emailMatches: { type: Boolean, default: true },
    emailClaims: { type: Boolean, default: true },
    emailMessages: { type: Boolean, default: true },
    dailyDigest: { type: Boolean, default: false },
  },
  { _id: false }
);

const userSchema = new Schema<UserAttrs>(
  {
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 50,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    secondaryCommunityEmails: {
      type: [String],
      default: [],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['member', 'admin', 'super_admin'],
      default: 'member',
    },
    activeCommunityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'active', 'suspended'],
      default: 'pending',
      index: true,
    },
    trustScore: {
      type: Number,
      default: 80,
      min: 0,
      max: 100,
    },
    initials: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4,
    },
    titleOrUnit: {
      type: String,
      default: 'Community Member',
      trim: true,
      maxlength: 100,
    },
    phoneNumber: {
      type: String,
      default: null,
      trim: true,
      maxlength: 20,
      select: false,
    },
    avatarDataUrl: {
      type: String,
      default: null,
    },
    notificationPrefs: {
      type: notificationPrefsSchema,
      default: () => ({}),
    },
    blockedUserIds: {
      type: [Schema.Types.ObjectId],
      default: [],
    },
    consentVersion: {
      type: String,
      required: true,
      trim: true,
    },
    consentTimestamp: {
      type: Date,
      required: true,
    },
    consentHistory: {
      type: [consentRecordSchema],
      default: [],
    },
    deletionRequestedAt: {
      type: Date,
      default: null,
      sparse: true,
      index: true,
    },
    deletionScheduledFor: {
      type: Date,
      default: null,
    },
    deletionReason: {
      type: String,
      default: null,
      maxlength: 300,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
  },
  {
    collection: 'users',
    timestamps: true,
    versionKey: false,
  }
);

export const UserModel: Model<UserAttrs> =
  (mongoose.models.User as Model<UserAttrs>) || mongoose.model<UserAttrs>('User', userSchema);
