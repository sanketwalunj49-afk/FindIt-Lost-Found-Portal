import { createHash } from 'node:crypto';
import type { z } from 'zod';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../common/errors/app-error.js';
import type { EmailService } from '../../common/services/email.service.js';
import type { RequestContext } from '../../common/types/api.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import {
  toMembershipDTO,
  toUserDTO,
  type AuthRepository,
  type MembershipDTO,
  type UserDTO,
} from '../auth/auth.repository.js';
import type { CommunityDTO, CommunityRepository } from '../communities/community.repository.js';
import type {
  DirectoryUserDTO,
  PublicUserDTO,
  UserHistoryDTO,
  UsersRepository,
} from './users.repository.js';
import type {
  updateConsentSchema,
  updatePreferencesSchema,
  updateProfileSchema,
} from './users.schema.js';

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
export type UpdateConsentInput = z.infer<typeof updateConsentSchema>;

const DELETION_RETENTION_DAYS = 30;

function computeInitials(displayName: string): string {
  const parts = displayName
    .trim()
    .split(/\s+/)
    .map((p) => p[0]?.toUpperCase() || '')
    .filter(Boolean);
  return parts.join('').slice(0, 2) || 'FM';
}

function hashUserId(userId: string): string {
  return createHash('sha256').update(userId).digest('hex').slice(0, 16);
}

export class UsersService {
  constructor(
    private readonly usersRepo: UsersRepository,
    private readonly authRepo: AuthRepository,
    private readonly communityRepo: CommunityRepository,
    private readonly auditRepo: AuditRepository,
    private readonly emailService: EmailService
  ) {}

  public async getMyProfile(actor: RequestContext): Promise<{
    user: UserDTO;
    memberships: MembershipDTO[];
    activeCommunity: CommunityDTO | null;
    securityEmailsLocked: true;
    retentionPolicyDays: number;
  }> {
    const user = await this.usersRepo.findById(actor.userId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }
    const memberships = await this.authRepo.findUserMemberships(user._id);
    const activeCommDocs = await this.communityRepo.findByIds([user.activeCommunityId]);

    return {
      user: toUserDTO(user, memberships, actor.role),
      memberships: memberships.map(toMembershipDTO),
      activeCommunity: activeCommDocs[0] ?? null,
      securityEmailsLocked: true,
      retentionPolicyDays: DELETION_RETENTION_DAYS,
    };
  }

  public async updateProfile(actor: RequestContext, input: UpdateProfileInput): Promise<UserDTO> {
    const user = await this.usersRepo.findById(actor.userId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }

    const previous: Record<string, unknown> = {
      displayName: user.displayName,
      titleOrUnit: user.titleOrUnit,
      hasAvatar: Boolean(user.avatarDataUrl),
    };

    if (input.displayName !== undefined) {
      user.displayName = input.displayName;
      user.initials = computeInitials(input.displayName);
    }
    if (input.titleOrUnit !== undefined) {
      user.titleOrUnit = input.titleOrUnit || 'Community Member';
    }
    if (input.avatarUrl !== undefined) {
      user.avatarDataUrl = input.avatarUrl;
    }

    await user.save();

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: user._id,
      actorName: user.displayName,
      actorRole: actor.role,
      action: 'PROFILE_UPDATED',
      targetEntity: 'User',
      targetId: user._id.toString(),
      previousValue: previous,
      newValue: {
        displayName: user.displayName,
        titleOrUnit: user.titleOrUnit,
        hasAvatar: Boolean(user.avatarDataUrl),
      },
      details: 'Updated public display identity settings.',
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const memberships = await this.authRepo.findUserMemberships(user._id);
    return toUserDTO(user, memberships, actor.role);
  }

