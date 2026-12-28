import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export interface MessageThreadAttrs {
  communityId: Types.ObjectId;
  itemId: Types.ObjectId;
  itemCode: string;
  itemTitle: string;
  claimId: Types.ObjectId;
  finderId: Types.ObjectId;
  finderDisplayName: string;
  claimantId: Types.ObjectId;
  claimantDisplayName: string;
  adminEscalated: boolean;
  closed: boolean;
  lastMessageAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type MessageThreadDocument = HydratedDocument<MessageThreadAttrs>;

const messageThreadSchema = new Schema<MessageThreadAttrs>(
  {
    communityId: { type: Schema.Types.ObjectId, ref: 'Community', required: true, index: true },
    itemId: { type: Schema.Types.ObjectId, ref: 'Item', required: true },
    itemCode: { type: String, required: true, trim: true },
    itemTitle: { type: String, required: true, trim: true },
    claimId: { type: Schema.Types.ObjectId, ref: 'Claim', required: true, unique: true },
    finderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    finderDisplayName: { type: String, required: true, trim: true },
    claimantId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    claimantDisplayName: { type: String, required: true, trim: true },
    adminEscalated: { type: Boolean, default: false },
    closed: { type: Boolean, default: false },
    lastMessageAt: { type: Date, default: () => new Date() },
  },
  { collection: 'message_threads', timestamps: true, versionKey: false }
);

messageThreadSchema.index({ communityId: 1, lastMessageAt: -1 });

export const MessageThreadModel: Model<MessageThreadAttrs> =
  (mongoose.models.MessageThread as Model<MessageThreadAttrs>) ||
  mongoose.model<MessageThreadAttrs>('MessageThread', messageThreadSchema);

export interface ChatMessageAttrs {
  communityId: Types.ObjectId;
  threadId: Types.ObjectId;
  senderId: Types.ObjectId;
  senderDisplayName: string;
  text: string;
  flaggedPattern: 'phone' | 'link' | null;
  reported: boolean;
  createdAt: Date;
}

export type ChatMessageDocument = HydratedDocument<ChatMessageAttrs>;

const chatMessageSchema = new Schema<ChatMessageAttrs>(
  {
    communityId: { type: Schema.Types.ObjectId, ref: 'Community', required: true, index: true },
    threadId: { type: Schema.Types.ObjectId, ref: 'MessageThread', required: true, index: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderDisplayName: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    flaggedPattern: { type: String, enum: ['phone', 'link', null], default: null },
    reported: { type: Boolean, default: false },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: 'messages', timestamps: false, versionKey: false }
);

chatMessageSchema.index({ threadId: 1, createdAt: 1 });

export const ChatMessageModel: Model<ChatMessageAttrs> =
  (mongoose.models.ChatMessage as Model<ChatMessageAttrs>) ||
  mongoose.model<ChatMessageAttrs>('ChatMessage', chatMessageSchema);
