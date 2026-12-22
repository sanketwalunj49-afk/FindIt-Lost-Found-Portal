import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export type CommunityType = 'college' | 'company' | 'public';
export type CommunityStatus = 'active' | 'suspended' | 'archived';

export interface CommunitySettings {
  expiryDays: number;
  maxPostsPerDay: number;
  maxOpenClaims: number;
  sensitiveCategories: string[];
}

export interface CommunityAttrs {
  slug: string;
  name: string;
  shortName: string;
  type: CommunityType;
  allowedDomains: string[];
  zones: string[];
  status: CommunityStatus;
  memberCount: number;
  settings: CommunitySettings;
  createdAt: Date;
  updatedAt: Date;
}

export type CommunityDocument = HydratedDocument<CommunityAttrs>;

const communitySettingsSchema = new Schema<CommunitySettings>(
  {
    expiryDays: { type: Number, default: 90, min: 1, max: 365 },
    maxPostsPerDay: { type: Number, default: 10, min: 1, max: 100 },
    maxOpenClaims: { type: Number, default: 5, min: 1, max: 50 },
    sensitiveCategories: {
      type: [String],
      default: ['ID Cards & Badges', 'Keys & Fobs', 'Wallets & Payment Cards'],
    },
  },
  { _id: false }
);

const communitySchema = new Schema<CommunityAttrs>(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    shortName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    type: {
      type: String,
      enum: ['college', 'company', 'public'],
      required: true,
    },
    allowedDomains: {
      type: [String],
      default: [],
    },
    zones: {
      type: [String],
      default: ['Main Campus'],
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'archived'],
      default: 'active',
      index: true,
    },
    memberCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    settings: {
      type: communitySettingsSchema,
      default: () => ({}),
    },
  },
  {
    collection: 'communities',
    timestamps: true,
    versionKey: false,
  }
);

export const CommunityModel: Model<CommunityAttrs> =
  (mongoose.models.Community as Model<CommunityAttrs>) ||
  mongoose.model<CommunityAttrs>('Community', communitySchema);

export interface AllowedDomainAttrs {
  domain: string;
  communityId: Types.ObjectId;
  createdAt: Date;
}

export type AllowedDomainDocument = HydratedDocument<AllowedDomainAttrs>;

const allowedDomainSchema = new Schema<AllowedDomainAttrs>(
  {
    domain: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    createdAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    collection: 'allowed_domains',
    timestamps: false,
    versionKey: false,
  }
);

export const AllowedDomainModel: Model<AllowedDomainAttrs> =
  (mongoose.models.AllowedDomain as Model<AllowedDomainAttrs>) ||
  mongoose.model<AllowedDomainAttrs>('AllowedDomain', allowedDomainSchema);
