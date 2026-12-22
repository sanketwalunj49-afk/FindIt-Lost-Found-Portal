import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/common/logging/logger.js';
import {
  hashPassword,
  validatePasswordPolicy,
  verifyPassword,
} from '../../src/common/security/password.js';
import { hashToken } from '../../src/common/security/tokens.js';
import { AuthTokenModel } from '../../src/modules/auth/auth-token.model.js';
import { CommunityModel } from '../../src/modules/communities/community.model.js';
import { createModuleOneTestHarness, type ModuleOneTestHarness } from './test-helpers.js';

describe('Module 1: Password Policy, Registration & Email Verification', () => {
  let harness: ModuleOneTestHarness;

  beforeAll(async () => {
    harness = await createModuleOneTestHarness();
  });

  afterAll(async () => {
    await harness.teardown();
  });

  beforeEach(async () => {
    await harness.resetDatabaseAndSeed();
  });

  it('enforces password policy and verifies scrypt password hashes', async () => {
    expect(validatePasswordPolicy('short').valid).toBe(false);
    expect(validatePasswordPolicy('alllowercase1').valid).toBe(false);
    expect(validatePasswordPolicy('ALLUPPERCASE1').valid).toBe(false);
    expect(validatePasswordPolicy('NoNumbersHere').valid).toBe(false);
    expect(validatePasswordPolicy('ValidPass1').valid).toBe(true);

    const hashed = await hashPassword('ValidPass1');
    expect(hashed.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('ValidPass1', hashed)).toBe(true);
    expect(await verifyPassword('WrongPass1', hashed)).toBe(false);
  });

  it('registers a pending member with case-insensitive allowed domain and verifies single-use token', async () => {
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    expect(univ).not.toBeNull();

    const regRes = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Maya Patel',
      email: 'Maya.Patel@UNIVERSITY.EDU',
      password: 'SecurePassword1',
      communityId: univ!._id.toString(),
      consentAccepted: true,
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.pendingVerificationEmail).toBe('maya.patel@university.edu');
    expect(regRes.body.data.passwordHash).toBeUndefined();
    const token = regRes.body.meta.devVerificationToken as string;
    expect(typeof token).toBe('string');

    // Outbox captured verification email
    expect(harness.emailService.getOutbox()[0]?.to).toBe('maya.patel@university.edu');

    // Verify email activates account and returns session
    const verifyRes = await request(harness.app).post('/api/v1/auth/verify-email').send({ token });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.user.email).toBe('maya.patel@university.edu');
    expect(verifyRes.body.data.user.status).toBe('active');
    expect(verifyRes.body.data.accessToken).toBeTruthy();

    // Reuse of the same verification token must fail
    const reuseRes = await request(harness.app).post('/api/v1/auth/verify-email').send({ token });

    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.error.code).toBe('VERIFICATION_TOKEN_USED');
  });

  it('rejects missing consent, non-allowed domains, honeypot bots, and duplicate emails', async () => {
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });

    // Missing consent
    const noConsent = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Maya Patel',
      email: 'maya@university.edu',
      password: 'SecurePassword1',
      communityId: univ!._id.toString(),
      consentAccepted: false,
    });
    expect(noConsent.status).toBe(400);

    // Non-allowed domain with community alternatives suggested
    const badDomain = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Maya Patel',
      email: 'maya@gmail.com',
      password: 'SecurePassword1',
      communityId: univ!._id.toString(),
      consentAccepted: true,
    });
    expect(badDomain.status).toBe(400);
    expect(badDomain.body.error.code).toBe('DOMAIN_NOT_ALLOWED');
    expect(badDomain.body.error.message).toContain('Metro City Public Community');

    // Honeypot filled
    const bot = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Bot User',
      email: 'bot@university.edu',
      password: 'SecurePassword1',
      communityId: univ!._id.toString(),
      consentAccepted: true,
      honeypot: 'http://spam.example.com',
    });
    expect(bot.status).toBe(400);
    expect(bot.body.error.code).toBe('BOT_DETECTED');

    // Duplicate registered email
    const dup = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Aarav Clone',
      email: 'aarav.sharma@university.edu',
      password: 'SecurePassword1',
      communityId: univ!._id.toString(),
      consentAccepted: true,
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
  });

  it('rejects expired verification tokens and enforces resend cooldown/hourly limits', async () => {
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });

    const regRes = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Liam Chen',
      email: 'liam.chen@university.edu',
      password: 'SecurePassword1',
      communityId: univ!._id.toString(),
      consentAccepted: true,
    });
    const token = regRes.body.meta.devVerificationToken as string;

    // Backdate token expiry to simulate expiration
    await AuthTokenModel.updateOne(
      { tokenHash: hashToken(token) },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );

    const expiredRes = await request(harness.app).post('/api/v1/auth/verify-email').send({ token });
    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.error.code).toBe('VERIFICATION_TOKEN_EXPIRED');

    // Immediate resend triggers 60s cooldown (429 with Retry-After)
    const cooldownRes = await request(harness.app)
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'liam.chen@university.edu' });
    expect(cooldownRes.status).toBe(429);
    expect(cooldownRes.body.error.code).toBe('RESEND_COOLDOWN');
    expect(cooldownRes.headers['retry-after']).toBeDefined();
  });

  it('enforces max 3 verification resends per hour once cooldown passes', async () => {
    const noCooldownApp = createApp({
      config: {
        ...harness.config,
        VERIFICATION_RESEND_COOLDOWN_SECONDS: 0,
        VERIFICATION_RESEND_MAX_PER_HOUR: 3,
      },
      logger: createLogger({ level: 'silent', environment: 'test' }),
    });

    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    await request(noCooldownApp).post('/api/v1/auth/register').send({
      fullName: 'Nora Kim',
      email: 'nora.kim@university.edu',
      password: 'SecurePassword1',
      communityId: univ!._id.toString(),
      consentAccepted: true,
    });

    // 1st token created at registration; 2 more resends allowed => total 3 tokens in last hour
    const r1 = await request(noCooldownApp)
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'nora.kim@university.edu' });
    expect(r1.status).toBe(200);

    const r2 = await request(noCooldownApp)
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'nora.kim@university.edu' });
    expect(r2.status).toBe(200);

    // 4th attempt within the hour must be blocked
    const r3 = await request(noCooldownApp)
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'nora.kim@university.edu' });
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('RESEND_LIMIT_EXCEEDED');
  });
});
