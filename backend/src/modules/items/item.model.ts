import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export const ITEM_CATEGORIES = [
  'Electronics & Audio',
  'Laptops & Tablets',
  'ID Cards & Badges',
  'Keys & Fobs',
  'Wallets & Payment Cards',
  'Bags & Apparel',
  'Water Bottles & Gear',
  'Books & Notes',
  'Other Valuables',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export const ITEM_STATUSES = [
  'Reported',
  'Posted',
  'At Drop-off Point',
  'Claim Requested',
  'Claim Verified',
  'Handover Scheduled',
  'Awaiting Confirmation',
  'Returned',
  'Resolved',
  'Closed',
  'Under Review',
  'Expired',
  'Removed',
] as const;

export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type ItemType = 'lost' | 'found';
export type StorageMethod = 'with_finder' | 'drop_off';

export interface ItemStatusHistoryEntry {
  status: ItemStatus;
  timestamp: Date;
  actorId: Types.ObjectId | null;
  actorName: string;
  note: string;
}

export interface ItemAttrs {
  communityId: Types.ObjectId;
  code: string;
  type: ItemType;
  title: string;
  category: ItemCategory;
  isSensitive: boolean;
  sensitiveAcknowledged: boolean;
  publicDescription: string;
  /** Stored with select: false — NEVER returned in public/non-owner/non-admin APIs (FR-FOUND-02). */
  privateIdentifyingDetail: string | null;
  verificationQuestion: string | null;
  dateOccurred: Date;
  locationZone: string;
  approxCoords: { lat: number; lng: number } | null;
  storageMethod: StorageMethod | null;
  dropOffPointId: Types.ObjectId | null;
  custodianId: Types.ObjectId | null;
  custodianName: string | null;
  custodyConfirmedAt: Date | null;
  mediaIds: Types.ObjectId[];
  exifStripped: boolean;
  reporterId: Types.ObjectId;
  reporterDisplayName: string;
  status: ItemStatus;
  adminVerified: boolean;
  estimatedValue: string | null;
  flagCount: number;
  flaggedBy: Types.ObjectId[];
  hiddenReason: string | null;
  renewCount: number;
  version: number;
  idempotencyKey: string | null;
  statusHistory: ItemStatusHistoryEntry[];
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type ItemDocument = HydratedDocument<ItemAttrs>;

const statusHistorySchema = new Schema<ItemStatusHistoryEntry>(
  {
    status: { type: String, enum: ITEM_STATUSES, required: true },
    timestamp: { type: Date, required: true, default: () => new Date() },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, required: true, trim: true },
    note: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { _id: false }
);

const approxCoordsSchema = new Schema<{ lat: number; lng: number }>(
  {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
  },
  { _id: false }
);

const itemSchema = new Schema<ItemAttrs>(
  {
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ['lost', 'found'],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 120,
    },
    category: {
      type: String,
      enum: ITEM_CATEGORIES,
      required: true,
    },
    isSensitive: {
      type: Boolean,
      default: false,
    },
    sensitiveAcknowledged: {
      type: Boolean,
      default: false,
    },
    publicDescription: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 2000,
    },
    privateIdentifyingDetail: {
      type: String,
      default: null,
      trim: true,
      maxlength: 1000,
      select: false,
    },
    verificationQuestion: {
      type: String,
      default: null,
      trim: true,
      maxlength: 300,
    },
    dateOccurred: {
      type: Date,
      required: true,
    },
    locationZone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    approxCoords: {
      type: approxCoordsSchema,
      default: null,
    },
    storageMethod: {
      type: String,
      enum: ['with_finder', 'drop_off'],
      default: null,
    },
    dropOffPointId: {
      type: Schema.Types.ObjectId,
      ref: 'DropOffPoint',
      default: null,
    },
    custodianId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    custodianName: {
      type: String,
      default: null,
      trim: true,
    },
    custodyConfirmedAt: {
      type: Date,
      default: null,
    },
    mediaIds: {
      type: [Schema.Types.ObjectId],
      default: [],
    },
    exifStripped: {
      type: Boolean,
      default: true,
    },
    reporterId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reporterDisplayName: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ITEM_STATUSES,
      required: true,
      index: true,
    },
    adminVerified: {
      type: Boolean,
      default: false,
    },
    estimatedValue: {
      type: String,
      default: null,
      trim: true,
      maxlength: 60,
    },
    flagCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    flaggedBy: {
      type: [Schema.Types.ObjectId],
      default: [],
    },
    hiddenReason: {
      type: String,
      default: null,
      trim: true,
      maxlength: 300,
    },
    renewCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    version: {
      type: Number,
      default: 1,
      min: 1,
    },
    idempotencyKey: {
      type: String,
      default: null,
      trim: true,
      maxlength: 128,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'items',
    timestamps: true,
    versionKey: false,
  }
);

itemSchema.index({ communityId: 1, status: 1, updatedAt: -1 });
itemSchema.index({ communityId: 1, type: 1, category: 1, status: 1 });
itemSchema.index({ communityId: 1, reporterId: 1, createdAt: -1 });
itemSchema.index(
  { communityId: 1, reporterId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  }
);

export const ItemModel: Model<ItemAttrs> =
  (mongoose.models.Item as Model<ItemAttrs>) || mongoose.model<ItemAttrs>('Item', itemSchema);
