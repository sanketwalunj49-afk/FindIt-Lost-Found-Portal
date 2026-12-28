import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import { ITEM_CATEGORIES, type ItemCategory, type ItemType } from '../items/item.model.js';

export interface SavedSearchAttrs {
  communityId: Types.ObjectId;
  userId: Types.ObjectId;
  query: string;
  typeFilter: 'all' | ItemType;
  categoryFilter: 'all' | ItemCategory;
  createdAt: Date;
}

export type SavedSearchDocument = HydratedDocument<SavedSearchAttrs>;

const savedSearchSchema = new Schema<SavedSearchAttrs>(
  {
    communityId: { type: Schema.Types.ObjectId, ref: 'Community', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    query: { type: String, default: '', trim: true, maxlength: 100 },
    typeFilter: { type: String, enum: ['all', 'lost', 'found'], default: 'all' },
    categoryFilter: { type: String, enum: ['all', ...ITEM_CATEGORIES], default: 'all' },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: 'saved_searches', timestamps: false, versionKey: false }
);

savedSearchSchema.index({ communityId: 1, userId: 1, createdAt: -1 });

export const SavedSearchModel: Model<SavedSearchAttrs> =
  (mongoose.models.SavedSearch as Model<SavedSearchAttrs>) ||
  mongoose.model<SavedSearchAttrs>('SavedSearch', savedSearchSchema);

export interface DismissedMatchAttrs {
  communityId: Types.ObjectId;
  userId: Types.ObjectId;
  lostItemId: Types.ObjectId;
  foundItemId: Types.ObjectId;
  createdAt: Date;
}

const dismissedMatchSchema = new Schema<DismissedMatchAttrs>(
  {
    communityId: { type: Schema.Types.ObjectId, ref: 'Community', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    lostItemId: { type: Schema.Types.ObjectId, ref: 'Item', required: true },
    foundItemId: { type: Schema.Types.ObjectId, ref: 'Item', required: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: 'matches_dismissed', timestamps: false, versionKey: false }
);

dismissedMatchSchema.index(
  { userId: 1, lostItemId: 1, foundItemId: 1 },
  { unique: true }
);

export const DismissedMatchModel: Model<DismissedMatchAttrs> =
  (mongoose.models.DismissedMatch as Model<DismissedMatchAttrs>) ||
  mongoose.model<DismissedMatchAttrs>('DismissedMatch', dismissedMatchSchema);
