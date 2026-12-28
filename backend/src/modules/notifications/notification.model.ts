import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export type NotificationCategory = 'matches' | 'claims' | 'messages' | 'status' | 'moderation';

export interface NotificationAttrs {
  communityId: Types.ObjectId;
  userId: Types.ObjectId;
  category: NotificationCategory;
  title: string;
  body: string;
  itemId: Types.ObjectId | null;
  claimId: Types.ObjectId | null;
  threadId: Types.ObjectId | null;
  read: boolean;
  dedupeKey: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NotificationDocument = HydratedDocument<NotificationAttrs>;

const notificationSchema = new Schema<NotificationAttrs>(
  {
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: ['matches', 'claims', 'messages', 'status', 'moderation'],
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, required: true, trim: true, maxlength: 500 },
    itemId: { type: Schema.Types.ObjectId, ref: 'Item', default: null },
    claimId: { type: Schema.Types.ObjectId, ref: 'Claim', default: null },
    threadId: { type: Schema.Types.ObjectId, ref: 'MessageThread', default: null },
    read: { type: Boolean, default: false },
    dedupeKey: { type: String, default: null, trim: true, maxlength: 160 },
  },
  {
    collection: 'notifications',
    timestamps: true,
    versionKey: false,
  }
);

notificationSchema.index({ communityId: 1, userId: 1, read: 1, createdAt: -1 });
notificationSchema.index(
  { userId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } }
);
// Prune notifications after 90 days (PRD §14)
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const NotificationModel: Model<NotificationAttrs> =
  (mongoose.models.Notification as Model<NotificationAttrs>) ||
  mongoose.model<NotificationAttrs>('Notification', notificationSchema);
