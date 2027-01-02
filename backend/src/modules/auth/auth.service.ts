import { Types } from 'mongoose';
import type { z } from 'zod';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  LockedError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../../common/errors/app-error.js';
import { hashPassword, verifyPassword } from '../../common/security/password.js';
import {
  generateOpaqueToken,
  hashToken,
  signAccessToken,
  verifyAccessToken,
} from '../../common/security/tokens.js';
import type { EmailService } from '../../common/services/email.service.js';
import type { RequestContext, UserRole } from '../../common/types/api.js';
import type { EnvConfig } from '../../config/env.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import { CommunityModel, type CommunityDocument } from '../communities/community.model.js';
import {
  type CommunityRepository,
  toCommunityDTO,
  type CommunityDTO,
} from '../communities/community.repository.js';
import { AuthTokenModel } from './auth-token.model.js';
import {
  type AuthRepository,
  toMembershipDTO,
  toUserDTO,
  type MembershipDTO,
  type UserDTO,
} from './auth.repository.js';
import type {
  changePasswordSchema,
  joinCommunitySchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
} from './auth.schema.js';
import { MembershipModel } from './membership.model.js';
import { SessionModel } from './session.model.js';
import { UserModel, type UserDocument } from './user.model.js';

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type JoinCommunityInput = z.infer<typeof joinCommunitySchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export interface ClientMetadata {
  ipAddress: string;
  userAgent: string;
}

export interface AuthSessionResponse {
  accessToken: string;
  expiresInSeconds: number;
  refreshToken: string;
  user: UserDTO;
  activeCommunity: CommunityDTO;
  accessibleCommunities: CommunityDTO[];
  memberships: MembershipDTO[];
}

export interface RegisterResult {
  pendingVerificationEmail?: string;
  community: CommunityDTO;
  verificationExpiresAt?: string;
  emailQueued?: boolean;
  devVerificationToken?: string;
  autoActivated?: boolean;
  accessToken?: string;
  expiresInSeconds?: number;
  refreshToken?: string;
  user?: UserDTO;
  activeCommunity?: CommunityDTO;
  accessibleCommunities?: CommunityDTO[];
  memberships?: MembershipDTO[];
}

const DUMMY_PASSWORD_HASH =
  'scrypt$00000000000000000000000000000000$' + '00'.repeat(64);

export class AuthService {
  constructor(
    private readonly authRepo: AuthRepository,
    private readonly communityRepo: CommunityRepository,
    private readonly auditRepo: AuditRepository,
    private readonly emailService: EmailService,
    private readonly config: EnvConfig
  ) {}

  private computeInitials(displayName: string): string {
    const parts = displayName
      .trim()
      .split(/\s+/)
      .map((p) => p[0]?.toUpperCase() || '')
      .filter(Boolean);
    return parts.join('').slice(0, 2) || 'FM';
  }

  private async resolveTargetCommunity(
    email: string,
    requestedCommunityId?: string
  ): Promise<CommunityDocument> {
    const domain = email.split('@')[1]?.toLowerCase() ?? '';
    const activeCommunities = await this.communityRepo.listActive();
    const publicNames = activeCommunities.filter((c) => c.type === 'public').map((c) => c.name);

    if (requestedCommunityId) {
      const community = await this.communityRepo.findById(requestedCommunityId);
      if (!community || community.status !== 'active') {
        throw new NotFoundError('Selected community is unavailable or inactive');
      }

      if (community.type !== 'public') {
        const allowed = community.allowedDomains.map((d) => d.toLowerCase());
        if (!allowed.includes(domain)) {
          const matchingByDomain = await this.communityRepo.findCommunityByDomain(domain);
          const suggestions: string[] = [];
          if (matchingByDomain && matchingByDomain.status === 'active') {
            suggestions.push(`join ${matchingByDomain.name} (matching @${domain})`);
          }
          if (publicNames.length > 0) {
            suggestions.push(`join ${publicNames.join(' or ')}`);
          }
          const suffix = suggestions.length > 0 ? ` You can ${suggestions.join(', or ')}.` : '';
          throw new BadRequestError(
            `Email domain "@${domain}" is not on ${community.name}'s allowed domain list.${suffix}`,
            { allowedDomains: community.allowedDomains, alternatives: suggestions },
            'DOMAIN_NOT_ALLOWED'
          );
        }
      }

      return community;
    }

    const matched = domain ? await this.communityRepo.findCommunityByDomain(domain) : null;
    if (matched && matched.status === 'active') {
      return matched;
    }

    // Default simplified Join Community signups (personal emails like @gmail.com) to University Campus
    const universityCommunity = await CommunityModel.findOne({
      slug: 'comm-univ',
      status: 'active',
    });
    if (universityCommunity) {
      return universityCommunity;
    }

    const publicCommunity = await CommunityModel.findOne({ type: 'public', status: 'active' });
    if (publicCommunity) {
      return publicCommunity;
    }

    throw new BadRequestError(
      `No active community is available for "@${domain}".`,
      { alternatives: publicNames },
      'DOMAIN_NOT_ALLOWED'
    );
  }

