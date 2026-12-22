import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/common/logging/logger.js';
import type { EmailService } from '../../src/common/services/email.service.js';
import { parseEnv, type EnvConfig } from '../../src/config/env.js';
import { seedModuleOneData } from '../../src/database/seed.js';
import type { RateLimiterHandle } from '../../src/middleware/rate-limit.js';
import { AuditEventModel } from '../../src/modules/audit/audit-event.model.js';
import { AuthTokenModel } from '../../src/modules/auth/auth-token.model.js';
import { MembershipModel } from '../../src/modules/auth/membership.model.js';
import { SessionModel } from '../../src/modules/auth/session.model.js';
import { UserModel } from '../../src/modules/auth/user.model.js';
import {
  AllowedDomainModel,
  CommunityModel,
} from '../../src/modules/communities/community.model.js';

export interface ModuleOneTestHarness {
  mongoServer: MongoMemoryServer;
  config: EnvConfig;
  app: ReturnType<typeof createApp>;
  emailService: EmailService;
  authRateLimiter: RateLimiterHandle;
  resetDatabaseAndSeed: () => Promise<void>;
  teardown: () => Promise<void>;
}

export async function createModuleOneTestHarness(
  envOverrides: Record<string, string> = {}
): Promise<ModuleOneTestHarness> {
  const mongoServer = await MongoMemoryServer.create({
    binary: { version: '6.0.15' },
  });
  const uri = mongoServer.getUri();

  const config = parseEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    MONGODB_URI: uri,
    MONGODB_DB_NAME: 'findit_module1_test',
    JWT_ACCESS_SECRET: 'test-jwt-access-secret-at-least-32-characters',
    VERIFICATION_RESEND_COOLDOWN_SECONDS: '60',
    VERIFICATION_RESEND_MAX_PER_HOUR: '3',
    AUTH_RATE_LIMIT_MAX: '50',
    ...envOverrides,
  });

  await mongoose.connect(config.MONGODB_URI, {
    dbName: config.MONGODB_DB_NAME,
  });

  await Promise.all([
    CommunityModel.syncIndexes(),
    AllowedDomainModel.syncIndexes(),
    UserModel.syncIndexes(),
    MembershipModel.syncIndexes(),
    SessionModel.syncIndexes(),
    AuthTokenModel.syncIndexes(),
    AuditEventModel.syncIndexes(),
  ]);

  const logger = createLogger({ level: 'silent', environment: 'test' });
  const app = createApp({ config, logger });
  const emailService = app.locals.emailService as EmailService;
  const authRateLimiter = app.locals.authRateLimiter as RateLimiterHandle;

  const resetDatabaseAndSeed = async () => {
    await Promise.all([
      CommunityModel.deleteMany({}),
      AllowedDomainModel.deleteMany({}),
      UserModel.deleteMany({}),
      MembershipModel.deleteMany({}),
      SessionModel.deleteMany({}),
      AuthTokenModel.deleteMany({}),
      AuditEventModel.collection.deleteMany({}),
    ]);
    emailService.clearOutbox();
    authRateLimiter.reset();
    await seedModuleOneData();
  };

  await resetDatabaseAndSeed();

  const teardown = async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  };

  return {
    mongoServer,
    config,
    app,
    emailService,
    authRateLimiter,
    resetDatabaseAndSeed,
    teardown,
  };
}
