import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedModuleOneData } from '../../src/database/seed.js';
import { UserModel } from '../../src/modules/auth/user.model.js';
import { CommunityModel } from '../../src/modules/communities/community.model.js';
import { createModuleOneTestHarness, type ModuleOneTestHarness } from './test-helpers.js';

describe('Community Gmail Registration, Separate Admin Login & Forced Password Change', () => {
  let harness: ModuleOneTestHarness;
  const savedAdminEmail = process.env.INITIAL_ADMIN_EMAIL;
  const savedAdminPassword = process.env.INITIAL_ADMIN_PASSWORD;

  beforeAll(async () => {
    harness = await createModuleOneTestHarness();
  });

  afterAll(async () => {
    if (savedAdminEmail === undefined) delete process.env.INITIAL_ADMIN_EMAIL;
    else process.env.INITIAL_ADMIN_EMAIL = savedAdminEmail;
    if (savedAdminPassword === undefined) delete process.env.INITIAL_ADMIN_PASSWORD;
    else process.env.INITIAL_ADMIN_PASSWORD = savedAdminPassword;
    await harness.teardown();
  });

  beforeEach(async () => {
    process.env.INITIAL_ADMIN_EMAIL = 'sanket123@gmail.com';
    process.env.INITIAL_ADMIN_PASSWORD = 'TempInitPassword1';
    await harness.resetDatabaseAndSeed();
  });

  it('registers a @gmail.com member in public community with bcrypt hash, blocks duplicate/mismatch, logs in, and blocks Admin Login', async () => {
    const city = await CommunityModel.findOne({ slug: 'comm-city' });
    expect(city).toBeTruthy();

    // Rejects mismatched confirmPassword
    const mismatch = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Rohan Kulkarni',
      email: 'rohan.test@gmail.com',
      password: 'MemberPassword1',
      confirmPassword: 'DifferentPassword1',
      communityId: city!._id.toString(),
      consentAccepted: true,
    });
    expect(mismatch.status).toBe(400);

    // Registers cleanly and auto-activates in public community when SMTP is not configured
    const reg = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Rohan Kulkarni',
      email: 'rohan.test@gmail.com',
      phoneNumber: '+91 98765 43210',
      password: 'MemberPassword1',
      confirmPassword: 'MemberPassword1',
      communityId: city!._id.toString(),
      consentAccepted: true,
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data.autoActivated).toBe(true);
    expect(reg.body.data.user.role).toBe('member');
    expect(reg.body.data.user.email).toBe('rohan.test@gmail.com');
    expect(reg.body.data.user.phoneNumber).toBe('+91 98765 43210');

    // Stored hash is bcrypt ($2a$/$2b$) and phone persists in DB
    const stored = await UserModel.findOne({ email: 'rohan.test@gmail.com' }).select(
      '+passwordHash +phoneNumber'
    );
    expect(stored!.passwordHash).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(stored!.phoneNumber).toBe('+91 98765 43210');

    // Public profile endpoint NEVER leaks phoneNumber to other users
    const publicProfile = await request(harness.app)
      .get(`/api/v1/users/${reg.body.data.user.id}/public`)
      .set('Authorization', `Bearer ${reg.body.data.accessToken}`);
    expect(publicProfile.status).toBe(200);
    expect(publicProfile.body.data.profile.phoneNumber).toBeUndefined();

    // Duplicate Gmail rejected
    const dup = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Rohan Duplicate',
      email: 'rohan.test@gmail.com',
      password: 'MemberPassword1',
      confirmPassword: 'MemberPassword1',
      communityId: city!._id.toString(),
      consentAccepted: true,
    });
    expect(dup.status).toBe(409);

    // Logout & log back in with exact same Gmail + password
    await request(harness.app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${reg.body.data.accessToken}`);

    const login = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'rohan.test@gmail.com',
      password: 'MemberPassword1',
    });
    expect(login.status).toBe(200);
    expect(login.body.data.user.displayName).toBe('Rohan Kulkarni');

    // Normal member is BLOCKED from Admin Login endpoint
    const blockedAdmin = await request(harness.app).post('/api/v1/auth/admin/login').send({
      email: 'rohan.test@gmail.com',
      password: 'MemberPassword1',
    });
    expect(blockedAdmin.status).toBe(403);
    expect(blockedAdmin.body.error.code).toBe('ADMIN_ROLE_REQUIRED');

    // Normal member is BLOCKED from reading admin members list
    const forbiddenMembers = await request(harness.app)
      .get(`/api/v1/communities/${city!._id.toString()}/members`)
      .set('Authorization', `Bearer ${login.body.data.accessToken}`);
    expect(forbiddenMembers.status).toBe(403);
  });

  it('bootstraps env admin with bcrypt + mustChangePassword, forces change, persists across re-seed, and lists members', async () => {
    const city = await CommunityModel.findOne({ slug: 'comm-city' });

    // Register a Gmail member so admin can see them
    await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Sneha Joshi',
      email: 'sneha.member@gmail.com',
      password: 'MemberPassword1',
      confirmPassword: 'MemberPassword1',
      communityId: city!._id.toString(),
      consentAccepted: true,
    });

    // Admin logs in via separate Admin Login endpoint with env-provided initial password
    const adminLogin = await request(harness.app).post('/api/v1/auth/admin/login').send({
      email: 'sanket123@gmail.com',
      password: 'TempInitPassword1',
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.data.user.role).toBe('admin');
    expect(adminLogin.body.data.user.mustChangePassword).toBe(true);
    const adminToken = adminLogin.body.data.accessToken as string;

    // Rejects reusing the initial password
    const reuse = await request(harness.app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        currentPassword: 'TempInitPassword1',
        newPassword: 'TempInitPassword1',
        confirmPassword: 'TempInitPassword1',
      });
    expect(reuse.status).toBe(400);

    // Changes initial password securely
    const changed = await request(harness.app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        currentPassword: 'TempInitPassword1',
        newPassword: 'NewStrongAdminPassword9',
        confirmPassword: 'NewStrongAdminPassword9',
      });
    expect(changed.status).toBe(200);
    expect(changed.body.data.mustChangePassword).toBe(false);

    // Re-running seed MUST NOT overwrite the changed admin password
    await seedModuleOneData();
    const oldLogin = await request(harness.app).post('/api/v1/auth/admin/login').send({
      email: 'sanket123@gmail.com',
      password: 'TempInitPassword1',
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(harness.app).post('/api/v1/auth/admin/login').send({
      email: 'sanket123@gmail.com',
      password: 'NewStrongAdminPassword9',
    });
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.data.user.mustChangePassword).toBe(false);

    // Admin can list all registered members in City Public (including Sneha!)
    const membersRes = await request(harness.app)
      .get(`/api/v1/communities/${city!._id.toString()}/members`)
      .set('Authorization', `Bearer ${newLogin.body.data.accessToken}`);
    expect(membersRes.status).toBe(200);
    const emails = (membersRes.body.data.members as { email: string }[]).map((m) => m.email);
    expect(emails).toContain('sneha.member@gmail.com');
  });

  it('allows simplified @gmail.com registration without communityId, auto-activates, and enforces member-only access', async () => {
    const reg = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Pooja Deshmukh',
      email: 'pooja.simple@gmail.com',
      password: 'SimplePassword1',
      confirmPassword: 'SimplePassword1',
      consentAccepted: true,
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data.autoActivated).toBe(true);
    expect(reg.body.data.accessToken).toBeTruthy();
    expect(reg.body.data.user.role).toBe('member');
    expect(reg.body.data.user.displayName).toBe('Pooja Deshmukh');
    expect(reg.body.data.activeCommunity.type).toBe('public');

    const stored = await UserModel.findOne({ email: 'pooja.simple@gmail.com' }).select(
      '+passwordHash'
    );
    expect(stored).toBeTruthy();
    expect(stored!.passwordHash).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(stored!.role).toBe('member');
    expect(stored!.createdAt).toBeInstanceOf(Date);

    // Logout & re-login with same Gmail and password
    await request(harness.app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${reg.body.data.accessToken}`);

    const login = await request(harness.app).post('/api/v1/auth/login').send({
      email: 'pooja.simple@gmail.com',
      password: 'SimplePassword1',
    });
    expect(login.status).toBe(200);
    expect(login.body.data.user.email).toBe('pooja.simple@gmail.com');

    // Member cannot log in via Admin Login endpoint
    const blockedAdmin = await request(harness.app).post('/api/v1/auth/admin/login').send({
      email: 'pooja.simple@gmail.com',
      password: 'SimplePassword1',
    });
    expect(blockedAdmin.status).toBe(403);
    expect(blockedAdmin.body.error.code).toBe('ADMIN_ROLE_REQUIRED');
  });
});
