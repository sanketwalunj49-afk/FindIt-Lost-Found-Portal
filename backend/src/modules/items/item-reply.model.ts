import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export interface ItemReplyAttrs {
  communityId: Types.ObjectId;
  itemId: Types.ObjectId;
  authorId: Types.ObjectId;
  authorDisplayName: string;
  authorIsOwner: boolean;
  message: string;
  flaggedPattern: 'phone' | 'link' | null;
  createdAt: Date;
}

export type ItemReplyDocument = HydratedDocument<ItemReplyAttrs>;

const itemReplySchema = new Schema<ItemReplyAttrs>(
  {
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    itemId: {
      type: Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
      index: true,
    },
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    authorDisplayName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    authorIsOwner: {
      type: Boolean,
      default: false,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 1000,
    },
    flaggedPattern: {
      type: String,
      enum: ['phone', 'link', null],
      default: null,
    },
    createdAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    collection: 'item_replies',
    timestamps: false,
    versionKey: false,
  }
);

itemReplySchema.index({ communityId: 1, itemId: 1, createdAt: 1 });

export const ItemReplyModel: Model<ItemReplyAttrs> =
  (mongoose.models.ItemReply as Model<ItemReplyAttrs>) ||
  mongoose.model<ItemReplyAttrs>('ItemReply', itemReplySchema);