  public async updatePreferences(
    actor: RequestContext,
    input: UpdatePreferencesInput
  ): Promise<{
    notificationPrefs: UserDTO['notificationPrefs'];
    securityEmailsLocked: true;
  }> {
    const user = await this.usersRepo.findById(actor.userId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }

    const previous = {
      inAppMatches: user.notificationPrefs.inAppMatches,
      inAppClaims: user.notificationPrefs.inAppClaims,
      inAppMessages: user.notificationPrefs.inAppMessages,
      emailMatches: user.notificationPrefs.emailMatches,
      emailClaims: user.notificationPrefs.emailClaims,
      emailMessages: user.notificationPrefs.emailMessages,
      dailyDigest: user.notificationPrefs.dailyDigest,
    };

    const nextPrefs = {
      ...previous,
      ...input,
    };
    user.notificationPrefs = nextPrefs;
    await user.save();

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: user._id,
      actorName: user.displayName,
      actorRole: actor.role,
      action: 'NOTIFICATION_PREFS_UPDATED',
      targetEntity: 'User',
      targetId: user._id.toString(),
      previousValue: previous,
      newValue: nextPrefs,
      details: 'Updated notification channel preferences (critical security emails locked on).',
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return {
      notificationPrefs: nextPrefs,
      securityEmailsLocked: true,
    };
  }

  public async getConsent(actor: RequestContext): Promise<{
    consentVersion: string;
    consentTimestamp: string;
    consentHistory: { version: string; acceptedAt: string }[];
  }> {
    const user = await this.usersRepo.findById(actor.userId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }

    const history =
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
          ];

