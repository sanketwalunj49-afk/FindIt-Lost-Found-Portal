import type { z } from 'zod';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/app-error.js';
import { hashPassword } from '../../common/security/password.js';
import { generateOpaqueToken, hashToken } from '../../common/security/tokens.js';
import type { EmailService } from '../../common/services/email.service.js';
import type { RequestContext, UserRole } from '../../common/types/api.js';
import type { EnvConfig } from '../../config/env.js';
import type { AuditLogDTO, AuditRepository } from '../audit/audit.repository.js';
import { AuthTokenModel } from '../auth/auth-token.model.js';
import { MembershipModel } from '../auth/membership.model.js';
import { SessionModel } from '../auth/session.model.js';
import { UserModel } from '../auth/user.model.js';
import {
  type CommunityDTO,
  type CommunityRepository,
  toCommunityDTO,
} from './community.repository.js';
import type {
  createCommunitySchema,
  updateCommunitySchema,
  updateCommunitySettingsSchema,
} from './community.schema.js';

export type CreateCommunityInput = z.infer<typeof createCommunitySchema>;
export type UpdateCommunityInput = z.infer<typeof updateCommunitySchema>;
export type UpdateCommunitySettingsInput = z.infer<typeof updateCommunitySettingsSchema>;

export interface CommunityMemberDTO {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  status: 'pending' | 'active' | 'suspended';
  trustScore: number;
  initials: string;
  titleOrUnit: string;
  joinedAt: string | null;
}

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || `comm-${Date.now()}`;
}

export class CommunityService {
  constructor(
    private readonly communityRepo: CommunityRepository,
    private readonly auditRepo: AuditRepository,
    private readonly emailService: EmailService,
    private readonly config: EnvConfig
  ) {}

  public async listPublicCommunities(): Promise<CommunityDTO[]> {
    return this.communityRepo.listActive();
  }

  public async listAllCommunities(
    actor: RequestContext,
    includeArchived = true
  ): Promise<CommunityDTO[]> {
    if (actor.globalRole !== 'super_admin') {
      throw new ForbiddenError('Super Admin permissions required');
    }
    return this.communityRepo.listAll(includeArchived);
  }

  public async resolveByEmail(email: string): Promise<{
    matchedCommunity: CommunityDTO | null;
    publicAlternatives: CommunityDTO[];
  }> {
    const domain = email.trim().toLowerCase().split('@')[1] ?? '';
    const matched = domain ? await this.communityRepo.findCommunityByDomain(domain) : null;
    const activeCommunities = await this.communityRepo.listActive();
    const publicAlternatives = activeCommunities.filter((c) => c.type === 'public');

    return {
      matchedCommunity: matched && matched.status === 'active' ? toCommunityDTO(matched) : null,
      publicAlternatives,
    };
  }

