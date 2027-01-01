import { Types } from 'mongoose';
import type { UserRole } from '../../common/types/api.js';
import {
  AuthTokenModel,
  type AuthTokenDocument,
  type AuthTokenPurpose,
} from './auth-token.model.js';
import { MembershipModel, type MembershipDocument } from './membership.model.js';
import { SessionModel, type SessionDocument } from './session.model.js';
import {
  UserModel,
  type NotificationPreferences,
  type UserDocument,
  type UserStatus,
} from './user.model.js';

export interface MembershipDTO {
  id: string;
  communityId: string;
  role: UserRole;
  status: 'pending' | 'active' | 'suspended';
  verifiedEmail: string;
  joinedAt: string | null;
}

export interface UserDTO {
  id: string;
  displayName: string;
  email: string;
  secondaryCommunityEmails: string[];
  role: UserRole;
  communityIds: string[];
  activeCommunityId: string;
  status: UserStatus;
  /** Admin-visible internal trust indicator only (FR-TRUST-04). */
  trustScore?: number;
  initials: string;
  titleOrUnit: string;
  phoneNumber?: string | null;
  avatarUrl: string | null;
  notificationPrefs: NotificationPreferences;
  blockedUserIds: string[];
  consentVersion: string;
  consentTimestamp: string;
  consentHistory?: { version: string; acceptedAt: string }[];
  deletionRequestedAt?: string | null;
  deletionScheduledFor?: string | null;
  deletionReason?: string | null;
  mustChangePassword?: boolean;
}

export function toMembershipDTO(doc: MembershipDocument): MembershipDTO {
  return {
    id: doc._id.toString(),
    communityId: doc.communityId.toString(),
    role: doc.role,
    status: doc.status,
    verifiedEmail: doc.verifiedEmail,
    joinedAt: doc.joinedAt ? doc.joinedAt.toISOString() : null,
  };
}

export function toUserDTO(
  user: UserDocument,
  memberships: MembershipDocument[],
  effectiveRole?: UserRole,
  includeOwnPhone = false
): UserDTO {
  const activeCommunityIds = memberships
    .filter((m) => m.status === 'active')
    .map((m) => m.communityId.toString());

  const role = effectiveRole ?? user.role;
  const isAdminRole = role === 'admin' || role === 'super_admin' || user.role === 'super_admin';

  const dto: UserDTO = {
    id: user._id.toString(),
    displayName: user.displayName,
    email: user.email,
    secondaryCommunityEmails: [...user.secondaryCommunityEmails],
    role,
    communityIds: activeCommunityIds,
    activeCommunityId: user.activeCommunityId.toString(),
    status: user.status,
    initials: user.initials,
    titleOrUnit: user.titleOrUnit,
    avatarUrl: user.avatarDataUrl ?? null,
    notificationPrefs: {
      inAppMatches: user.notificationPrefs.inAppMatches,
      inAppClaims: user.notificationPrefs.inAppClaims,
      inAppMessages: user.notificationPrefs.inAppMessages,
      emailMatches: user.notificationPrefs.emailMatches,
      emailClaims: user.notificationPrefs.emailClaims,
      emailMessages: user.notificationPrefs.emailMessages,
      dailyDigest: user.notificationPrefs.dailyDigest,
    },
    blockedUserIds: user.blockedUserIds.map((id) => id.toString()),
    consentVersion: user.consentVersion,
    consentTimestamp: user.consentTimestamp.toISOString(),
    consentHistory:
      user.consentHistory && user.consentHistory.length > 0
        ? user.consentHistory.map((c) => ({
            version: c.version,
            acceptedAt: new Date(c.acceptedAt).toISOString(),
          }))
        : [
            {
              version: user.consentVersion,
              acceptedAt: user.consentTimestamp.toISOString(),
            },
          ],
    deletionRequestedAt: user.deletionRequestedAt
      ? user.deletionRequestedAt.toISOString()
      : null,
    deletionScheduledFor: user.deletionScheduledFor
      ? user.deletionScheduledFor.toISOString()
      : null,
    deletionReason: user.deletionReason ?? null,
    mustChangePassword: Boolean(user.mustChangePassword),
  };

  if (isAdminRole) {
    dto.trustScore = user.trustScore;
  }

  if (includeOwnPhone) {
    dto.phoneNumber = user.phoneNumber ?? null;
  }

  return dto;
}

export class AuthRepository {
  public async findUserByEmail(
    email: string,
    includePassword = false
  ): Promise<UserDocument | null> {
    const query = UserModel.findOne({ email: email.trim().toLowerCase() });
    if (includePassword) {
      query.select('+passwordHash +phoneNumber');
    }
    return query;
  }

  public async findUserByAnyEmail(email: string): Promise<UserDocument | null> {
    const normalized = email.trim().toLowerCase();
    return UserModel.findOne({
      $or: [{ email: normalized }, { secondaryCommunityEmails: normalized }],
    });
  }

  public async findUserById(userId: string): Promise<UserDocument | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    return UserModel.findById(userId).select('+phoneNumber');
  }

  public async findUserMemberships(userId: string | Types.ObjectId): Promise<MembershipDocument[]> {
    return MembershipModel.find({ userId }).sort({ createdAt: 1 });
  }

  public async findMembership(
    userId: string | Types.ObjectId,
    communityId: string | Types.ObjectId
  ): Promise<MembershipDocument | null> {
    return MembershipModel.findOne({ userId, communityId });
  }

  public async findTokenByHash(tokenHash: string): Promise<AuthTokenDocument | null> {
    return AuthTokenModel.findOne({ tokenHash });
  }

  public async consumeTokenAtomically(tokenId: Types.ObjectId): Promise<AuthTokenDocument | null> {
    return AuthTokenModel.findOneAndUpdate(
      { _id: tokenId, usedAt: null },
      { $set: { usedAt: new Date() } },
      { new: true }
    );
  }

  public async invalidateUnusedTokens(email: string, purpose: AuthTokenPurpose): Promise<void> {
    await AuthTokenModel.updateMany(
      { email: email.trim().toLowerCase(), purpose, usedAt: null },
      { $set: { usedAt: new Date() } }
    );
  }

  public async countRecentTokens(
    email: string,
    purpose: AuthTokenPurpose,
    since: Date
  ): Promise<{ count: number; latestCreatedAt: Date | null }> {
    const docs = await AuthTokenModel.find({
      email: email.trim().toLowerCase(),
      purpose,
      createdAt: { $gte: since },
    })
      .sort({ createdAt: -1 })
      .lean();

    return {
      count: docs.length,
      latestCreatedAt: docs[0] ? new Date(docs[0].createdAt) : null,
    };
  }

  public async findSessionByRefreshHash(refreshTokenHash: string): Promise<SessionDocument | null> {
    return SessionModel.findOne({ refreshTokenHash });
  }

  public async findSessionByPreviousRefreshHash(
    previousRefreshTokenHash: string
  ): Promise<SessionDocument | null> {
    return SessionModel.findOne({ previousRefreshTokenHash });
  }

  public async findSessionById(sessionId: string): Promise<SessionDocument | null> {
    if (!Types.ObjectId.isValid(sessionId)) return null;
    return SessionModel.findById(sessionId);
  }

  public async revokeAllUserSessions(
    userId: string | Types.ObjectId,
    reason: string
  ): Promise<void> {
    await SessionModel.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: reason } }
    );
  }
}
