import pino, { type Logger, type LoggerOptions } from 'pino';

export type AppLogger = Logger;

/**
 * Redact secrets, credentials, and private user fields per architecture privacy/observability rules.
 */
const REDACTED_PATHS = [
  'password',
  'newPassword',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'devVerificationToken',
  'devResetToken',
  'devInviteToken',
  'authorization',
  'cookie',
  'secret',
  'privateIdentifyingDetail',
  'answerToQuestion',
  'req.headers.authorization',
  'req.headers.cookie',
  '*.password',
  '*.newPassword',
  '*.passwordHash',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.devVerificationToken',
  '*.devResetToken',
  '*.devInviteToken',
  '*.secret',
  '*.privateIdentifyingDetail',
  '*.answerToQuestion',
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