  private async notifyLastAdminIfNeeded(
    community: { _id: { toString(): string }; name: string },
    actor: RequestContext,
    trigger: string
  ): Promise<boolean> {
    const remainingAdmins = await MembershipModel.countDocuments({
      communityId: community._id,
      role: 'admin',
      status: 'active',
    });

    if (remainingAdmins > 0) {
      return false;
    }

    await this.auditRepo.record({
      communityId: community._id.toString(),
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'LAST_ADMIN_ALERT',
      targetEntity: 'Community',
      targetId: community._id.toString(),
      reason: trigger,
      details: `${community.name} has no remaining active Institution Admins. Assign a new admin to restore full moderation.`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const superAdmins = await UserModel.find({ role: 'super_admin', status: 'active' }).lean();
    for (const sa of superAdmins) {
      await this.emailService.send({
        to: sa.email,
        subject: `FindIt Alert: No active Institution Admin for ${community.name}`,
        text: `Action "${trigger}" left ${community.name} without any active Institution Admin. Please assign a replacement admin.`,
        category: 'security_alert',
      });
    }

    return true;
  }

  public async createCommunity(
    actor: RequestContext,
    input: CreateCommunityInput
  ): Promise<{
    community: CommunityDTO;
    invitedAdminEmail?: string;
    devInviteToken?: string;
  }> {
    if (actor.globalRole !== 'super_admin') {
      throw new ForbiddenError('Only Super Admins can onboard new communities');
    }

    if (input.initialAdminEmail && input.type !== 'public') {
      const adminDomain = input.initialAdminEmail.split('@')[1]?.toLowerCase() ?? '';
      if (!input.allowedDomains.includes(adminDomain)) {
        throw new BadRequestError(
          `Initial admin email domain "@${adminDomain}" must match one of the community's allowed domains`
        );
      }
    }

    let slug = slugify(input.shortName || input.name);
    const existingSlug = await this.communityRepo.findBySlug(slug);
    if (existingSlug) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    const community = await this.communityRepo.createWithDomains({
      slug,
      name: input.name,
      shortName: input.shortName,
      type: input.type,
      allowedDomains: input.allowedDomains,
      zones: input.zones,
    });

    // Grant super admin active membership in newly created community for workspace switching
    await MembershipModel.findOneAndUpdate(
      { userId: actor.userId, communityId: community._id },
      {
        $setOnInsert: {
          userId: actor.userId,
          communityId: community._id,
          role: 'super_admin',
          status: 'active',
          verifiedEmail: actor.email,
          joinedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );
    await this.communityRepo.incrementMemberCount(community._id, 1);

    let invitedAdminEmail: string | undefined;
    let devInviteToken: string | undefined;

    if (input.initialAdminEmail) {
      const normalizedEmail = input.initialAdminEmail.toLowerCase();
      let adminUser = await UserModel.findOne({ email: normalizedEmail });

      if (!adminUser) {
        const displayName =
          input.initialAdminName?.trim() ||
          normalizedEmail.split('@')[0]?.replace(/[._-]+/g, ' ') ||
          'Community Admin';
        const initials =
          displayName
            .split(/\s+/)
            .map((p) => p[0]?.toUpperCase() || '')
            .join('')
            .slice(0, 2) || 'CA';

        const tempPasswordHash = await hashPassword(generateOpaqueToken(24));
        adminUser = await UserModel.create({
          displayName: displayName.slice(0, 50),
          email: normalizedEmail,
          passwordHash: tempPasswordHash,
          role: 'admin',
          activeCommunityId: community._id,
          status: 'pending',
          trustScore: 100,
          initials,
          titleOrUnit: `${community.shortName} Administrator`,
          consentVersion: 'v1.2',
          consentTimestamp: new Date(),
        });

        const rawToken = generateOpaqueToken(32);
        await AuthTokenModel.create({
          userId: adminUser._id,
          communityId: community._id,
          email: normalizedEmail,
          purpose: 'reset_password',
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });

        const inviteUrl = `${this.config.APP_URL}/#/reset-password?token=${encodeURIComponent(rawToken)}`;
        await this.emailService.send({
          to: normalizedEmail,
          subject: `You have been invited as Community Admin for ${community.name}`,
          text: `You were invited as an Institution Admin for ${community.name}. Set your password and activate your account within 24 hours: ${inviteUrl}`,
          category: 'community_invite',
          previewToken: rawToken,
        });

        if (this.config.NODE_ENV !== 'production' && this.config.EMAIL_TRANSPORT === 'dev') {
          devInviteToken = rawToken;
        }
      } else {
        if (adminUser.role === 'member') {
          adminUser.role = 'admin';
          await adminUser.save();
        }
        await this.emailService.send({
          to: normalizedEmail,
          subject: `Admin access granted for ${community.name}`,
          text: `You have been assigned as an Institution Admin for ${community.name}. Sign in at ${this.config.APP_URL}/#/login to manage this community.`,
          category: 'community_invite',
        });
      }

      await MembershipModel.findOneAndUpdate(
        { userId: adminUser._id, communityId: community._id },
        {
          $set: {
            role: 'admin',
            status: adminUser.status === 'active' ? 'active' : 'pending',
            verifiedEmail: normalizedEmail,
            joinedAt: adminUser.status === 'active' ? new Date() : null,
          },
        },
        { upsert: true, new: true }
      );
      if (adminUser.status === 'active') {
        await this.communityRepo.incrementMemberCount(community._id, 1);
      }

      invitedAdminEmail = normalizedEmail;
    }

    await this.auditRepo.record({
      communityId: community._id,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.globalRole,
      action: 'COMMUNITY_CREATED',
      targetEntity: 'Community',
      targetId: community._id.toString(),
      reason: 'Super Admin community onboarding',
      details: `Onboarded ${community.name} (${community.type}) with domains [${community.allowedDomains.join(', ')}]`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const refreshed = await this.communityRepo.findById(community._id.toString());
    return {
      community: toCommunityDTO(refreshed ?? community),
      invitedAdminEmail,
      ...(devInviteToken ? { devInviteToken } : {}),
    };
  }

  public async updateCommunity(
    actor: RequestContext,
    communityId: string,
    input: UpdateCommunityInput
  ): Promise<CommunityDTO> {
    if (actor.globalRole !== 'super_admin') {
      throw new ForbiddenError('Only Super Admins can modify community configuration');
    }

    const community = await this.communityRepo.findById(communityId);
    if (!community) {
      throw new NotFoundError('Community not found');
    }

    const previous = {
      name: community.name,
      shortName: community.shortName,
      status: community.status,
      allowedDomains: [...community.allowedDomains],
    };

    if (input.allowedDomains !== undefined) {
      if (community.type !== 'public' && input.allowedDomains.length === 0) {
        throw new BadRequestError('Private communities require at least one allowed domain');
      }
      await this.communityRepo.replaceAllowedDomains(communityId, input.allowedDomains);
      community.allowedDomains = input.allowedDomains;
    }

    if (input.name !== undefined) community.name = input.name;
    if (input.shortName !== undefined) community.shortName = input.shortName;
    if (input.status !== undefined) community.status = input.status;
    if (input.zones !== undefined) community.zones = input.zones;

    await community.save();

    const statusChanged = input.status !== undefined && input.status !== previous.status;
    const action = statusChanged
      ? community.status === 'suspended'
        ? 'COMMUNITY_SUSPENDED'
        : community.status === 'archived'
          ? 'COMMUNITY_ARCHIVED'
          : 'COMMUNITY_ACTIVATED'
      : 'COMMUNITY_UPDATED';

    await this.auditRepo.record({
      communityId: community._id,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.globalRole,
      action,
      targetEntity: 'Community',
      targetId: community._id.toString(),
      previousValue: previous,
      newValue: {
        name: community.name,
        shortName: community.shortName,
        status: community.status,
        allowedDomains: community.allowedDomains,
      },
      reason: input.reason ?? 'Super Admin update',
      details: `Updated community ${community.name}`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return toCommunityDTO(community);
  }

  public async updateCommunitySettings(
    actor: RequestContext,
    communityId: string,
    input: UpdateCommunitySettingsInput
  ): Promise<CommunityDTO> {
    const community = await this.communityRepo.findById(communityId);
    if (!community) {
      throw new NotFoundError('Community not found');
    }

    const previousSettings = { ...community.settings };
    community.settings = input.settings;
    await community.save();

    await this.auditRepo.record({
      communityId: community._id,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'COMMUNITY_SETTINGS_UPDATED',
      targetEntity: 'Community',
      targetId: community._id.toString(),
      previousValue: previousSettings,
      newValue: input.settings,
      reason: input.reason,
      details: `Expiry: ${input.settings.expiryDays}d, Posts/day: ${input.settings.maxPostsPerDay}, Open claims: ${input.settings.maxOpenClaims}`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return toCommunityDTO(community);
  }

  public async listMembers(communityId: string, search?: string): Promise<CommunityMemberDTO[]> {
    const community = await this.communityRepo.findById(communityId);
    if (!community) {
      throw new NotFoundError('Community not found');
    }

    const memberships = await MembershipModel.find({ communityId: community._id })
      .sort({ createdAt: -1 })
      .lean();

    if (memberships.length === 0) return [];

    const userIds = memberships.map((m) => m.userId);
    const users = await UserModel.find({ _id: { $in: userIds } }).lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    const query = search?.trim().toLowerCase() ?? '';
    const results: CommunityMemberDTO[] = [];

    for (const m of memberships) {
      const user = userMap.get(m.userId.toString());
      if (!user) continue;

      const member: CommunityMemberDTO = {
        id: user._id.toString(),
        displayName: user.displayName,
        email: m.verifiedEmail || user.email,
        role: m.role,
        status: m.status,
        trustScore: user.trustScore,
        initials: user.initials,
        titleOrUnit: user.titleOrUnit,
        joinedAt: m.joinedAt ? new Date(m.joinedAt).toISOString() : null,
      };

      if (query) {
        const hay =
          `${member.displayName} ${member.email} ${member.role} ${member.status}`.toLowerCase();
        if (!hay.includes(query)) continue;
      }

      results.push(member);
    }

    return results;
  }

  public async updateMemberRole(
    actor: RequestContext,
    communityId: string,
    targetUserId: string,
    role: 'member' | 'admin',
    reason: string
  ): Promise<CommunityMemberDTO> {
    if (actor.globalRole !== 'super_admin') {
      throw new ForbiddenError('Only Super Admins can assign or revoke Institution Admin roles');
    }

    const community = await this.communityRepo.findById(communityId);
    if (!community) {
      throw new NotFoundError('Community not found');
    }

    const membership = await MembershipModel.findOne({
      communityId: community._id,
      userId: targetUserId,
    });
    const user = await UserModel.findById(targetUserId);

    if (!membership || !user) {
      throw new NotFoundError('Member not found in this community');
    }

    if (user.role === 'super_admin') {
      throw new BadRequestError(
        'Cannot downgrade a Platform Super Admin via community role endpoint'
      );
    }

    const previousRole = membership.role;
    if (previousRole === role) {
      throw new ConflictError(`Member already holds the "${role}" role`);
    }

    membership.role = role;
    await membership.save();

    // Sync user's global admin capability across active admin memberships
    const adminMembershipCount = await MembershipModel.countDocuments({
      userId: user._id,
      role: 'admin',
      status: 'active',
    });
    user.role = adminMembershipCount > 0 ? 'admin' : 'member';
    await user.save();

    await this.auditRepo.record({
      communityId: community._id,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.globalRole,
      action: 'USER_ROLE_UPDATED',
      targetEntity: 'User',
      targetId: user._id.toString(),
      previousValue: { role: previousRole },
      newValue: { role },
      reason,
      details: `${user.displayName} role changed ${previousRole} -> ${role}`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    if (previousRole === 'admin' && role === 'member') {
      await this.notifyLastAdminIfNeeded(community, actor, `Role changed for ${user.displayName}`);
    }

    return {
      id: user._id.toString(),
      displayName: user.displayName,
      email: membership.verifiedEmail || user.email,
      role: membership.role,
      status: membership.status,
      trustScore: user.trustScore,
      initials: user.initials,
      titleOrUnit: user.titleOrUnit,
      joinedAt: membership.joinedAt ? membership.joinedAt.toISOString() : null,
    };
  }

  public async updateMemberStatus(
    actor: RequestContext,
    communityId: string,
    targetUserId: string,
    status: 'active' | 'suspended',
    reason: string
  ): Promise<CommunityMemberDTO> {
    if (actor.userId === targetUserId && status === 'suspended') {
      throw new BadRequestError('Administrators cannot suspend their own account');
    }

    const community = await this.communityRepo.findById(communityId);
    if (!community) {
      throw new NotFoundError('Community not found');
    }

    const membership = await MembershipModel.findOne({
      communityId: community._id,
      userId: targetUserId,
    });
    const user = await UserModel.findById(targetUserId);

    if (!membership || !user) {
      throw new NotFoundError('Member not found in this community');
    }

    if (user.role === 'super_admin' && actor.globalRole !== 'super_admin') {
      throw new ForbiddenError('Cannot modify Platform Super Admin status');
    }

    if (membership.role === 'admin' && actor.globalRole !== 'super_admin') {
      throw new ForbiddenError('Only Super Admins can suspend or reinstate Institution Admins');
    }

    const previousStatus = membership.status;
    if (previousStatus === status) {
      throw new ConflictError(`Member is already "${status}" in this community`);
    }

    membership.status = status;
    if (status === 'active' && !membership.joinedAt) {
      membership.joinedAt = new Date();
    }
    await membership.save();

    if (previousStatus !== 'active' && status === 'active') {
      await this.communityRepo.incrementMemberCount(community._id, 1);
    } else if (previousStatus === 'active' && status === 'suspended') {
      await this.communityRepo.incrementMemberCount(community._id, -1);
    }

    if (status === 'suspended') {
      // Check whether the user holds active memberships in OTHER communities
      const otherActiveCount = await MembershipModel.countDocuments({
        userId: user._id,
        communityId: { $ne: community._id },
        status: 'active',
      });

      if (otherActiveCount === 0) {
        user.status = 'suspended';
        await user.save();
        await SessionModel.updateMany(
          { userId: user._id, revokedAt: null },
          { $set: { revokedAt: new Date(), revokedReason: 'account_suspended' } }
        );
      } else {
        // Isolate suspension to THIS community without locking out other communities
        await SessionModel.updateMany(
          { userId: user._id, activeCommunityId: community._id, revokedAt: null },
          { $set: { revokedAt: new Date(), revokedReason: 'community_membership_suspended' } }
        );
        if (user.activeCommunityId.toString() === community._id.toString()) {
          const fallback = await MembershipModel.findOne({
            userId: user._id,
            communityId: { $ne: community._id },
            status: 'active',
          });
          if (fallback) {
            user.activeCommunityId = fallback.communityId;
            await user.save();
          }
        }
      }

      if (membership.role === 'admin') {
        await this.notifyLastAdminIfNeeded(community, actor, `Admin ${user.displayName} suspended`);
      }

      await this.emailService.send({
        to: membership.verifiedEmail || user.email,
        subject: `FindIt Notice: Membership suspended in ${community.shortName}`,
        text: `Your membership in ${community.name} has been suspended. Reason: ${reason}`,
        category: 'security_alert',
      });
    } else if (status === 'active') {
      if (user.status !== 'active') {
        user.status = 'active';
        if (!user.emailVerifiedAt) {
          user.emailVerifiedAt = new Date();
        }
        await user.save();
      }
      await this.emailService.send({
        to: membership.verifiedEmail || user.email,
        subject: `FindIt Notice: Membership active in ${community.shortName}`,
        text: `Your membership in ${community.name} is now active. Note: ${reason}`,
        category: 'security_alert',
      });
    }

    const action =
      previousStatus === 'pending' && status === 'active'
        ? 'USER_APPROVED'
        : status === 'suspended'
          ? 'USER_SUSPENDED'
          : 'USER_REINSTATED';

    await this.auditRepo.record({
      communityId: community._id,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action,
      targetEntity: 'User',
      targetId: user._id.toString(),
      previousValue: { status: previousStatus },
      newValue: { status },
      reason,
      details: `${user.displayName} status changed ${previousStatus} -> ${status}`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return {
      id: user._id.toString(),
      displayName: user.displayName,
      email: membership.verifiedEmail || user.email,
      role: membership.role,
      status: membership.status,
      trustScore: user.trustScore,
      initials: user.initials,
      titleOrUnit: user.titleOrUnit,
      joinedAt: membership.joinedAt ? membership.joinedAt.toISOString() : null,
    };
  }

  public async warnMember(
    actor: RequestContext,
    communityId: string,
    targetUserId: string,
    reason: string
  ): Promise<{ warned: true; userId: string }> {
    if (actor.userId === targetUserId) {
      throw new BadRequestError('Administrators cannot warn their own account');
    }

    const community = await this.communityRepo.findById(communityId);
    if (!community) {
      throw new NotFoundError('Community not found');
    }

    const membership = await MembershipModel.findOne({
      communityId: community._id,
      userId: targetUserId,
    });
    const user = await UserModel.findById(targetUserId);
    if (!membership || !user) {
      throw new NotFoundError('Member not found in this community');
    }

    await this.emailService.send({
      to: membership.verifiedEmail || user.email,
      subject: `FindIt Safety Warning (${community.shortName})`,
      text: `You have received a formal warning from the ${community.name} administration. Reason: ${reason}`,
      category: 'security_alert',
    });

    await this.auditRepo.record({
      communityId: community._id,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'USER_WARNED',
      targetEntity: 'User',
      targetId: user._id.toString(),
      reason,
      details: `Issued formal warning to ${user.displayName} in ${community.shortName}`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return { warned: true, userId: user._id.toString() };
  }

  public async lockMemberAccount(
    actor: RequestContext,
    communityId: string,
    targetUserId: string,
    reason: string
  ): Promise<{ locked: true; userId: string }> {
    if (actor.globalRole !== 'super_admin') {
      throw new ForbiddenError('Only Super Admins can globally lock accounts');
    }
    if (actor.userId === targetUserId) {
      throw new BadRequestError('Super Admins cannot lock their own account');
    }

    const community = await this.communityRepo.findById(communityId);
    if (!community) {
      throw new NotFoundError('Community not found');
    }

    const user = await UserModel.findById(targetUserId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }

    const previousStatus = user.status;
    user.status = 'suspended';
    user.lockedUntil = null;
    await user.save();

    await SessionModel.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: 'super_admin_account_lock' } }
    );

    await this.emailService.send({
      to: user.email,
      subject: 'FindIt Security Alert: Account locked by Platform Operations',
      text: `Your FindIt account has been locked by Platform Operations and all sessions were revoked. Reason: ${reason}`,
      category: 'security_alert',
    });

    await this.auditRepo.record({
      communityId: community._id,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.globalRole,
      action: 'ACCOUNT_LOCKED_BY_ADMIN',
      targetEntity: 'User',
      targetId: user._id.toString(),
      previousValue: { status: previousStatus },
      newValue: { status: 'suspended' },
      reason,
      details: `Globally locked ${user.displayName}'s account and revoked all active sessions`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return { locked: true, userId: user._id.toString() };
  }

  public async listAuditLogs(communityId: string, limit = 50): Promise<AuditLogDTO[]> {
    const community = await this.communityRepo.findById(communityId);
    if (!community) {
      throw new NotFoundError('Community not found');
    }
    return this.auditRepo.listByCommunity(communityId, limit);
  }

  public getEmailOutboxCount(): number {
    return this.emailService.getOutbox().length;
  }

  public getConfig(): EnvConfig {
    return this.config;
  }
}
