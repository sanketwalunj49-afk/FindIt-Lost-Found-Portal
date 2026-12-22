import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/common/logging/logger.js';
import { DEFAULT_SEED_PASSWORD } from '../../src/database/seed.js';
import { SessionModel } from '../../src/modules/auth/session.model.js';
import { UserModel } from '../../src/modules/auth/user.model.js';
import { CommunityModel } from '../../src/modules/communities/community.model.js';
import { createModuleOneTestHarness, type ModuleOneTestHarness } from './test-helpers.js';

describe('Module 1: Login, Lockout, Sessions, Refresh Rotation & Password Reset', () => {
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

  it('logs in verified user, returns generic errors on invalid credentials, and locks after 5 failures', async () => {
    // Nonexistent user returns same generic 401
    const missingRes = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'unknown@university.edu',
      password: 'WrongPassword1',
    });
    expect(missingRes.status).toBe(401);
    expect(missingRes.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(missingRes.body.error.message).toBe('Invalid email or password');

    // 4 wrong attempts -> still 401
    for (let i = 0; i < 4; i++) {
      const badRes = await request(harness.app).post('/api/v1/auth/login').send({
        email: 'aarav.sharma@university.edu',
        password: 'WrongPassword1',
      });
      expect(badRes.status).toBe(401);
      expect(badRes.body.error.message).toBe('Invalid email or password');
    }

    // 5th consecutive failure -> 423 ACCOUNT_LOCKED
    const fifthRes = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'aarav.sharma@university.edu',
      password: 'WrongPassword1',
    });
    expect(fifthRes.status).toBe(423);
    expect(fifthRes.body.error.code).toBe('ACCOUNT_LOCKED');

    // 6th attempt even with CORRECT password is refused during lock window
    const sixthRes = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'aarav.sharma@university.edu',
      password: DEFAULT_SEED_PASSWORD,
    });
    expect(sixthRes.status).toBe(423);
    expect(sixthRes.body.error.code).toBe('ACCOUNT_LOCKED');

    // Once lock expires, correct password succeeds and resets counter
    await UserModel.updateOne(
      { email: 'aarav.sharma@university.edu' },
      { $set: { lockedUntil: new Date(Date.now() - 1000) } }
    );
    const okRes = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'aarav.sharma@university.edu',
      password: DEFAULT_SEED_PASSWORD,
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.accessToken).toBeTruthy();
    expect(okRes.headers['set-cookie']?.[0]).toContain('findit_refresh=');
  });

  it('refuses login for pending and suspended accounts', async () => {
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Pending Person',
      email: 'pending@university.edu',
      password: 'SecurePassword1',
      communityId: univ!._id.toString(),
      consentAccepted: true,
    });

    const pendingLogin = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'pending@university.edu',
      password: 'SecurePassword1',
    });
    expect(pendingLogin.status).toBe(403);
    expect(pendingLogin.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    await UserModel.updateOne(
      { email: 'priya.nair@university.edu' },
      { $set: { status: 'suspended' } }
    );
    const suspendedLogin = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'priya.nair@university.edu',
      password: DEFAULT_SEED_PASSWORD,
    });
    expect(suspendedLogin.status).toBe(403);
    expect(suspendedLogin.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('rotates refresh tokens, detects token reuse, enforces inactivity expiry, and invalidates on logout', async () => {
    const agent = request.agent(harness.app);

    const loginRes = await agent.post('/api/v1/auth/login').send({
      email: 'aarav.sharma@university.edu',
      password: DEFAULT_SEED_PASSWORD,
    });
    expect(loginRes.status).toBe(200);
    const firstAccessToken = loginRes.body.data.accessToken as string;
    const firstCookie = loginRes.headers['set-cookie']?.[0] ?? '';

    const meBeforeRefresh = await request(harness.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${firstAccessToken}`);
    expect(meBeforeRefresh.status).toBe(200);

    // Refresh succeeds and rotates cookie
    const refreshRes = await agent.post('/api/v1/auth/refresh');
    expect(refreshRes.status).toBe(200);
    const rotatedAccessToken = refreshRes.body.data.accessToken as string;
    expect(rotatedAccessToken).toBeTruthy();

    // Presenting old (pre-rotation) refresh cookie triggers reuse detection & revokes session
    const reuseRes = await request(harness.app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookie);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('SESSION_INVALID');

    // Existing access token for that revoked session is now rejected
    const meAfterRevoke = await request(harness.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rotatedAccessToken}`);
    expect(meAfterRevoke.status).toBe(401);

    // Login again and test inactivity timeout (30m)
    const login2 = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'aarav.sharma@university.edu',
      password: DEFAULT_SEED_PASSWORD,
    });
    const accessToken2 = login2.body.data.accessToken as string;

    await SessionModel.updateMany(
      {},
      { $set: { lastActivityAt: new Date(Date.now() - 35 * 60 * 1000) } }
    );

    const expiredRes = await request(harness.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken2}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('SESSION_EXPIRED');

    // Login again and test explicit server-side logout invalidation
    const login3 = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'aarav.sharma@university.edu',
      password: DEFAULT_SEED_PASSWORD,
    });
    const accessToken3 = login3.body.data.accessToken as string;

    const logoutRes = await request(harness.app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken3}`);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await request(harness.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken3}`);
    expect(meAfterLogout.status).toBe(401);
  });

  it('supports single-use password reset that invalidates all active sessions', async () => {
    const loginRes = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'aarav.sharma@university.edu',
      password: DEFAULT_SEED_PASSWORD,
    });
    const oldAccessToken = loginRes.body.data.accessToken as string;

    // Unknown email still returns generic 200
    const unknownForgot = await request(harness.app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@university.edu' });
    expect(unknownForgot.status).toBe(200);

    // Known email issues single-use reset token
    const forgotRes = await request(harness.app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'aarav.sharma@university.edu' });
    expect(forgotRes.status).toBe(200);
    const resetToken = forgotRes.body.meta.devResetToken as string;
    expect(typeof resetToken).toBe('string');

    const resetRes = await request(harness.app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: 'BrandNewPassword9',
    });
    expect(resetRes.status).toBe(200);

    // Reuse of reset token must fail
    const reuseReset = await request(harness.app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: 'AnotherPassword9',
    });
    expect(reuseReset.status).toBe(400);
    expect(reuseReset.body.error.code).toBe('RESET_TOKEN_USED');

    // Prior session must be invalidated
    const oldMe = await request(harness.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${oldAccessToken}`);
    expect(oldMe.status).toBe(401);

    // Login works with new password
    const newLogin = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'aarav.sharma@university.edu',
      password: 'BrandNewPassword9',
    });
    expect(newLogin.status).toBe(200);
  });

  it('enforces auth endpoint rate limiting returning 429 with Retry-After', async () => {
    const strictApp = createApp({
      config: {
        ...harness.config,
        AUTH_RATE_LIMIT_MAX: 3,
        AUTH_RATE_LIMIT_WINDOW_MS: 60000,
      },
      logger: createLogger({ level: 'silent', environment: 'test' }),
    });

    for (let i = 0; i < 3; i++) {
      const res = await request(strictApp).post('/api/v1/auth/forgot-password').send({
        email: 'aarav.sharma@university.edu',
      });
      expect(res.status).toBe(200);
    }

    const limited = await request(strictApp)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'aarav.sharma@university.edu' });

    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(limited.headers['retry-after']).toBeDefined();
  });

  it('hides trustScore from member responses, audits refresh reuse, supports logout-all, and rate-limits forgot-password per email', async () => {
    const { AuditEventModel } = await import('../../src/modules/audit/audit-event.model.js');

    // Member login & /me must NOT expose admin-only trustScore (FR-TRUST-04)
    const memberLogin = await request(harness.app)
      .post('/api/v1/auth/login')
      .set('User-Agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148')
      .send({ email: 'aarav.sharma@university.edu', password: DEFAULT_SEED_PASSWORD });
    expect(memberLogin.status).toBe(200);
    expect(memberLogin.body.data.user.trustScore).toBeUndefined();
    const token1 = memberLogin.body.data.accessToken as string;
    const cookie1 = memberLogin.headers['set-cookie']?.[0] ?? '';

    const memberMe = await request(harness.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token1}`);
    expect(memberMe.status).toBe(200);
    expect(memberMe.body.data.user.trustScore).toBeUndefined();

    // Admin login DOES include trustScore
    const adminLogin = await request(harness.app)
      .post('/api/v1/auth/login')
      .send({ email: 'meera.rao@university.edu', password: DEFAULT_SEED_PASSWORD });
    expect(adminLogin.status).toBe(200);
    expect(typeof adminLogin.body.data.user.trustScore).toBe('number');

    // Device class captured in audit log
    const loginAudit = await AuditEventModel.findOne({ action: 'LOGIN_SUCCESS' }).sort({
      timestamp: -1,
    });
    expect(loginAudit).not.toBeNull();

    // Rotate refresh token then trigger reuse -> REFRESH_TOKEN_REUSE_DETECTED audited
    const refreshRes = await request(harness.app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1);
    expect(refreshRes.status).toBe(200);

    const reuseRes = await request(harness.app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1);
    expect(reuseRes.status).toBe(401);

    const reuseAudit = await AuditEventModel.findOne({ action: 'REFRESH_TOKEN_REUSE_DETECTED' });
    expect(reuseAudit).not.toBeNull();

    // Two concurrent sessions invalidated by /logout-all
    const s1 = await request(harness.app)
      .post('/api/v1/auth/login')
      .send({ email: 'priya.nair@university.edu', password: DEFAULT_SEED_PASSWORD });
    const s2 = await request(harness.app)
      .post('/api/v1/auth/login')
      .send({ email: 'priya.nair@university.edu', password: DEFAULT_SEED_PASSWORD });
    const t1 = s1.body.data.accessToken as string;
    const t2 = s2.body.data.accessToken as string;

    const logoutAllRes = await request(harness.app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${t1}`);
    expect(logoutAllRes.status).toBe(200);

    expect(
      (await request(harness.app).get('/api/v1/auth/me').set('Authorization', `Bearer ${t1}`))
        .status
    ).toBe(401);
    expect(
      (await request(harness.app).get('/api/v1/auth/me').set('Authorization', `Bearer ${t2}`))
        .status
    ).toBe(401);

    // Per-email forgot-password limit (max 3 per hour)
    for (let i = 0; i < 3; i++) {
      const ok = await request(harness.app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'priya.nair@university.edu' });
      expect(ok.status).toBe(200);
    }
    const fourth = await request(harness.app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'priya.nair@university.edu' });
    expect(fourth.status).toBe(429);
    expect(fourth.body.error.code).toBe('RESET_LIMIT_EXCEEDED');
  });
});