  private async buildSessionContext(
    user: UserDocument,
    preferredCommunityId?: Types.ObjectId
  ): Promise<{
    userDto: UserDTO;
    activeCommunity: CommunityDTO;
    accessibleCommunities: CommunityDTO[];
    memberships: MembershipDTO[];
    effectiveRole: UserRole;
  }> {
    const membershipDocs = await this.authRepo.findUserMemberships(user._id);
    const activeMemberships = membershipDocs.filter((m) => m.status === 'active');

    let accessibleCommunities: CommunityDTO[];
    if (user.role === 'super_admin') {
      accessibleCommunities = await this.communityRepo.listActive();
    } else {
      accessibleCommunities = await this.communityRepo.findByIds(
        activeMemberships.map((m) => m.communityId)
      );
      accessibleCommunities = accessibleCommunities.filter((c) => c.status === 'active');
    }

    if (accessibleCommunities.length === 0) {
      throw new ForbiddenError('No active community memberships found for this account');
    }

    const targetId = (preferredCommunityId ?? user.activeCommunityId).toString();
    const activeCommunity =
      accessibleCommunities.find((c) => c.id === targetId) ?? accessibleCommunities[0]!;

    if (user.activeCommunityId.toString() !== activeCommunity.id) {
      user.activeCommunityId = new Types.ObjectId(activeCommunity.id);
      await user.save();
    }

    const activeMembership = activeMemberships.find(
      (m) => m.communityId.toString() === activeCommunity.id
    );
    const effectiveRole: UserRole =
      user.role === 'super_admin' ? 'super_admin' : (activeMembership?.role ?? user.role);

    return {
      userDto: toUserDTO(user, membershipDocs, effectiveRole, true),
      activeCommunity,
      accessibleCommunities,
      memberships: membershipDocs.map(toMembershipDTO),
      effectiveRole,
    };
  }

  private async issueSession(
    user: UserDocument,
    meta: ClientMetadata,
    preferredCommunityId?: Types.ObjectId
  ): Promise<AuthSessionResponse> {
    const context = await this.buildSessionContext(user, preferredCommunityId);
    const rawRefreshToken = generateOpaqueToken(32);
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.config.REFRESH_TOKEN_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000
    );

    const session = await SessionModel.create({
      userId: user._id,
      activeCommunityId: new Types.ObjectId(context.activeCommunity.id),
      refreshTokenHash: hashToken(rawRefreshToken),
      previousRefreshTokenHash: null,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      lastActivityAt: now,
      expiresAt,
      revokedAt: null,
      revokedReason: null,
    });

    const accessToken = signAccessToken(
      {
        sub: user._id.toString(),
        sid: session._id.toString(),
        cid: context.activeCommunity.id,
        role: context.effectiveRole,
      },
      this.config
    );

