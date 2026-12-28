import { Types } from 'mongoose';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import type { EmailService } from '../../common/services/email.service.js';
import { UserModel } from '../auth/user.model.js';
import {
  NotificationModel,
  type NotificationCategory,
  type NotificationDocument,
} from './notification.model.js';

export interface NotificationDTO {
  id: string;
  communityId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  itemId: string | null;
  claimId: string | null;
  threadId: string | null;
  read: boolean;
  createdAt: string;
}

export function toNotificationDTO(doc: NotificationDocument): NotificationDTO {
  return {
    id: doc._id.toString(),
    communityId: doc.communityId.toString(),
    category: doc.category,
    title: doc.title,
    body: doc.body,
    itemId: doc.itemId ? doc.itemId.toString() : null,
    claimId: doc.claimId ? doc.claimId.toString() : null,
    threadId: doc.threadId ? doc.threadId.toString() : null,
    read: doc.read,
    createdAt: doc.createdAt.toISOString(),
  };
}

export class NotificationService {
  constructor(private readonly emailService: EmailService) {}

  /**
   * Creates an in-app notification and optionally sends an email respecting
   * Module 2's User.notificationPrefs (FR-NOTIF-01/02/03). Never includes private proofs.
   */
  public async notify(input: {
    communityId: string | Types.ObjectId;
    userId: string | Types.ObjectId;
    category: NotificationCategory;
    title: string;
    body: string;
    itemId?: string | Types.ObjectId | null;
    claimId?: string | Types.ObjectId | null;
    threadId?: string | Types.ObjectId | null;
    dedupeKey?: string;
    sendEmail?: boolean;
  }): Promise<NotificationDTO | null> {
    const communityObjId =
      input.communityId instanceof Types.ObjectId
        ? input.communityId
        : assertCommunityId(input.communityId);
    const userObjId =
      input.userId instanceof Types.ObjectId ? input.userId : new Types.ObjectId(input.userId);

    if (input.dedupeKey) {
      const existing = await NotificationModel.findOne({
        userId: userObjId,
        dedupeKey: input.dedupeKey,
      });
      if (existing) return null;
    }

    const user = await UserModel.findById(userObjId).select('email notificationPrefs status').lean();
    if (!user || user.status === 'suspended') return null;

    const prefs = user.notificationPrefs;
    const allowInApp =
      input.category === 'matches'
        ? prefs.inAppMatches
        : input.category === 'claims'
          ? prefs.inAppClaims
          : input.category === 'messages'
            ? prefs.inAppMessages
            : true;

    let createdDoc: NotificationDocument | null = null;
    if (allowInApp) {
      try {
        createdDoc = await NotificationModel.create({
          communityId: communityObjId,
          userId: userObjId,
          category: input.category,
          title: input.title,
          body: input.body,
          itemId: input.itemId ? new Types.ObjectId(input.itemId) : null,
          claimId: input.claimId ? new Types.ObjectId(input.claimId) : null,
          threadId: input.threadId ? new Types.ObjectId(input.threadId) : null,
          read: false,
          dedupeKey: input.dedupeKey ?? null,
        });
      } catch (err) {
        if (err instanceof Error && 'code' in err && (err as { code?: number }).code === 11000) {
          return null;
        }
        throw err;
      }
    }

    const shouldEmail =
      input.sendEmail !== false &&
      (input.category === 'matches'
        ? prefs.emailMatches
        : input.category === 'claims'
          ? prefs.emailClaims
          : input.category === 'messages'
            ? prefs.emailMessages
            : true);

    if (shouldEmail) {
      await this.emailService.send({
        to: user.email,
        subject: `FindIt: ${input.title}`,
        text: input.body,
        category: 'security_alert',
      });
    }

    return createdDoc ? toNotificationDTO(createdDoc) : null;
  }

  public async listForUser(
    communityId: string,
    userId: string,
    limit = 50
  ): Promise<{ notifications: NotificationDTO[]; unreadCount: number }> {
    const scoped = assertCommunityId(communityId);
    const userObjId = new Types.ObjectId(userId);
    const [docs, unreadCount] = await Promise.all([
      NotificationModel.find({ communityId: scoped, userId: userObjId })
        .sort({ createdAt: -1 })
        .limit(Math.min(limit, 100)),
      NotificationModel.countDocuments({ communityId: scoped, userId: userObjId, read: false }),
    ]);

    return {
      notifications: docs.map(toNotificationDTO),
      unreadCount,
    };
  }

  public async markRead(
    communityId: string,
    userId: string,
    notificationId: string
  ): Promise<NotificationDTO | null> {
    const scoped = assertCommunityId(communityId);
    if (!Types.ObjectId.isValid(notificationId)) return null;
    const doc = await NotificationModel.findOneAndUpdate(
      { _id: new Types.ObjectId(notificationId), communityId: scoped, userId: new Types.ObjectId(userId) },
      { $set: { read: true } },
      { new: true }
    );
    return doc ? toNotificationDTO(doc) : null;
  }

  public async markAllRead(communityId: string, userId: string): Promise<number> {
    const scoped = assertCommunityId(communityId);
    const res = await NotificationModel.updateMany(
      { communityId: scoped, userId: new Types.ObjectId(userId), read: false },
      { $set: { read: true } }
    );
    return res.modifiedCount;
  }
}
