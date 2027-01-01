import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

const NODE_ENVS = ['development', 'test', 'staging', 'production'] as const;
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
const EMAIL_TRANSPORTS = ['dev', 'smtp'] as const;

const envSchema = z
  .object({
    NODE_ENV: z.enum(NODE_ENVS).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    HOST: z.string().trim().min(1).default('0.0.0.0'),
    API_PREFIX: z
      .string()
      .trim()
      .min(1)
      .refine((val) => val.startsWith('/'), {
        message: 'API_PREFIX must start with "/"',
      })
      .transform((val) => (val.length > 1 && val.endsWith('/') ? val.slice(0, -1) : val))
      .default('/api/v1'),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((val) =>
        val
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean)
      ),
    APP_URL: z.string().trim().url().default('http://localhost:3000'),
    MONGODB_URI: z
      .string({ required_error: 'MONGODB_URI is required' })
      .trim()
      .min(1, 'MONGODB_URI cannot be empty')
      .refine((val) => val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'), {
        message: 'MONGODB_URI must start with "mongodb://" or "mongodb+srv://"',
      }),
    MONGODB_DB_NAME: z.string().trim().min(1).default('findit_dev'),
    MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
    REQUEST_BODY_LIMIT: z.string().trim().min(1).default('1mb'),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(10000),

    // Authentication & session settings (Module 1)
    JWT_ACCESS_SECRET: z
      .string()
      .trim()
      .min(16, 'JWT_ACCESS_SECRET must be at least 16 characters')
      .default('findit-dev-access-secret-change-in-production-32chars'),
    JWT_ACCESS_EXPIRES_IN_SECONDS: z.coerce.number().int().min(60).max(1800).default(900),
    REFRESH_TOKEN_EXPIRES_IN_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    SESSION_INACTIVITY_TIMEOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(30),
    VERIFICATION_TOKEN_EXPIRES_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    PASSWORD_RESET_TOKEN_EXPIRES_MINUTES: z.coerce.number().int().min(5).max(240).default(60),
    AUTH_LOCKOUT_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
    AUTH_LOCKOUT_DURATION_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(10),
    AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
    VERIFICATION_RESEND_MAX_PER_HOUR: z.coerce.number().int().min(1).max(20).default(3),
    VERIFICATION_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),

    // Optional initial admin bootstrap (password MUST be supplied via environment variable, never hardcoded)
    INITIAL_ADMIN_EMAIL: z
      .string()
      .trim()
      .email('INITIAL_ADMIN_EMAIL must be a valid email address')
      .toLowerCase()
      .default('sanket123@gmail.com'),
    INITIAL_ADMIN_PASSWORD: z
      .string()
      .optional()
      .transform((val) => (val && val.trim().length > 0 ? val : undefined)),

    // Email delivery settings
    EMAIL_TRANSPORT: z.enum(EMAIL_TRANSPORTS).default('dev'),
    EMAIL_FROM: z.string().trim().min(3).default('FindIt Portal <no-reply@findit.local>'),
    SMTP_HOST: z.string().trim().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    SMTP_USER: z.string().trim().optional(),
    SMTP_PASS: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.NODE_ENV === 'production' || data.NODE_ENV === 'staging') &&
      data.JWT_ACCESS_SECRET.includes('change-in-production')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_ACCESS_SECRET'],
        message: 'JWT_ACCESS_SECRET must be explicitly configured in staging/production',
      });
    }

    if (data.EMAIL_TRANSPORT === 'smtp' && (!data.SMTP_HOST || !data.SMTP_PORT)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST and SMTP_PORT are required when EMAIL_TRANSPORT=smtp',
      });
    }

    const effectiveCookieSecure = data.COOKIE_SECURE ?? data.NODE_ENV === 'production';
    if (data.COOKIE_SAME_SITE === 'none' && !effectiveCookieSecure) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true when COOKIE_SAME_SITE=none',
      });
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

export class ConfigurationError extends Error {
  public readonly issues: string[];

  constructor(message: string, issues: string[]) {
    super(message);
    this.name = 'ConfigurationError';
    this.issues = issues;
  }
}

/**
 * Validates a raw environment dictionary against the backend runtime schema.
 */
export function parseEnv(rawEnv: Record<string, string | undefined>): EnvConfig {
  const result = envSchema.safeParse(rawEnv);

  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const key = issue.path.length > 0 ? issue.path.join('.') : 'ENV';
      return `${key}: ${issue.message}`;
    });

    throw new ConfigurationError(
      `Invalid backend configuration:\n  - ${issues.join('\n  - ')}`,
      issues
    );
  }

  return result.data;
}

let cachedEnv: EnvConfig | null = null;

/**
 * Loads `.env` (outside test environments unless skipped) and validates process environment settings.
 */
export function loadEnv(options?: { reload?: boolean; dotenvPath?: string }): EnvConfig {
  if (cachedEnv && !options?.reload) {
    return cachedEnv;
  }

  if (process.env.NODE_ENV !== 'test' || options?.dotenvPath) {
    loadDotenv({ path: options?.dotenvPath, quiet: true });
  }

  cachedEnv = parseEnv(process.env);
  return cachedEnv;
}

export function getEnv(): EnvConfig {
  return cachedEnv ?? loadEnv();
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