    return {
      accessToken,
      expiresInSeconds: this.config.JWT_ACCESS_EXPIRES_IN_SECONDS,
      refreshToken: rawRefreshToken,
      user: context.userDto,
      activeCommunity: context.activeCommunity,
      accessibleCommunities: context.accessibleCommunities,
      memberships: context.memberships,
    };
  }

  public async register(input: RegisterInput, meta: ClientMetadata): Promise<RegisterResult> {
    if (input.honeypot && input.honeypot.trim().length > 0) {
      throw new BadRequestError(
        'Automated registration submission rejected',
        undefined,
        'BOT_DETECTED'
      );
    }

    const email = input.email.trim().toLowerCase();
    const existing = await this.authRepo.findUserByEmail(email);

    if (existing) {
      if (existing.status === 'pending') {
        throw new ConflictError(
          'An account with this email is already pending verification. Please check your inbox or resend verification.',
          { pendingVerificationEmail: email },
          'EMAIL_PENDING_VERIFICATION'
        );
      }
      throw new ConflictError(
        'An account with this email already exists. Please sign in or reset your password.',
        undefined,
        'EMAIL_ALREADY_REGISTERED'
      );
    }

    const community = await this.resolveTargetCommunity(email, input.communityId);
    const passwordHash = await hashPassword(input.password);
    const now = new Date();
    const autoActivatePublic =
      this.config.EMAIL_TRANSPORT !== 'smtp' &&
      (community.type === 'public' || !input.communityId);

    const user = await UserModel.create({
      displayName: input.fullName.trim(),
      email,
      secondaryCommunityEmails: [],
      passwordHash,
      role: 'member',
      activeCommunityId: community._id,
      status: autoActivatePublic ? 'active' : 'pending',
      trustScore: 80,
      initials: this.computeInitials(input.fullName),
      titleOrUnit: `${community.shortName} Member`,
      phoneNumber: input.phoneNumber ?? null,
      consentVersion: input.consentVersion,
      consentTimestamp: now,
      emailVerifiedAt: autoActivatePublic ? now : null,
    });

    await MembershipModel.create({
      userId: user._id,
      communityId: community._id,
      role: 'member',
      status: autoActivatePublic ? 'active' : 'pending',
      verifiedEmail: email,
      joinedAt: autoActivatePublic ? now : null,
    });

    if (autoActivatePublic) {
      await this.communityRepo.incrementMemberCount(community._id, 1);

      await this.auditRepo.record({
        communityId: community._id,
        actorId: user._id,
        actorName: user.displayName,
        actorRole: 'member',
        action: 'MEMBER_REGISTERED',
        targetEntity: 'User',
        targetId: user._id.toString(),
        details: `Public community member registered and activated with privacy consent ${input.consentVersion}.`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      const session = await this.issueSession(user, meta, community._id);
      return {
        community: session.activeCommunity,
        autoActivated: true,
        ...session,
      };
    }

    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(
      now.getTime() + this.config.VERIFICATION_TOKEN_EXPIRES_HOURS * 60 * 60 * 1000
    );

    await AuthTokenModel.create({
      userId: user._id,
      communityId: community._id,
      email,
      purpose: 'verify_email',
      tokenHash: hashToken(rawToken),
      expiresAt,
      usedAt: null,
      createdAt: now,
    });

    const verifyUrl = `${this.config.APP_URL}/#/verify-email?token=${encodeURIComponent(rawToken)}`;
    const emailResult = await this.emailService.send({
      to: email,
      subject: `Verify your ${community.shortName} email for FindIt`,
      text: `Welcome to FindIt (${community.name}). Verify your email using this link within ${this.config.VERIFICATION_TOKEN_EXPIRES_HOURS} hours: ${verifyUrl}`,
      category: 'verification',
      previewToken: rawToken,
    });

    await this.auditRepo.record({
      communityId: community._id,
      actorId: user._id,
      actorName: user.displayName,
      actorRole: 'member',
      action: 'CONSENT_RECORDED',
      targetEntity: 'User',
      targetId: user._id.toString(),
      details: `Pending account registered with privacy consent ${input.consentVersion}.`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const result: RegisterResult = {
      pendingVerificationEmail: email,
      community: toCommunityDTO(community),
      verificationExpiresAt: expiresAt.toISOString(),
      ...(emailResult.queuedForRetry ? { emailQueued: true } : {}),
    };

    if (this.config.NODE_ENV !== 'production' && this.config.EMAIL_TRANSPORT === 'dev') {
      result.devVerificationToken = rawToken;
    }

    return result;
  }

  public async verifyEmail(
    rawToken: string,
    meta: ClientMetadata
  ): Promise<AuthSessionResponse & { purpose: 'verify_email' | 'join_community' }> {
    const tokenDoc = await this.authRepo.findTokenByHash(hashToken(rawToken.trim()));

    if (
      !tokenDoc ||
      (tokenDoc.purpose !== 'verify_email' && tokenDoc.purpose !== 'join_community')
    ) {
      throw new BadRequestError(
        'Invalid verification link or token',
        undefined,
        'INVALID_VERIFICATION_TOKEN'
      );
    }

    if (tokenDoc.usedAt !== null) {
      throw new BadRequestError(
        'This verification link has already been used.',
        undefined,
        'VERIFICATION_TOKEN_USED'
      );
    }

    const now = new Date();
    if (tokenDoc.expiresAt <= now) {
      throw new BadRequestError(
        'This verification link has expired. Please request a new verification email.',
        undefined,
        'VERIFICATION_TOKEN_EXPIRED'
      );
    }

    const targetCommunity = await CommunityModel.findById(tokenDoc.communityId);
    if (!targetCommunity || targetCommunity.status !== 'active') {
      throw new ForbiddenError(
        'The community for this verification link is currently inactive or suspended.',
        'COMMUNITY_UNAVAILABLE'
      );
    }

    const consumed = await this.authRepo.consumeTokenAtomically(tokenDoc._id);
    if (!consumed) {
      throw new BadRequestError(
        'This verification link has already been used.',
        undefined,
        'VERIFICATION_TOKEN_USED'
      );
    }

    const user = await UserModel.findById(tokenDoc.userId);
    if (!user) {
      throw new NotFoundError('Account associated with this verification token no longer exists');
    }

    if (user.status === 'suspended') {
      throw new ForbiddenError('This account is suspended. Contact an administrator.');
    }

    const membership = await this.authRepo.findMembership(user._id, tokenDoc.communityId);
    if (!membership) {
      throw new NotFoundError('Community membership record not found');
    }

    const wasActive = membership.status === 'active';
    membership.status = 'active';
    membership.joinedAt = membership.joinedAt ?? now;
    await membership.save();

    if (!wasActive) {
      await this.communityRepo.incrementMemberCount(tokenDoc.communityId, 1);
    }

    if (tokenDoc.purpose === 'verify_email') {
      user.status = 'active';
      user.emailVerifiedAt = now;
      await user.save();

      await this.auditRepo.record({
        communityId: tokenDoc.communityId,
        actorId: user._id,
        actorName: user.displayName,
        actorRole: membership.role,
        action: 'EMAIL_VERIFIED',
        targetEntity: 'User',
        targetId: user._id.toString(),
        details: 'Single-use verification token confirmed; account and membership activated.',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    } else {
      if (
        !user.secondaryCommunityEmails.includes(tokenDoc.email) &&
        tokenDoc.email !== user.email
      ) {
        user.secondaryCommunityEmails.push(tokenDoc.email);
      }
      user.activeCommunityId = tokenDoc.communityId;
      await user.save();

      await this.auditRepo.record({
        communityId: tokenDoc.communityId,
        actorId: user._id,
        actorName: user.displayName,
        actorRole: membership.role,
        action: 'COMMUNITY_JOINED',
        targetEntity: 'Membership',
        targetId: membership._id.toString(),
        details: `Verified secondary email to join community.`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }

    const session = await this.issueSession(user, meta, tokenDoc.communityId);
    return {
      ...session,
      purpose: tokenDoc.purpose,
    };
  }

  public async resendVerification(
    input: ResendVerificationInput
  ): Promise<{
    sent: boolean;
    emailQueued?: boolean;
    expiresAt?: string;
    devVerificationToken?: string;
  }> {
    const email = input.email.trim().toLowerCase();
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    const recent = await this.authRepo.countRecentTokens(email, input.purpose, oneHourAgo);
    if (recent.latestCreatedAt) {
      const secondsSinceLast = Math.floor(
        (now.getTime() - recent.latestCreatedAt.getTime()) / 1000
      );
      if (secondsSinceLast < this.config.VERIFICATION_RESEND_COOLDOWN_SECONDS) {
        const waitSeconds = this.config.VERIFICATION_RESEND_COOLDOWN_SECONDS - secondsSinceLast;
        throw new TooManyRequestsError(
          `Please wait ${waitSeconds} seconds before requesting another verification email.`,
          waitSeconds,
          'RESEND_COOLDOWN'
        );
      }
    }

    if (recent.count >= this.config.VERIFICATION_RESEND_MAX_PER_HOUR) {
      throw new TooManyRequestsError(
        `Verification resend limit reached (max ${this.config.VERIFICATION_RESEND_MAX_PER_HOUR} per hour).`,
        3600,
        'RESEND_LIMIT_EXCEEDED'
      );
    }

    let user: UserDocument | null = null;
    let communityId: Types.ObjectId | null = null;

    if (input.purpose === 'verify_email') {
      user = await this.authRepo.findUserByEmail(email);
      if (!user) {
        // Avoid enumerating unregistered emails
        return { sent: true };
      }
      if (user.status === 'active') {
        throw new BadRequestError('This email address is already verified. Please sign in.');
      }
      if (user.status === 'suspended') {
        throw new ForbiddenError('This account is suspended.');
      }
      communityId = user.activeCommunityId;
    } else {
      const pendingMembership = await MembershipModel.findOne({
        verifiedEmail: email,
        status: 'pending',
      });
      if (!pendingMembership) {
        return { sent: true };
      }
      user = await UserModel.findById(pendingMembership.userId);
      if (!user) {
        return { sent: true };
      }
      communityId = pendingMembership.communityId;
    }

    const community = await CommunityModel.findById(communityId);
    if (!community || community.status !== 'active') {
      throw new NotFoundError('Associated community is unavailable');
    }

    await this.authRepo.invalidateUnusedTokens(email, input.purpose);

    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(
      now.getTime() + this.config.VERIFICATION_TOKEN_EXPIRES_HOURS * 60 * 60 * 1000
    );

    await AuthTokenModel.create({
      userId: user._id,
      communityId: community._id,
      email,
      purpose: input.purpose,
      tokenHash: hashToken(rawToken),
      expiresAt,
      usedAt: null,
      createdAt: now,
    });

    const verifyUrl = `${this.config.APP_URL}/#/verify-email?token=${encodeURIComponent(rawToken)}`;
    const emailResult = await this.emailService.send({
      to: email,
      subject: `Verify your ${community.shortName} email for FindIt`,
      text: `Use this single-use verification link within ${this.config.VERIFICATION_TOKEN_EXPIRES_HOURS} hours: ${verifyUrl}`,
      category: 'verification',
      previewToken: rawToken,
    });

    const result: {
      sent: boolean;
      emailQueued?: boolean;
      expiresAt: string;
      devVerificationToken?: string;
    } = {
      sent: true,
      expiresAt: expiresAt.toISOString(),
      ...(emailResult.queuedForRetry ? { emailQueued: true } : {}),
    };
    if (this.config.NODE_ENV !== 'production' && this.config.EMAIL_TRANSPORT === 'dev') {
      result.devVerificationToken = rawToken;
    }
    return result;
  }

  public async login(input: LoginInput, meta: ClientMetadata): Promise<AuthSessionResponse> {
    if (input.honeypot && input.honeypot.trim().length > 0) {
      throw new BadRequestError('Automated login submission rejected', undefined, 'BOT_DETECTED');
    }

    const email = input.email.trim().toLowerCase();
    const user = await this.authRepo.findUserByEmail(email, true);

    if (!user) {
      // Mitigate timing-based email enumeration
      await verifyPassword(input.password, DUMMY_PASSWORD_HASH).catch(() => false);
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      const remainingSeconds = Math.max(
        1,
        Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 1000)
      );
      throw new LockedError(
        `Account temporarily locked due to too many failed login attempts. Try again in ${Math.ceil(remainingSeconds / 60)} minute(s).`,
        remainingSeconds,
        'ACCOUNT_LOCKED'
      );
    }

    const passwordValid = await verifyPassword(input.password, user.passwordHash);
    if (!passwordValid) {
      user.failedLoginAttempts += 1;

      if (user.failedLoginAttempts >= this.config.AUTH_LOCKOUT_MAX_ATTEMPTS) {
        const lockMinutes = this.config.AUTH_LOCKOUT_DURATION_MINUTES;
        user.lockedUntil = new Date(now.getTime() + lockMinutes * 60_000);
        await user.save();

        await this.emailService.send({
          to: user.email,
          subject: 'FindIt Security Alert: Account temporarily locked',
          text: `Your FindIt account was temporarily locked for ${lockMinutes} minutes after ${this.config.AUTH_LOCKOUT_MAX_ATTEMPTS} consecutive failed sign-in attempts.`,
          category: 'security_alert',
        });

        await this.auditRepo.record({
          communityId: user.activeCommunityId,
          actorId: user._id,
          actorName: user.displayName,
          actorRole: user.role,
          action: 'LOGIN_LOCKED',
          targetEntity: 'User',
          targetId: user._id.toString(),
          details: `Account locked for ${lockMinutes} minutes after ${user.failedLoginAttempts} failed attempts.`,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });

        throw new LockedError(
          `Account temporarily locked for ${lockMinutes} minutes after repeated failed login attempts.`,
          lockMinutes * 60,
          'ACCOUNT_LOCKED'
        );
      }

      await user.save();

      await this.auditRepo.record({
        communityId: user.activeCommunityId,
        actorId: user._id,
        actorName: user.displayName,
        actorRole: user.role,
        action: 'LOGIN_FAILED',
        targetEntity: 'User',
        targetId: user._id.toString(),
        details: `Failed login attempt (${user.failedLoginAttempts}/${this.config.AUTH_LOCKOUT_MAX_ATTEMPTS}).`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (user.status === 'pending') {
      throw new ForbiddenError(
        'Account is pending email verification. Please verify your email address before signing in.',
        'EMAIL_NOT_VERIFIED'
      );
    }

    if (user.status === 'suspended') {
      throw new ForbiddenError(
        'This account has been suspended by an administrator.',
        'ACCOUNT_SUSPENDED'
      );
    }

    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await user.save();

    const sessionResponse = await this.issueSession(user, meta);

    await this.auditRepo.record({
      communityId: sessionResponse.activeCommunity.id,
      actorId: user._id,
      actorName: user.displayName,
      actorRole: sessionResponse.user.role,
      action: 'LOGIN_SUCCESS',
      targetEntity: 'User',
      targetId: user._id.toString(),
      details: `Authenticated session started in ${sessionResponse.activeCommunity.shortName}.`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return sessionResponse;
  }

  public async adminLogin(input: LoginInput, meta: ClientMetadata): Promise<AuthSessionResponse> {
    const sessionResponse = await this.login(input, meta);

    if (sessionResponse.user.role !== 'admin' && sessionResponse.user.role !== 'super_admin') {
      const claims = verifyAccessToken(sessionResponse.accessToken, this.config);
      await SessionModel.updateOne(
        { _id: new Types.ObjectId(claims.sid), revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: 'non_admin_portal_access_denied' } }
      );
      throw new ForbiddenError(
        'Access denied. Only authorized administrator accounts can sign in through the Admin Portal.',
        'ADMIN_ROLE_REQUIRED'
      );
    }

    return sessionResponse;
  }

  public async changePassword(
    actor: RequestContext,
    input: ChangePasswordInput
  ): Promise<{ user: UserDTO; mustChangePassword: boolean }> {
    const user = await UserModel.findById(actor.userId).select('+passwordHash');
    if (!user) {
      throw new NotFoundError('Account not found');
    }

    const currentValid = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!currentValid) {
      throw new UnauthorizedError('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
    }

    user.passwordHash = await hashPassword(input.newPassword);
    user.mustChangePassword = false;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await user.save();

    // Revoke other active sessions while preserving the caller's current session
    await SessionModel.updateMany(
      {
        userId: user._id,
        _id: { $ne: new Types.ObjectId(actor.sessionId) },
        revokedAt: null,
      },
      { $set: { revokedAt: new Date(), revokedReason: 'password_changed' } }
    );

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: user._id,
      actorName: user.displayName,
      actorRole: actor.role,
      action: 'PASSWORD_CHANGED',
      targetEntity: 'User',
      targetId: user._id.toString(),
      details: 'Password updated securely (other active sessions revoked).',
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const memberships = await this.authRepo.findUserMemberships(user._id);
    return {
      user: toUserDTO(user, memberships, actor.role),
      mustChangePassword: false,
    };
  }

  public async refreshSession(
    rawRefreshToken: string | undefined,
    meta: ClientMetadata
  ): Promise<AuthSessionResponse> {
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token is missing', 'MISSING_REFRESH_TOKEN');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const now = new Date();
    const session = await this.authRepo.findSessionByRefreshHash(tokenHash);

    if (!session) {
      const reusedSession = await this.authRepo.findSessionByPreviousRefreshHash(tokenHash);
      if (reusedSession && reusedSession.revokedAt === null) {
        reusedSession.revokedAt = now;
        reusedSession.revokedReason = 'refresh_token_reuse';
        await reusedSession.save();

        const compromisedUser = await this.authRepo.findUserById(reusedSession.userId.toString());
        await this.auditRepo.record({
          communityId: reusedSession.activeCommunityId,
          actorId: reusedSession.userId,
          actorName: compromisedUser?.displayName ?? 'Unknown User',
          actorRole: compromisedUser?.role ?? 'system',
          action: 'REFRESH_TOKEN_REUSE_DETECTED',
          targetEntity: 'Session',
          targetId: reusedSession._id.toString(),
          details: 'Rotated refresh token replay detected; session immediately revoked.',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
      }
      throw new UnauthorizedError('Invalid or rotated refresh token', 'SESSION_INVALID');
    }

    if (session.revokedAt !== null || session.expiresAt <= now) {
      throw new UnauthorizedError('Session has expired or been revoked', 'SESSION_INVALID');
    }

    const inactivityLimitMs = this.config.SESSION_INACTIVITY_TIMEOUT_MINUTES * 60_000;
    if (now.getTime() - session.lastActivityAt.getTime() > inactivityLimitMs) {
      session.revokedAt = now;
      session.revokedReason = 'inactivity';
      await session.save();
      throw new UnauthorizedError('Session expired due to inactivity', 'SESSION_EXPIRED');
    }

    const user = await UserModel.findById(session.userId);
    if (!user || user.status !== 'active') {
      session.revokedAt = now;
      session.revokedReason = 'account_inactive';
      await session.save();
      throw new UnauthorizedError('Account is inactive or suspended', 'ACCOUNT_INACTIVE');
    }

    const context = await this.buildSessionContext(user, session.activeCommunityId);
    const nextRefreshToken = generateOpaqueToken(32);

    session.previousRefreshTokenHash = session.refreshTokenHash;
    session.refreshTokenHash = hashToken(nextRefreshToken);
    session.activeCommunityId = new Types.ObjectId(context.activeCommunity.id);
    session.lastActivityAt = now;
    session.ipAddress = meta.ipAddress;
    session.userAgent = meta.userAgent;
    await session.save();

    const accessToken = signAccessToken(
      {
        sub: user._id.toString(),
        sid: session._id.toString(),
        cid: context.activeCommunity.id,
        role: context.effectiveRole,
      },
      this.config
    );

    return {
      accessToken,
      expiresInSeconds: this.config.JWT_ACCESS_EXPIRES_IN_SECONDS,
      refreshToken: nextRefreshToken,
      user: context.userDto,
      activeCommunity: context.activeCommunity,
      accessibleCommunities: context.accessibleCommunities,
      memberships: context.memberships,
    };
  }

  public async logout(options: {
    bearerToken?: string;
    rawRefreshToken?: string;
    meta: ClientMetadata;
  }): Promise<void> {
    const now = new Date();
    let session = null;

    if (options.bearerToken) {
      try {
        const claims = verifyAccessToken(options.bearerToken, this.config);
        session = await this.authRepo.findSessionById(claims.sid);
      } catch {
        // Ignore expired/invalid bearer token during logout and fall back to refresh token
      }
    }

    if (!session && options.rawRefreshToken) {
      session = await this.authRepo.findSessionByRefreshHash(hashToken(options.rawRefreshToken));
    }

    if (session && session.revokedAt === null) {
      session.revokedAt = now;
      session.revokedReason = 'user_logout';
      await session.save();

      const user = await this.authRepo.findUserById(session.userId.toString());
      if (user) {
        await this.auditRepo.record({
          communityId: session.activeCommunityId,
          actorId: user._id,
          actorName: user.displayName,
          actorRole: user.role,
          action: 'LOGOUT',
          targetEntity: 'Session',
          targetId: session._id.toString(),
          details: 'Session invalidated server-side on explicit logout.',
          ipAddress: options.meta.ipAddress,
          userAgent: options.meta.userAgent,
        });
      }
    }
  }

  public async logoutAll(actor: RequestContext): Promise<void> {
    await this.authRepo.revokeAllUserSessions(actor.userId, 'logout_all');
    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'LOGOUT_ALL',
      targetEntity: 'User',
      targetId: actor.userId,
      details: 'All active sessions invalidated server-side.',
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });
  }

  public async forgotPassword(
    emailInput: string
  ): Promise<{ accepted: true; emailQueued?: boolean; devResetToken?: string }> {
    const email = emailInput.trim().toLowerCase();
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    const recent = await this.authRepo.countRecentTokens(email, 'reset_password', oneHourAgo);
    if (recent.count >= this.config.VERIFICATION_RESEND_MAX_PER_HOUR) {
      throw new TooManyRequestsError(
        `Password reset request limit reached (max ${this.config.VERIFICATION_RESEND_MAX_PER_HOUR} per hour).`,
        3600,
        'RESET_LIMIT_EXCEEDED'
      );
    }

    const user = await this.authRepo.findUserByEmail(email);

    if (!user || user.status === 'suspended') {
      // Generic response prevents email enumeration
      return { accepted: true };
    }

    await this.authRepo.invalidateUnusedTokens(email, 'reset_password');

    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(
      now.getTime() + this.config.PASSWORD_RESET_TOKEN_EXPIRES_MINUTES * 60_000
    );

    await AuthTokenModel.create({
      userId: user._id,
      communityId: user.activeCommunityId,
      email,
      purpose: 'reset_password',
      tokenHash: hashToken(rawToken),
      expiresAt,
      usedAt: null,
      createdAt: now,
    });

    const resetUrl = `${this.config.APP_URL}/#/reset-password?token=${encodeURIComponent(rawToken)}`;
    const emailResult = await this.emailService.send({
      to: email,
      subject: 'Reset your FindIt password',
      text: `Use this single-use password reset link within ${this.config.PASSWORD_RESET_TOKEN_EXPIRES_MINUTES} minutes: ${resetUrl}`,
      category: 'password_reset',
      previewToken: rawToken,
    });

    const response: { accepted: true; emailQueued?: boolean; devResetToken?: string } = {
      accepted: true,
      ...(emailResult.queuedForRetry ? { emailQueued: true } : {}),
    };
    if (this.config.NODE_ENV !== 'production' && this.config.EMAIL_TRANSPORT === 'dev') {
      response.devResetToken = rawToken;
    }
    return response;
  }

  public async resetPassword(
    input: ResetPasswordInput,
    meta: ClientMetadata
  ): Promise<{ reset: true }> {
    const tokenDoc = await this.authRepo.findTokenByHash(hashToken(input.token.trim()));

    if (!tokenDoc || tokenDoc.purpose !== 'reset_password') {
      throw new BadRequestError(
        'Invalid password reset link or token',
        undefined,
        'INVALID_RESET_TOKEN'
      );
    }

    if (tokenDoc.usedAt !== null) {
      throw new BadRequestError(
        'This password reset link has already been used.',
        undefined,
        'RESET_TOKEN_USED'
      );
    }

    const now = new Date();
    if (tokenDoc.expiresAt <= now) {
      throw new BadRequestError(
        'This password reset link has expired. Please request a new one.',
        undefined,
        'RESET_TOKEN_EXPIRED'
      );
    }

    const tokenUser = await UserModel.findById(tokenDoc.userId);
    if (!tokenUser) {
      throw new NotFoundError('User account not found');
    }
    if (tokenUser.status === 'suspended') {
      throw new ForbiddenError('Suspended accounts cannot reset passwords');
    }
    if (tokenUser.status === 'pending') {
      const targetCommunity = await CommunityModel.findById(tokenDoc.communityId);
      if (!targetCommunity || targetCommunity.status !== 'active') {
        throw new ForbiddenError(
          'Associated community is inactive or suspended.',
          'COMMUNITY_UNAVAILABLE'
        );
      }
    }

    const consumed = await this.authRepo.consumeTokenAtomically(tokenDoc._id);
    if (!consumed) {
      throw new BadRequestError(
        'This password reset link has already been used.',
        undefined,
        'RESET_TOKEN_USED'
      );
    }

    const user = tokenUser;

    user.passwordHash = await hashPassword(input.newPassword);
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    if (user.status === 'pending') {
      user.status = 'active';
      user.emailVerifiedAt = now;
      const membership = await this.authRepo.findMembership(user._id, tokenDoc.communityId);
      if (membership && membership.status !== 'active') {
        membership.status = 'active';
        membership.joinedAt = membership.joinedAt ?? now;
        await membership.save();
        await this.communityRepo.incrementMemberCount(tokenDoc.communityId, 1);
      }
      await this.auditRepo.record({
        communityId: tokenDoc.communityId,
        actorId: user._id,
        actorName: user.displayName,
        actorRole: membership?.role ?? user.role,
        action: 'EMAIL_VERIFIED',
        targetEntity: 'User',
        targetId: user._id.toString(),
        details: 'Account activated via single-use password setup/reset link.',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }
    await user.save();

    // FR-AUTH-07: password reset invalidates all existing sessions
    await this.authRepo.revokeAllUserSessions(user._id, 'password_reset');

    await this.auditRepo.record({
      communityId: user.activeCommunityId,
      actorId: user._id,
      actorName: user.displayName,
      actorRole: user.role,
      action: 'PASSWORD_RESET',
      targetEntity: 'User',
      targetId: user._id.toString(),
      details: 'Password updated via single-use reset token; all prior sessions invalidated.',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { reset: true };
  }

  public async getMe(actor: RequestContext): Promise<{
    user: UserDTO;
    activeCommunity: CommunityDTO;
    accessibleCommunities: CommunityDTO[];
    memberships: MembershipDTO[];
  }> {
    const user = await this.authRepo.findUserById(actor.userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    const ctx = await this.buildSessionContext(user, new Types.ObjectId(actor.activeCommunityId));
    return {
      user: ctx.userDto,
      activeCommunity: ctx.activeCommunity,
      accessibleCommunities: ctx.accessibleCommunities,
      memberships: ctx.memberships,
    };
  }

  public async switchCommunity(
    actor: RequestContext,
    targetCommunityId: string
  ): Promise<Omit<AuthSessionResponse, 'refreshToken'>> {
    const targetCommunity = await this.communityRepo.findById(targetCommunityId);
    if (!targetCommunity || targetCommunity.status !== 'active') {
      throw new NotFoundError('Target community not found or inactive');
    }

    const user = await this.authRepo.findUserById(actor.userId);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedError('User is not active');
    }

    if (user.role !== 'super_admin') {
      const membership = await this.authRepo.findMembership(user._id, targetCommunity._id);
      if (!membership || membership.status !== 'active') {
        throw new ForbiddenError('You do not have an active membership in this community');
      }
    }

    user.activeCommunityId = targetCommunity._id;
    await user.save();

    await SessionModel.updateOne(
      { _id: actor.sessionId, revokedAt: null },
      { $set: { activeCommunityId: targetCommunity._id, lastActivityAt: new Date() } }
    );

    const ctx = await this.buildSessionContext(user, targetCommunity._id);
    const accessToken = signAccessToken(
      {
        sub: user._id.toString(),
        sid: actor.sessionId,
        cid: ctx.activeCommunity.id,
        role: ctx.effectiveRole,
      },
      this.config
    );

    return {
      accessToken,
      expiresInSeconds: this.config.JWT_ACCESS_EXPIRES_IN_SECONDS,
      user: ctx.userDto,
      activeCommunity: ctx.activeCommunity,
      accessibleCommunities: ctx.accessibleCommunities,
      memberships: ctx.memberships,
    };
  }

  public async joinCommunity(
    actor: RequestContext,
    input: JoinCommunityInput
  ): Promise<{
    pendingEmail: string;
    community: CommunityDTO;
    emailQueued?: boolean;
    devVerificationToken?: string;
  }> {
    const community = await this.resolveTargetCommunity(input.email, input.communityId);
    const normalizedEmail = input.email.trim().toLowerCase();

    const existingMembership = await this.authRepo.findMembership(actor.userId, community._id);
    if (existingMembership && existingMembership.status === 'active') {
      throw new ConflictError('You are already an active member of this community');
    }

    const emailOwner = await this.authRepo.findUserByAnyEmail(normalizedEmail);
    if (emailOwner && emailOwner._id.toString() !== actor.userId) {
      throw new ConflictError('This email address is already registered to another account');
    }

    const activeSecondaryOwner = await MembershipModel.findOne({
      verifiedEmail: normalizedEmail,
      status: 'active',
      userId: { $ne: new Types.ObjectId(actor.userId) },
    });
    if (activeSecondaryOwner) {
      throw new ConflictError('This email address is already verified by another account');
    }

    await MembershipModel.findOneAndUpdate(
      { userId: actor.userId, communityId: community._id },
      {
        $set: {
          role: 'member',
          status: 'pending',
          verifiedEmail: normalizedEmail,
        },
      },
      { upsert: true, new: true }
    );

    await this.authRepo.invalidateUnusedTokens(normalizedEmail, 'join_community');

    const now = new Date();
    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(
      now.getTime() + this.config.VERIFICATION_TOKEN_EXPIRES_HOURS * 60 * 60 * 1000
    );

    await AuthTokenModel.create({
      userId: new Types.ObjectId(actor.userId),
      communityId: community._id,
      email: normalizedEmail,
      purpose: 'join_community',
      tokenHash: hashToken(rawToken),
      expiresAt,
      usedAt: null,
      createdAt: now,
    });

    const verifyUrl = `${this.config.APP_URL}/#/verify-email?token=${encodeURIComponent(rawToken)}`;
    const emailResult = await this.emailService.send({
      to: normalizedEmail,
      subject: `Verify your email to join ${community.name} on FindIt`,
      text: `Confirm your secondary email to join ${community.name} within ${this.config.VERIFICATION_TOKEN_EXPIRES_HOURS} hours: ${verifyUrl}`,
      category: 'verification',
      previewToken: rawToken,
    });

    const result: {
      pendingEmail: string;
      community: CommunityDTO;
      emailQueued?: boolean;
      devVerificationToken?: string;
    } = {
      pendingEmail: normalizedEmail,
      community: toCommunityDTO(community),
      ...(emailResult.queuedForRetry ? { emailQueued: true } : {}),
    };

    if (this.config.NODE_ENV !== 'production' && this.config.EMAIL_TRANSPORT === 'dev') {
      result.devVerificationToken = rawToken;
    }

    return result;
  }
}
