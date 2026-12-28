import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import type { SupportedImageMime } from './media-sanitizer.js';

export interface ItemMediaAttrs {
  communityId: Types.ObjectId;
  uploaderId: Types.ObjectId;
  itemId: Types.ObjectId | null;
  mimeType: SupportedImageMime;
  data: Buffer;
  originalSizeBytes: number;
  sanitizedSizeBytes: number;
  bytesRemoved: number;
  exifStripped: boolean;
  removed: boolean;
  removedReason: string | null;
  removedBy: Types.ObjectId | null;
  removedAt: Date | null;
  flaggedBy: Types.ObjectId[];
  flagCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export type ItemMediaDocument = HydratedDocument<ItemMediaAttrs>;

const itemMediaSchema = new Schema<ItemMediaAttrs>(
  {
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    uploaderId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    itemId: {
      type: Schema.Types.ObjectId,
      ref: 'Item',
      default: null,
      index: true,
    },
    mimeType: {
      type: String,
      enum: ['image/jpeg', 'image/png', 'image/webp'],
      required: true,
    },
    data: {
      type: Buffer,
      default: () => Buffer.alloc(0),
      select: false,
    },
    originalSizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    sanitizedSizeBytes: {
      type: Number,
      required: true,
      min: 0,
    },
    bytesRemoved: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    exifStripped: {
      type: Boolean,
      required: true,
      default: true,
    },
    removed: {
      type: Boolean,
      default: false,
    },
    removedReason: {
      type: String,
      default: null,
      maxlength: 300,
    },
    removedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    removedAt: {
      type: Date,
      default: null,
    },
    flaggedBy: {
      type: [Schema.Types.ObjectId],
      default: [],
    },
    flagCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    collection: 'item_media',
    timestamps: true,
    versionKey: false,
  }
);

itemMediaSchema.index({ communityId: 1, itemId: 1 });

export const ItemMediaModel: Model<ItemMediaAttrs> =
  (mongoose.models.ItemMedia as Model<ItemMediaAttrs>) ||
  mongoose.model<ItemMediaAttrs>('ItemMedia', itemMediaSchema);
