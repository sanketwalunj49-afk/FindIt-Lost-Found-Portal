import mongoose, { Types } from 'mongoose';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import { MembershipModel } from '../auth/membership.model.js';
import { UserModel, type UserDocument } from '../auth/user.model.js';

/**
 * Strictly non-PII public identity projection (FR-USER-02):
 * NEVER contains email, phone, trustScore, consent records, or credentials.
 */
export interface PublicUserDTO {
  id: string;
  displayName: string;
  initials: string;
  titleOrUnit: string;
  avatarUrl: string | null;
}

export interface DirectoryUserDTO extends PublicUserDTO {
  isBlocked: boolean;
}

export interface HistoryRecordDTO {
  id: string;
  code?: string;
  type: 'lost' | 'found' | 'claim';
  title: string;
  category?: string;
  status: string;
  locationZone?: string;
  updatedAt: string;
}

export interface UserHistoryDTO {
  lostItems: HistoryRecordDTO[];
  foundItems: HistoryRecordDTO[];
  claims: HistoryRecordDTO[];
  counts: {
    lost: number;
    found: number;
    claims: number;
    total: number;
  };
}

function toPublicUserDTO(doc: {
  _id: Types.ObjectId | string;
  displayName: string;
  initials: string;
  titleOrUnit: string;
  avatarDataUrl?: string | null;
}): PublicUserDTO {
  return {
    id: doc._id.toString(),
    displayName: doc.displayName,
    initials: doc.initials,
    titleOrUnit: doc.titleOrUnit,
    avatarUrl: doc.avatarDataUrl ?? null,
  };
}

