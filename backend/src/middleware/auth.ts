import type { NextFunction, Request, Response } from 'express';
import { assertCommunityId } from '../common/database/tenant-scope.js';
import { ForbiddenError, UnauthorizedError } from '../common/errors/app-error.js';
import { verifyAccessToken } from '../common/security/tokens.js';
import type { UserRole } from '../common/types/api.js';
import type { EnvConfig } from '../config/env.js';
import { MembershipModel } from '../modules/auth/membership.model.js';
import { SessionModel } from '../modules/auth/session.model.js';
import { UserModel } from '../modules/auth/user.model.js';
import { CommunityModel } from '../modules/communities/community.model.js';

export interface AuthMiddleware {
  authenticate: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  requireRole: (...roles: UserRole[]) => (req: Request, res: Response, next: NextFunction) => void;
  requireCommunityAccess: (options?: {
    paramName?: string;
    requireAdmin?: boolean;
  }) => (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

export function createAuthMiddleware(config: EnvConfig): AuthMiddleware {
  const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.header('authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Authentication required', 'MISSING_TOKEN');
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw new UnauthorizedError('Authentication required', 'MISSING_TOKEN');
      }

      const claims = verifyAccessToken(token, config);
      const now = new Date();

      const session = await SessionModel.findById(claims.sid);
      if (!session || session.revokedAt !== null || session.expiresAt <= now) {
        throw new UnauthorizedError('Session has expired or been logged out', 'SESSION_INVALID');
      }

      if (session.userId.toString() !== claims.sub) {
        throw new UnauthorizedError('Session does not match token subject', 'SESSION_INVALID');
      }

      const inactivityLimitMs = config.SESSION_INACTIVITY_TIMEOUT_MINUTES * 60_000;
      if (now.getTime() - session.lastActivityAt.getTime() > inactivityLimitMs) {
        session.revokedAt = now;
        session.revokedReason = 'inactivity';
        await session.save();
        throw new UnauthorizedError('Session expired due to inactivity', 'SESSION_EXPIRED');
      }

      const user = await UserModel.findById(claims.sub);
      if (!user || user.status !== 'active') {
        throw new UnauthorizedError('Account is inactive or suspended', 'ACCOUNT_INACTIVE');
      }

      if (user.lockedUntil && user.lockedUntil > now) {
        throw new UnauthorizedError('Account is temporarily locked', 'ACCOUNT_LOCKED');
      }

      const activeCommunityId = session.activeCommunityId.toString();
      const community = await CommunityModel.findById(activeCommunityId);
      if (!community || community.status !== 'active') {
        throw new ForbiddenError('Active community is unavailable', 'COMMUNITY_UNAVAILABLE');
      }

      const membership = await MembershipModel.findOne({
        userId: user._id,
        communityId: community._id,
      });

      if (user.role !== 'super_admin') {
        if (!membership || membership.status !== 'active') {
          throw new ForbiddenError('Active community membership required', 'MEMBERSHIP_REQUIRED');
        }
      }

      session.lastActivityAt = now;
      await session.save();

      const effectiveRole: UserRole =
        user.role === 'super_admin' ? 'super_admin' : (membership?.role ?? user.role);

      req.auth = Object.freeze({
        requestId: typeof res.locals.requestId === 'string' ? res.locals.requestId : '',
        userId: user._id.toString(),
        sessionId: session._id.toString(),
        activeCommunityId,
        membershipId: membership?._id.toString(),
        globalRole: user.role,
        role: effectiveRole,
        displayName: user.displayName,
        email: user.email,
        ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
        userAgent: req.header('user-agent') || 'unknown',
      });

      next();
    } catch (err) {
      next(err);
    }
  };

  const requireRole =
    (...roles: UserRole[]) =>
    (req: Request, _res: Response, next: NextFunction): void => {
      if (!req.auth) {
        next(new UnauthorizedError('Authentication required'));
        return;
      }

      if (!roles.includes(req.auth.role) && !roles.includes(req.auth.globalRole)) {
        next(new ForbiddenError('You do not have permission to perform this action'));
        return;
      }

      next();
    };

  const requireCommunityAccess =
    (options?: { paramName?: string; requireAdmin?: boolean }) =>
    async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) {
          throw new UnauthorizedError('Authentication required');
        }

        const paramName = options?.paramName ?? 'communityId';
        const targetCommunityId = req.params[paramName];
        if (!targetCommunityId || Array.isArray(targetCommunityId)) {
          throw new ForbiddenError('Community context is required');
        }
        const scopedCommunityId = assertCommunityId(targetCommunityId);

        if (req.auth.globalRole === 'super_admin') {
          next();
          return;
        }

        const membership = await MembershipModel.findOne({
          userId: req.auth.userId,
          communityId: scopedCommunityId,
          status: 'active',
        });

        if (!membership) {
          throw new ForbiddenError('You do not have access to this community');
        }

        if (options?.requireAdmin && membership.role !== 'admin') {
          throw new ForbiddenError('Administrator permissions required for this community');
        }

        next();
      } catch (err) {
        next(err);
      }
    };

  return {
    authenticate,
    requireRole,
    requireCommunityAccess,
  };
}
