import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/http/response.js';
import type { EnvConfig } from '../../config/env.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  joinCommunitySchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  switchCommunitySchema,
  verifyEmailSchema,
} from './auth.schema.js';
import type { AuthService, ClientMetadata } from './auth.service.js';

const REFRESH_COOKIE_NAME = 'findit_refresh';

export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: EnvConfig
  ) {}

  private getClientMeta(req: Request): ClientMetadata {
    return {
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      userAgent: req.header('user-agent') || 'unknown',
    };
  }

  private setRefreshCookie(res: Response, refreshToken: string): void {
    const isSecure = this.config.COOKIE_SECURE ?? this.config.NODE_ENV === 'production';

    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      sameSite: this.config.COOKIE_SAME_SITE,
      secure: isSecure,
      path: `${this.config.API_PREFIX}/auth`,
      maxAge: this.config.REFRESH_TOKEN_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
    });
  }

  private clearRefreshCookie(res: Response): void {
    const isSecure = this.config.COOKIE_SECURE ?? this.config.NODE_ENV === 'production';

    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: this.config.COOKIE_SAME_SITE,
      secure: isSecure,
      path: `${this.config.API_PREFIX}/auth`,
    });
  }

  private extractRefreshToken(req: Request): string | undefined {
    const cookieToken =
      typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string'
        ? req.cookies[REFRESH_COOKIE_NAME]
        : undefined;
    if (cookieToken) {
      return cookieToken;
    }

    const parsed = refreshSchema.safeParse(req.body ?? {});
    return parsed.success ? parsed.data.refreshToken : undefined;
  }

  public register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = registerSchema.parse(req.body);
      const result = await this.authService.register(input, this.getClientMeta(req));

      if (result.autoActivated && result.refreshToken) {
        this.setRefreshCookie(res, result.refreshToken);
      }

      const { devVerificationToken, refreshToken: _rt, ...publicData } = result;
      sendSuccess(
        res,
        publicData,
        201,
        devVerificationToken ? { devVerificationToken } : undefined
      );
    } catch (err) {
      next(err);
    }
  };

  public verifyEmail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = verifyEmailSchema.parse(req.body);
      const session = await this.authService.verifyEmail(input.token, this.getClientMeta(req));
      this.setRefreshCookie(res, session.refreshToken);

      const { refreshToken: _rt, ...clientSession } = session;
      sendSuccess(res, clientSession);
    } catch (err) {
      next(err);
    }
  };

  public resendVerification = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const input = resendVerificationSchema.parse(req.body);
      const result = await this.authService.resendVerification(input);

      const { devVerificationToken, ...publicData } = result;
      sendSuccess(
        res,
        publicData,
        200,
        devVerificationToken ? { devVerificationToken } : undefined
      );
    } catch (err) {
      next(err);
    }
  };

  public login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = loginSchema.parse(req.body);
      const session = await this.authService.login(input, this.getClientMeta(req));
      this.setRefreshCookie(res, session.refreshToken);

      const { refreshToken: _rt, ...clientSession } = session;
      sendSuccess(res, clientSession);
    } catch (err) {
      next(err);
    }
  };

  public adminLogin = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = loginSchema.parse(req.body);
      const session = await this.authService.adminLogin(input, this.getClientMeta(req));
      this.setRefreshCookie(res, session.refreshToken);

      const { refreshToken: _rt, ...clientSession } = session;
      sendSuccess(res, clientSession);
    } catch (err) {
      next(err);
    }
  };

  public changePassword = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const input = changePasswordSchema.parse(req.body);
      const result = await this.authService.changePassword(req.auth!, input);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public refresh = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawRefreshToken = this.extractRefreshToken(req);
      const session = await this.authService.refreshSession(
        rawRefreshToken,
        this.getClientMeta(req)
      );
      this.setRefreshCookie(res, session.refreshToken);

      const { refreshToken: _rt, ...clientSession } = session;
      sendSuccess(res, clientSession);
    } catch (err) {
      this.clearRefreshCookie(res);
      next(err);
    }
  };

  public logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.header('authorization');
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ')
          ? authHeader.slice('Bearer '.length).trim()
          : undefined;

      await this.authService.logout({
        bearerToken,
        rawRefreshToken: this.extractRefreshToken(req),
        meta: this.getClientMeta(req),
      });
      this.clearRefreshCookie(res);
      sendSuccess(res, { loggedOut: true });
    } catch (err) {
      next(err);
    }
  };

  public logoutAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.authService.logoutAll(req.auth!);
      this.clearRefreshCookie(res);
      sendSuccess(res, { loggedOutAll: true });
    } catch (err) {
      next(err);
    }
  };

  public forgotPassword = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const input = forgotPasswordSchema.parse(req.body);
      const result = await this.authService.forgotPassword(input.email);

      const { devResetToken, ...publicData } = result;
      sendSuccess(
        res,
        {
          ...publicData,
          message: 'If an account exists for that email, a password reset link has been sent.',
        },
        200,
        devResetToken ? { devResetToken } : undefined
      );
    } catch (err) {
      next(err);
    }
  };

  public resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = resetPasswordSchema.parse(req.body);
      const result = await this.authService.resetPassword(input, this.getClientMeta(req));
      this.clearRefreshCookie(res);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public me = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.authService.getMe(req.auth!);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  };

  public switchCommunity = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const input = switchCommunitySchema.parse(req.body);
      const result = await this.authService.switchCommunity(req.auth!, input.communityId);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public joinCommunity = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = joinCommunitySchema.parse(req.body);
      const result = await this.authService.joinCommunity(req.auth!, input);
      const { devVerificationToken, ...publicData } = result;
      sendSuccess(
        res,
        publicData,
        201,
        devVerificationToken ? { devVerificationToken } : undefined
      );
    } catch (err) {
      next(err);
    }
  };
}