export class UsersRepository {
  public async findById(userId: string): Promise<UserDocument | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    return UserModel.findById(userId);
  }

  public async findPublicProfileInCommunity(
    communityId: string,
    targetUserId: string
  ): Promise<PublicUserDTO | null> {
    const scopedCommunityId = assertCommunityId(communityId);
    if (!Types.ObjectId.isValid(targetUserId)) return null;

    const membership = await MembershipModel.findOne({
      communityId: scopedCommunityId,
      userId: new Types.ObjectId(targetUserId),
      status: 'active',
    }).lean();

    if (!membership) return null;

    const user = await UserModel.findOne({
      _id: new Types.ObjectId(targetUserId),
      status: 'active',
    })
      .select('displayName initials titleOrUnit avatarDataUrl')
      .lean();

    if (!user) return null;
    return toPublicUserDTO(user);
  }

  public async listCommunityDirectory(
    communityId: string,
    excludeUserId: string,
    blockedUserIds: Types.ObjectId[],
    search?: string,
    limit = 25
  ): Promise<DirectoryUserDTO[]> {
    const scopedCommunityId = assertCommunityId(communityId);
    const memberships = await MembershipModel.find({
      communityId: scopedCommunityId,
      status: 'active',
      userId: { $ne: new Types.ObjectId(excludeUserId) },
    })
      .select('userId')
      .lean();

    if (memberships.length === 0) return [];

    const memberUserIds = memberships.map((m) => m.userId);
    const filter: Record<string, unknown> = {
      _id: { $in: memberUserIds },
      status: 'active',
    };

    const trimmed = search?.trim();
    if (trimmed) {
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { displayName: { $regex: escaped, $options: 'i' } },
        { titleOrUnit: { $regex: escaped, $options: 'i' } },
      ];
    }

    const users = await UserModel.find(filter)
      .select('displayName initials titleOrUnit avatarDataUrl')
      .sort({ displayName: 1 })
      .limit(Math.min(limit, 100))
      .lean();

    const blockedSet = new Set(blockedUserIds.map((id) => id.toString()));
    return users.map((u) => ({
      ...toPublicUserDTO(u),
      isBlocked: blockedSet.has(u._id.toString()),
    }));
  }

  public async listBlockedUsers(blockedUserIds: Types.ObjectId[]): Promise<PublicUserDTO[]> {
    if (blockedUserIds.length === 0) return [];
    const users = await UserModel.find({ _id: { $in: blockedUserIds } })
      .select('displayName initials titleOrUnit avatarDataUrl')
      .sort({ displayName: 1 })
      .lean();
    return users.map(toPublicUserDTO);
  }

  public async addBlockedUser(userId: string, targetUserId: string): Promise<string[]> {
    const updated = await UserModel.findByIdAndUpdate(
      userId,
      { $addToSet: { blockedUserIds: new Types.ObjectId(targetUserId) } },
      { new: true }
    )
      .select('blockedUserIds')
      .lean();
    return (updated?.blockedUserIds ?? []).map((id) => id.toString());
  }

  public async removeBlockedUser(userId: string, targetUserId: string): Promise<string[]> {
    const updated = await UserModel.findByIdAndUpdate(
      userId,
      { $pull: { blockedUserIds: new Types.ObjectId(targetUserId) } },
      { new: true }
    )
      .select('blockedUserIds')
      .lean();
    return (updated?.blockedUserIds ?? []).map((id) => id.toString());
  }

  public async hasActiveMembership(communityId: string, userId: string): Promise<boolean> {
    const scopedCommunityId = assertCommunityId(communityId);
    if (!Types.ObjectId.isValid(userId)) return false;
    const count = await MembershipModel.countDocuments({
      communityId: scopedCommunityId,
      userId: new Types.ObjectId(userId),
      status: 'active',
    });
    return count > 0;
  }

  /**
   * Queries real MongoDB collections for open claims if the Claims module collection exists.
   * Returns 0 honestly when the Claims module has not been deployed yet.
   */
  public async countOpenClaimsForUser(userId: string): Promise<number> {
    const db = mongoose.connection.db;
    if (!db) return 0;

    const existing = await db.listCollections({ name: 'claims' }).toArray();
    if (existing.length === 0) return 0;

    const userObjId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;
    return db.collection('claims').countDocuments({
      $or: [{ claimantId: userObjId }, { claimantId: userId }],
      status: { $in: ['Requested', 'Verified', 'Escalated', 'requested', 'verified', 'escalated'] },
    });
  }

  /**
   * Queries real MongoDB collections for the user's lost/found/claim history scoped to active community.
   * Returns empty arrays honestly until item/claim collections exist (no dummy/mock data).
   */
  public async getUserHistory(userId: string, communityId: string): Promise<UserHistoryDTO> {
    const scopedCommunityId = assertCommunityId(communityId);
    const db = mongoose.connection.db;
    const empty: UserHistoryDTO = {
      lostItems: [],
      foundItems: [],
      claims: [],
      counts: { lost: 0, found: 0, claims: 0, total: 0 },
    };

    if (!db) return empty;

    const collections = new Set((await db.listCollections().toArray()).map((c) => c.name));
    const userObjId = new Types.ObjectId(userId);

    const lostItems: HistoryRecordDTO[] = [];
    const foundItems: HistoryRecordDTO[] = [];
    const claims: HistoryRecordDTO[] = [];

    if (collections.has('items')) {
      const itemDocs = await db
        .collection('items')
        .find({
          communityId: scopedCommunityId,
          reporterId: userObjId,
        })
        .sort({ updatedAt: -1 })
        .limit(100)
        .toArray();

      for (const doc of itemDocs) {
        const record: HistoryRecordDTO = {
          id: String(doc._id),
          code: typeof doc.code === 'string' ? doc.code : undefined,
          type: doc.type === 'found' ? 'found' : 'lost',
          title: typeof doc.title === 'string' ? doc.title : 'Item Report',
          category: typeof doc.category === 'string' ? doc.category : undefined,
          status: typeof doc.status === 'string' ? doc.status : 'Reported',
          locationZone: typeof doc.locationZone === 'string' ? doc.locationZone : undefined,
          updatedAt:
            doc.updatedAt instanceof Date
              ? doc.updatedAt.toISOString()
              : new Date().toISOString(),
        };
        if (record.type === 'found') {
          foundItems.push(record);
        } else {
          lostItems.push(record);
        }
      }
    }

    if (collections.has('claims')) {
      const claimDocs = await db
        .collection('claims')
        .find({
          communityId: scopedCommunityId,
          claimantId: userObjId,
        })
        .sort({ updatedAt: -1 })
        .limit(100)
        .toArray();

      for (const doc of claimDocs) {
        claims.push({
          id: String(doc._id),
          type: 'claim',
          title: typeof doc.itemTitle === 'string' ? doc.itemTitle : 'Ownership Claim',
          status: typeof doc.status === 'string' ? doc.status : 'Requested',
          updatedAt:
            doc.updatedAt instanceof Date
              ? doc.updatedAt.toISOString()
              : new Date().toISOString(),
        });
      }
    }

    return {
      lostItems,
      foundItems,
      claims,
      counts: {
        lost: lostItems.length,
        found: foundItems.length,
        claims: claims.length,
        total: lostItems.length + foundItems.length + claims.length,
      },
    };
  }
}
