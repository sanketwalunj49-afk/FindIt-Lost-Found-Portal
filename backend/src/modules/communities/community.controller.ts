import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/http/response.js';
import {
  createCommunitySchema,
  lockAccountSchema,
  resolveDomainSchema,
  updateCommunitySchema,
  updateCommunitySettingsSchema,
  updateMemberRoleSchema,
  updateMemberStatusSchema,
  warnMemberSchema,
} from './community.schema.js';
import type { CommunityService } from './community.service.js';

export class CommunityController {
  constructor(private readonly communityService: CommunityService) {}

  public listPublic = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const communities = await this.communityService.listPublicCommunities();
      sendSuccess(res, { communities });
    } catch (err) {
      next(err);
    }
  };

  public listAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const includeArchived = req.query.includeArchived !== 'false';
      const communities = await this.communityService.listAllCommunities(
        req.auth!,
        includeArchived
      );
      sendSuccess(res, { communities });
    } catch (err) {
      next(err);
    }
  };

  public resolveByEmail = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const parsed = resolveDomainSchema.parse({ email: req.query.email });
      const result = await this.communityService.resolveByEmail(parsed.email);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = createCommunitySchema.parse(req.body);
      const result = await this.communityService.createCommunity(req.auth!, input);
      const { devInviteToken, ...publicData } = result;
      sendSuccess(res, publicData, 201, devInviteToken ? { devInviteToken } : undefined);
    } catch (err) {
      next(err);
    }
  };

  public update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = updateCommunitySchema.parse(req.body);
      const community = await this.communityService.updateCommunity(
        req.auth!,
        String(req.params.communityId),
        input
      );
      sendSuccess(res, { community });
    } catch (err) {
      next(err);
    }
  };

  public updateSettings = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const input = updateCommunitySettingsSchema.parse(req.body);
      const community = await this.communityService.updateCommunitySettings(
        req.auth!,
        String(req.params.communityId),
        input
      );
      sendSuccess(res, { community });
    } catch (err) {
      next(err);
    }
  };

  public listMembers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const members = await this.communityService.listMembers(
        String(req.params.communityId),
        search
      );
      sendSuccess(res, { members });
    } catch (err) {
      next(err);
    }
  };

  public updateMemberRole = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const input = updateMemberRoleSchema.parse(req.body);
      const member = await this.communityService.updateMemberRole(
        req.auth!,
        String(req.params.communityId),
        String(req.params.userId),
        input.role,
        input.reason
      );
      sendSuccess(res, { member });
    } catch (err) {
      next(err);
    }
  };

  public updateMemberStatus = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const input = updateMemberStatusSchema.parse(req.body);
      const member = await this.communityService.updateMemberStatus(
        req.auth!,
        String(req.params.communityId),
        String(req.params.userId),
        input.status,
        input.reason
      );
      sendSuccess(res, { member });
    } catch (err) {
      next(err);
    }
  };

  public warnMember = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = warnMemberSchema.parse(req.body);
      const result = await this.communityService.warnMember(
        req.auth!,
        String(req.params.communityId),
        String(req.params.userId),
        input.reason
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public lockMemberAccount = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const input = lockAccountSchema.parse(req.body);
      const result = await this.communityService.lockMemberAccount(
        req.auth!,
        String(req.params.communityId),
        String(req.params.userId),
        input.reason
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public listAuditLogs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 50;
      const auditLogs = await this.communityService.listAuditLogs(
        String(req.params.communityId),
        limit
      );
      sendSuccess(res, { auditLogs });
    } catch (err) {
      next(err);
    }
  };
}