    return {
      consentVersion: user.consentVersion,
      consentTimestamp: user.consentTimestamp.toISOString(),
      consentHistory: history,
    };
  }

  public async recordConsent(
    actor: RequestContext,
    input: UpdateConsentInput
  ): Promise<{
    consentVersion: string;
    consentTimestamp: string;
    consentHistory: { version: string; acceptedAt: string }[];
  }> {
    const user = await this.usersRepo.findById(actor.userId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }

    const now = new Date();
    const previousVersion = user.consentVersion;

    if (!user.consentHistory || user.consentHistory.length === 0) {
      user.consentHistory = [
        {
          version: user.consentVersion,
          acceptedAt: user.consentTimestamp,
        },
      ];
    }

    user.consentVersion = input.version;
    user.consentTimestamp = now;
    user.consentHistory.push({ version: input.version, acceptedAt: now });
    await user.save();

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: user._id,
      actorName: user.displayName,
      actorRole: actor.role,
      action: 'CONSENT_UPDATED',
      targetEntity: 'User',
      targetId: user._id.toString(),
      previousValue: { version: previousVersion },
      newValue: { version: input.version },
      details: `Privacy notice consent updated to ${input.version}.`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return {
      consentVersion: user.consentVersion,
      consentTimestamp: user.consentTimestamp.toISOString(),
      consentHistory: user.consentHistory.map((c) => ({
        version: c.version,
        acceptedAt: new Date(c.acceptedAt).toISOString(),
      })),
    };
  }

  public async getPublicProfile(
    actor: RequestContext,
    targetUserId: string
  ): Promise<PublicUserDTO> {
    const profile = await this.usersRepo.findPublicProfileInCommunity(
      actor.activeCommunityId,
      targetUserId
    );
    if (!profile) {
      throw new NotFoundError('Member not found in your active community');
    }
    return profile;
  }

  public async listCommunityDirectory(
    actor: RequestContext,
    search?: string,
    limit = 25
  ): Promise<DirectoryUserDTO[]> {
    const me = await this.usersRepo.findById(actor.userId);
    if (!me) {
      throw new NotFoundError('User account not found');
    }
    return this.usersRepo.listCommunityDirectory(
      actor.activeCommunityId,
      actor.userId,
      me.blockedUserIds,
      search,
      limit
    );
  }

  public async listBlockedUsers(actor: RequestContext): Promise<PublicUserDTO[]> {
    const me = await this.usersRepo.findById(actor.userId);
    if (!me) {
      throw new NotFoundError('User account not found');
    }
    return this.usersRepo.listBlockedUsers(me.blockedUserIds);
  }

  public async blockUser(
    actor: RequestContext,
    targetUserId: string
  ): Promise<{ blockedUserIds: string[]; blockedUsers: PublicUserDTO[] }> {
    if (actor.userId === targetUserId) {
      throw new BadRequestError('You cannot block your own account');
    }

    const inSameCommunity = await this.usersRepo.hasActiveMembership(
      actor.activeCommunityId,
      targetUserId
    );
    if (!inSameCommunity) {
      throw new NotFoundError('Target member was not found in your active community');
    }

    const target = await this.usersRepo.findById(targetUserId);
    if (!target) {
      throw new NotFoundError('Target member account not found');
    }

    const blockedUserIds = await this.usersRepo.addBlockedUser(actor.userId, targetUserId);

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'USER_BLOCKED',
      targetEntity: 'User',
      targetId: target._id.toString(),
      details: `Blocked member ${target.displayName} from messaging.`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const me = await this.usersRepo.findById(actor.userId);
    const blockedUsers = await this.usersRepo.listBlockedUsers(me?.blockedUserIds ?? []);
    return { blockedUserIds, blockedUsers };
  }

  public async unblockUser(
    actor: RequestContext,
    targetUserId: string
  ): Promise<{ blockedUserIds: string[]; blockedUsers: PublicUserDTO[] }> {
    if (!targetUserId || targetUserId.length < 12) {
      throw new BadRequestError('Invalid target user ID');
    }

    const blockedUserIds = await this.usersRepo.removeBlockedUser(actor.userId, targetUserId);

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'USER_UNBLOCKED',
      targetEntity: 'User',
      targetId: targetUserId,
      details: 'Removed member messaging block.',
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const me = await this.usersRepo.findById(actor.userId);
    const blockedUsers = await this.usersRepo.listBlockedUsers(me?.blockedUserIds ?? []);
    return { blockedUserIds, blockedUsers };
  }

  public async getMyHistory(actor: RequestContext): Promise<UserHistoryDTO> {
    return this.usersRepo.getUserHistory(actor.userId, actor.activeCommunityId);
  }

  public async exportMyData(actor: RequestContext): Promise<Record<string, unknown>> {
    const user = await this.usersRepo.findById(actor.userId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }

    const memberships = await this.authRepo.findUserMemberships(user._id);
    const communities = await this.communityRepo.findByIds(memberships.map((m) => m.communityId));
    const commNameMap = new Map(communities.map((c) => [c.id, c.name]));

    const blockedUsers = await this.usersRepo.listBlockedUsers(user.blockedUserIds);
    const history = await this.usersRepo.getUserHistory(actor.userId, actor.activeCommunityId);

    const consentHistory =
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
          ];

    const exportPayload = {
      exportedAt: new Date().toISOString(),
      retentionPolicyDays: DELETION_RETENTION_DAYS,
      account: {
        id: user._id.toString(),
        displayName: user.displayName,
        initials: user.initials,
        titleOrUnit: user.titleOrUnit,
        email: user.email,
        secondaryCommunityEmails: [...user.secondaryCommunityEmails],
        status: user.status,
        hasCustomAvatar: Boolean(user.avatarDataUrl),
        emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
        createdAt: user.createdAt.toISOString(),
        deletionRequestedAt: user.deletionRequestedAt
          ? user.deletionRequestedAt.toISOString()
          : null,
        deletionScheduledFor: user.deletionScheduledFor
          ? user.deletionScheduledFor.toISOString()
          : null,
      },
      memberships: memberships.map((m) => ({
        communityId: m.communityId.toString(),
        communityName: commNameMap.get(m.communityId.toString()) ?? 'Community',
        role: m.role,
        status: m.status,
        verifiedEmail: m.verifiedEmail,
        joinedAt: m.joinedAt ? m.joinedAt.toISOString() : null,
      })),
      notificationPreferences: {
        inAppMatches: user.notificationPrefs.inAppMatches,
        inAppClaims: user.notificationPrefs.inAppClaims,
        inAppMessages: user.notificationPrefs.inAppMessages,
        emailMatches: user.notificationPrefs.emailMatches,
        emailClaims: user.notificationPrefs.emailClaims,
        emailMessages: user.notificationPrefs.emailMessages,
        dailyDigest: user.notificationPrefs.dailyDigest,
        criticalSecurityEmails: true,
      },
      consent: {
        currentVersion: user.consentVersion,
        currentTimestamp: user.consentTimestamp.toISOString(),
        history: consentHistory,
      },
      blockedUsers: blockedUsers.map((b) => ({
        id: b.id,
        displayName: b.displayName,
      })),
      activeCommunityReportHistory: history,
    };

    const rowCount =
      1 + memberships.length + consentHistory.length + blockedUsers.length + history.counts.total;

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: user._id,
      actorName: user.displayName,
      actorRole: actor.role,
      action: 'DATA_EXPORTED',
      targetEntity: 'User',
      targetId: hashUserId(user._id.toString()),
      details: `Personal data JSON export generated (scope: self, rows: ${rowCount}).`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return exportPayload;
  }

  public async requestAccountDeletion(
    actor: RequestContext,
    reason?: string
  ): Promise<{
    deletionRequestedAt: string;
    deletionScheduledFor: string;
    deletionReason: string | null;
    message: string;
  }> {
    const user = await this.usersRepo.findById(actor.userId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }

    const openClaimsCount = await this.usersRepo.countOpenClaimsForUser(actor.userId);
    if (openClaimsCount > 0) {
      throw new ConflictError(
        `Account deletion is blocked while you have ${openClaimsCount} active or escalated ownership claim(s). Resolve or cancel open claims first.`,
        { openClaimsCount },
        'ACTIVE_CLAIMS_BLOCK_DELETION'
      );
    }

    const now = new Date();
    const scheduledFor = new Date(now.getTime() + DELETION_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    user.deletionRequestedAt = now;
    user.deletionScheduledFor = scheduledFor;
    user.deletionReason = reason?.trim() || null;
    await user.save();

    await this.emailService.send({
      to: user.email,
      subject: 'FindIt Privacy Notice: Account deletion request received',
      text: `Your account deletion request was recorded on ${now.toISOString()}. Personal data is scheduled for removal/anonymisation by ${scheduledFor.toISOString()} (${DELETION_RETENTION_DAYS}-day retention window). You can cancel this request from Profile & Privacy Settings before that date.`,
      category: 'security_alert',
    });

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: user._id,
      actorName: user.displayName,
      actorRole: actor.role,
      action: 'ACCOUNT_DELETION_REQUESTED',
      targetEntity: 'User',
      targetId: hashUserId(user._id.toString()),
      reason: user.deletionReason ?? undefined,
      details: `Account deletion queued for ${DELETION_RETENTION_DAYS}-day retention window (scheduled: ${scheduledFor.toISOString()}).`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return {
      deletionRequestedAt: now.toISOString(),
      deletionScheduledFor: scheduledFor.toISOString(),
      deletionReason: user.deletionReason,
      message: `Account deletion queued. Personal data will be anonymised or removed within ${DELETION_RETENTION_DAYS} days (${scheduledFor.toLocaleDateString()}).`,
    };
  }

  public async cancelAccountDeletion(actor: RequestContext): Promise<{ cancelled: true }> {
    const user = await this.usersRepo.findById(actor.userId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }

    if (!user.deletionRequestedAt) {
      throw new BadRequestError('There is no pending account deletion request to cancel');
    }

    user.deletionRequestedAt = null;
    user.deletionScheduledFor = null;
    user.deletionReason = null;
    await user.save();

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: user._id,
      actorName: user.displayName,
      actorRole: actor.role,
      action: 'ACCOUNT_DELETION_CANCELLED',
      targetEntity: 'User',
      targetId: hashUserId(user._id.toString()),
      details: 'Pending account deletion request cancelled by user.',
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return { cancelled: true };
  }
}
