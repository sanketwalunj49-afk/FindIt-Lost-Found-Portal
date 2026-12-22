import { createHash, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../errors/app-error.js';
import type { UserRole } from '../types/api.js';
import type { EnvConfig } from '../../config/env.js';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  cid: string;
  role: UserRole;
  jti: string;
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function signAccessToken(
  payload: Omit<AccessTokenPayload, 'jti'>,
  config: EnvConfig
): string {
  const fullPayload: AccessTokenPayload = {
    ...payload,
    jti: randomUUID(),
  };

  return jwt.sign(fullPayload, config.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: config.JWT_ACCESS_EXPIRES_IN_SECONDS,
    issuer: 'findit-backend',
    audience: 'findit-web',
  });
}

export function verifyAccessToken(token: string, config: EnvConfig): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, config.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: 'findit-backend',
      audience: 'findit-web',
    });

    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.sid !== 'string' ||
      typeof decoded.cid !== 'string' ||
      typeof decoded.role !== 'string' ||
      typeof decoded.jti !== 'string'
    ) {
      throw new UnauthorizedError('Invalid access token claims', 'INVALID_TOKEN');
    }

    return {
      sub: decoded.sub,
      sid: decoded.sid,
      cid: decoded.cid,
      role: decoded.role as UserRole,
      jti: decoded.jti,
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      throw err;
    }
    if (err instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Session token expired', 'TOKEN_EXPIRED');
    }
    throw new UnauthorizedError('Invalid access token', 'INVALID_TOKEN');
  }
}
