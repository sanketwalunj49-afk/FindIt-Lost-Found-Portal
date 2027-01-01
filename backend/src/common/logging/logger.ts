import pino, { type Logger, type LoggerOptions } from 'pino';

export type AppLogger = Logger;

/**
 * Redact secrets, credentials, and private user fields per architecture privacy/observability rules.
 */
const REDACTED_PATHS = [
  'password',
  'currentPassword',
  'confirmPassword',
  'newPassword',
  'passwordHash',
  'INITIAL_ADMIN_PASSWORD',
  'token',
  'accessToken',
  'refreshToken',
  'devVerificationToken',
  'devResetToken',
  'devInviteToken',
  'authorization',
  'cookie',
  'secret',
  'avatarUrl',
  'avatarDataUrl',
  'dataUrl',
  'privateIdentifyingDetail',
  'answerToQuestion',
  'uniqueIdentifierDesc',
  'req.headers.authorization',
  'req.headers.cookie',
  '*.password',
  '*.currentPassword',
  '*.confirmPassword',
  '*.newPassword',
  '*.passwordHash',
  '*.INITIAL_ADMIN_PASSWORD',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.devVerificationToken',
  '*.devResetToken',
  '*.devInviteToken',
  '*.secret',
  '*.avatarUrl',
  '*.avatarDataUrl',
  '*.dataUrl',
  '*.privateIdentifyingDetail',
  '*.answerToQuestion',
  '*.uniqueIdentifierDesc',
  'phoneNumber',
  '*.phoneNumber',
];

export interface CreateLoggerOptions {
  level?: LoggerOptions['level'];
  environment?: string;
  service?: string;
}

export function createLogger(options?: CreateLoggerOptions): AppLogger {
  return pino({
    level: options?.level ?? 'info',
    base: {
      service: options?.service ?? 'findit-backend',
      environment: options?.environment ?? 'development',
    },
    redact: {
      paths: REDACTED_PATHS,
      censor: '[REDACTED]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

let defaultLogger: AppLogger | null = null;

export function initLogger(options?: CreateLoggerOptions): AppLogger {
  defaultLogger = createLogger(options);
  return defaultLogger;
}

export function getLogger(): AppLogger {
  if (!defaultLogger) {
    defaultLogger = createLogger({
      level: 'info',
      environment: 'development',
    });
  }

  return defaultLogger;
}
