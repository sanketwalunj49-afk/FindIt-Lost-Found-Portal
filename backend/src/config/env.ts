import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

const NODE_ENVS = ['development', 'test', 'staging', 'production'] as const;
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const envSchema = z.object({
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
