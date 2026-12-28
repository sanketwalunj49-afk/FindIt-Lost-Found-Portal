import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/http/response.js';
import {
  blockUserSchema,
  communityDirectoryQuerySchema,
  requestDeletionSchema,
  updateConsentSchema,
  updatePreferencesSchema,
  updateProfileSchema,
} from './users.schema.js';
import type { UsersService } from './users.service.js';

export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  public getMe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.usersService.getMyProfile(req.auth!);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  };

  public updateProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = updateProfileSchema.parse(req.body);
      const user = await this.usersService.updateProfile(req.auth!, input);
      sendSuccess(res, { user });
    } catch (err) {
      next(err);
    }
  };

  public updatePreferences = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const input = updatePreferencesSchema.parse(req.body);
      const result = await this.usersService.updatePreferences(req.auth!, input);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public getConsent = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.usersService.getConsent(req.auth!);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public recordConsent = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = updateConsentSchema.parse(req.body);
      const result = await this.usersService.recordConsent(req.auth!, input);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public getMyHistory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const history = await this.usersService.getMyHistory(req.auth!);
      sendSuccess(res, history);
    } catch (err) {
      next(err);
    }
  };

  public exportMyData = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payload = await this.usersService.exportMyData(req.auth!);
      sendSuccess(res, { export: payload });
    } catch (err) {
      next(err);
    }
  };

  public requestDeletion = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const input = requestDeletionSchema.parse(req.body ?? {});
      const result = await this.usersService.requestAccountDeletion(req.auth!, input.reason);
      sendSuccess(res, result, 202);
    } catch (err) {
      next(err);
    }
  };

  public cancelDeletion = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.usersService.cancelAccountDeletion(req.auth!);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public listBlocked = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const blockedUsers = await this.usersService.listBlockedUsers(req.auth!);
      sendSuccess(res, { blockedUsers });
    } catch (err) {
      next(err);
    }
  };

  public blockUser = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = blockUserSchema.parse(req.body);
      const result = await this.usersService.blockUser(req.auth!, input.targetUserId);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public unblockUser = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.usersService.unblockUser(
        req.auth!,
        String(req.params.targetUserId)
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public listDirectory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = communityDirectoryQuerySchema.parse(req.query);
      const members = await this.usersService.listCommunityDirectory(
        req.auth!,
        parsed.search,
        parsed.limit
      );
      sendSuccess(res, { members });
    } catch (err) {
      next(err);
    }
  };

  public getPublicProfile = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const profile = await this.usersService.getPublicProfile(
        req.auth!,
        String(req.params.userId)
      );
      sendSuccess(res, { profile });
    } catch (err) {
      next(err);
    }
  };
}
