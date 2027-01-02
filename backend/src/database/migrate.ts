import mongoose from 'mongoose';
import { initLogger } from '../common/logging/logger.js';
import { loadEnv } from '../config/env.js';
import { AuditEventModel } from '../modules/audit/audit-event.model.js';
import { AuthTokenModel } from '../modules/auth/auth-token.model.js';
import { MembershipModel } from '../modules/auth/membership.model.js';
import { SessionModel } from '../modules/auth/session.model.js';
import { UserModel } from '../modules/auth/user.model.js';
import { ClaimModel } from '../modules/claims/claim.model.js';
import { AllowedDomainModel, CommunityModel } from '../modules/communities/community.model.js';
import { DismissedMatchModel, SavedSearchModel } from '../modules/discovery/discovery.model.js';
import { DropOffPointModel } from '../modules/drop-off-points/drop-off-point.model.js';
import { ItemMediaModel } from '../modules/items/item-media.model.js';
import { ItemReplyModel } from '../modules/items/item-reply.model.js';
import { ItemModel } from '../modules/items/item.model.js';
import { ChatMessageModel, MessageThreadModel } from '../modules/messaging/messaging.model.js';
import { ModerationCaseModel } from '../modules/moderation/moderation.model.js';
import { NotificationModel } from '../modules/notifications/notification.model.js';
import { connectDatabase, disconnectDatabase } from './mongo.js';

export interface DatabaseMigration {
  id: string;
  description: string;
  up: (db: mongoose.mongo.Db) => Promise<void>;
}

const migrations: DatabaseMigration[] = [
  {
    id: '001_module1_identity_community_indexes',
    description:
      'Ensure indexes for communities, allowed_domains, users, memberships, sessions, auth_tokens, and audit_events',
    up: async () => {
      await Promise.all([
        CommunityModel.syncIndexes(),
        AllowedDomainModel.syncIndexes(),
        UserModel.syncIndexes(),
        MembershipModel.syncIndexes(),
        SessionModel.syncIndexes(),
        AuthTokenModel.syncIndexes(),
        AuditEventModel.syncIndexes(),
      ]);
    },
  },
  {
    id: '002_module2_user_profile_privacy_indexes',
    description:
      'Sync Module 2 user profile/deletion indexes and backfill consentHistory from existing consent fields',
    up: async (db) => {
      await UserModel.syncIndexes();
      const users = db.collection('users');
      const docs = await users
        .find({
          $or: [{ consentHistory: { $exists: false } }, { consentHistory: { $size: 0 } }],
        })
        .project({ _id: 1, consentVersion: 1, consentTimestamp: 1 })
        .toArray();

      for (const doc of docs) {
        await users.updateOne(
          { _id: doc._id },
          {
            $set: {
              consentHistory: [
                {
                  version: doc.consentVersion || 'v1.2',
                  acceptedAt: doc.consentTimestamp || new Date(),
                },
              ],
            },
          }
        );
      }
    },
  },
  {
    id: '003_module3_items_media_dropoff_indexes',
    description: 'Ensure indexes for items, item_media, and drop_off_points collections',
    up: async () => {
      await Promise.all([
        DropOffPointModel.syncIndexes(),
        ItemModel.syncIndexes(),
        ItemMediaModel.syncIndexes(),
      ]);
    },
  },
  {
    id: '004_module4_final_claims_messaging_notifications_moderation_indexes',
    description:
      'Ensure indexes for saved_searches, matches_dismissed, claims, message_threads, messages, notifications, and moderation_cases',
    up: async () => {
      await Promise.all([
        SavedSearchModel.syncIndexes(),
        DismissedMatchModel.syncIndexes(),
        ClaimModel.syncIndexes(),
        MessageThreadModel.syncIndexes(),
        ChatMessageModel.syncIndexes(),
        NotificationModel.syncIndexes(),
        ModerationCaseModel.syncIndexes(),
      ]);
    },
  },
  {
    id: '005_item_replies_indexes',
    description: 'Ensure indexes for item_replies collection',
    up: async () => {
      await ItemReplyModel.syncIndexes();
    },
  },
  {
    id: '006_consolidate_to_university_campus',
    description:
      'Consolidate Metro City Public Community and Vertex TechCorp records into Northridge University Campus and archive extra pilot communities without deleting data',
    up: async (db) => {
      const communities = db.collection('communities');
      const univ = await communities.findOne({ slug: 'comm-univ' });
      if (!univ) {
        return;
      }

      const roleRank: Record<string, number> = { member: 1, admin: 2, super_admin: 3 };
      const extraCommunities = await communities
        .find({ slug: { $in: ['comm-city', 'comm-corp'] } })
        .toArray();

      if (extraCommunities.length === 0) {
        return;
      }

      const extraIds = extraCommunities.map((c) => c._id);
      const memberships = db.collection('memberships');
      const oldMemberships = await memberships.find({ communityId: { $in: extraIds } }).toArray();

      for (const m of oldMemberships) {
        const existingUniv = await memberships.findOne({
          userId: m.userId,
          communityId: univ._id,
        });

        if (existingUniv) {
          const bestRole =
            (roleRank[m.role] ?? 0) > (roleRank[existingUniv.role] ?? 0)
              ? m.role
              : existingUniv.role;
          await memberships.updateOne(
            { _id: existingUniv._id },
            {
              $set: {
                role: bestRole,
                status: existingUniv.status === 'active' || m.status === 'active' ? 'active' : existingUniv.status,
              },
            }
          );
        } else {
          await memberships.insertOne({
            userId: m.userId,
            communityId: univ._id,
            role: m.role,
            status: m.status,
            verifiedEmail: m.verifiedEmail,
            joinedAt: m.joinedAt ?? new Date(),
            createdAt: m.createdAt ?? new Date(),
            updatedAt: new Date(),
          });
        }
      }

      await memberships.deleteMany({ communityId: { $in: extraIds } });

      // Move activeCommunityId references on users and sessions
      await db
        .collection('users')
        .updateMany({ activeCommunityId: { $in: extraIds } }, { $set: { activeCommunityId: univ._id } });
      await db
        .collection('sessions')
        .updateMany({ activeCommunityId: { $in: extraIds } }, { $set: { activeCommunityId: univ._id } });

      // Move community-scoped operational data into University Campus so zero reports are lost
      const scopedCollections = [
        'items',
        'item_media',
        'item_replies',
        'claims',
        'message_threads',
        'messages',
        'notifications',
        'moderation_cases',
        'saved_searches',
      ];
      for (const name of scopedCollections) {
        await db
          .collection(name)
          .updateMany({ communityId: { $in: extraIds } }, { $set: { communityId: univ._id } });
      }

      // Move drop-off points without creating duplicate names
      const dropOffs = db.collection('drop_off_points');
      const oldDropOffs = await dropOffs.find({ communityId: { $in: extraIds } }).toArray();
      for (const dp of oldDropOffs) {
        const dup = await dropOffs.findOne({ communityId: univ._id, name: dp.name });
        if (!dup) {
          await dropOffs.updateOne({ _id: dp._id }, { $set: { communityId: univ._id } });
        } else {
          await dropOffs.updateOne({ _id: dp._id }, { $set: { active: false } });
        }
      }

      // Archive extra communities (preserves audit history) and make sure University Campus is active
      await communities.updateMany(
        { _id: { $in: extraIds } },
        { $set: { status: 'archived', memberCount: 0 } }
      );
      const activeCount = await memberships.countDocuments({
        communityId: univ._id,
        status: 'active',
      });
      await communities.updateOne(
        { _id: univ._id },
        { $set: { status: 'active', memberCount: activeCount } }
      );
    },
  },
];

const MIGRATIONS_COLLECTION = '_migrations';

export async function runMigrations(): Promise<void> {
  const config = loadEnv();
  const logger = initLogger({
    level: config.LOG_LEVEL,
    environment: config.NODE_ENV,
  });

  try {
    await connectDatabase(config, logger);

    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('MongoDB connection established without an active database handle.');
    }

    const collection = db.collection<{ _id: string; description: string; appliedAt: Date }>(
      MIGRATIONS_COLLECTION
    );

    let appliedCount = 0;
    for (const migration of migrations) {
      const existing = await collection.findOne({ _id: migration.id });
      if (existing) {
        continue;
      }

      logger.info(
        { module: 'database', operation: 'migrate', migrationId: migration.id },
        `Applying migration: ${migration.description}`
      );
      await migration.up(db);
      await collection.insertOne({
        _id: migration.id,
        description: migration.description,
        appliedAt: new Date(),
      });
      appliedCount += 1;
    }

    logger.info(
      { module: 'database', operation: 'migrate', outcome: 'success', appliedCount },
      'Database migrations complete'
    );
  } finally {
    await disconnectDatabase(logger);
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isDirectExecution) {
  runMigrations().catch((err) => {
    console.error('Database migration failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
