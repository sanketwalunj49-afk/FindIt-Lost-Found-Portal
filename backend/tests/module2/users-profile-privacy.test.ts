import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SEED_PASSWORD } from '../../src/database/seed.js';
import { AuditEventModel } from '../../src/modules/audit/audit-event.model.js';
import { CommunityModel } from '../../src/modules/communities/community.model.js';
import { createModuleOneTestHarness, type ModuleOneTestHarness } from '../module1/test-helpers.js';

// Minimal valid 1x1 PNG binary
const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('Module 2: User Profile, Notification Preferences, Blocking & Privacy Controls', () => {
  let harness: ModuleOneTestHarness;

  beforeAll(async () => {
    harness = await createModuleOneTestHarness();
  });

  afterAll(async () => {
    await harness.teardown();
  });

  beforeEach(async () => {
    await harness.resetDatabaseAndSeed();
    const db = mongoose.connection.db;
    if (db) {
      const collections = (await db.listCollections().toArray()).map((c) => c.name);
      if (collections.includes('items')) await db.collection('items').drop();
      if (collections.includes('claims')) await db.collection('claims').drop();
    }
  });

  async function loginAs(email: string) {
    const res = await request(harness.app).post('/api/v1/auth/login').send({
      email,
      password: DEFAULT_SEED_PASSWORD,
    });
    expect(res.status).toBe(200);
    return res.body.data as {
      accessToken: string;
      user: { id: string; role: string; activeCommunityId: string; displayName: string };
      activeCommunity: { id: string; slug: string };
    };
  }

  it('requires authentication for all /api/v1/users endpoints', async () => {
    expect((await request(harness.app).get('/api/v1/users/me')).status).toBe(401);
    expect((await request(harness.app).patch('/api/v1/users/me/profile').send({})).status).toBe(401);
    expect((await request(harness.app).patch('/api/v1/users/me/preferences').send({})).status).toBe(
      401
    );
    expect((await request(harness.app).get('/api/v1/users/me/history')).status).toBe(401);
    expect((await request(harness.app).get('/api/v1/users/me/export')).status).toBe(401);
    expect((await request(harness.app).post('/api/v1/users/me/deletion-request')).status).toBe(401);
    expect((await request(harness.app).get('/api/v1/users/me/blocked')).status).toBe(401);
    expect((await request(harness.app).get('/api/v1/users/community-members')).status).toBe(401);
  });

  it('updates display name, unit, and validated avatar, persists across loads, and rejects invalid inputs', async () => {
    const aarav = await loginAs('aarav.sharma@university.edu');

    // Invalid name lengths rejected
    const tooShort = await request(harness.app)
      .patch('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ displayName: 'A' });
    expect(tooShort.status).toBe(400);

    const tooLong = await request(harness.app)
      .patch('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ displayName: 'X'.repeat(51) });
    expect(tooLong.status).toBe(400);

    // SVG avatar rejected (XSS prevention)
    const svgAvatar = await request(harness.app)
      .patch('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({
        avatarUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      });
    expect(svgAvatar.status).toBe(400);

    // Spoofed PNG magic bytes rejected
    const spoofedPng = await request(harness.app)
      .patch('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({
        avatarUrl: `data:image/png;base64,${Buffer.from('not-a-real-png').toString('base64')}`,
      });
    expect(spoofedPng.status).toBe(400);

    // Valid profile update + PNG avatar
    const updated = await request(harness.app)
      .patch('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({
        displayName: 'Aarav K Sharma',
        titleOrUnit: '3rd Year Computer Science',
        avatarUrl: VALID_PNG_DATA_URL,
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.user.displayName).toBe('Aarav K Sharma');
    expect(updated.body.data.user.initials).toBe('AK');
    expect(updated.body.data.user.avatarUrl).toBe(VALID_PNG_DATA_URL);
    expect(updated.body.data.user.trustScore).toBeUndefined();

    // Verify persistence on GET /users/me and avatar removal
    const fetched = await request(harness.app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.user.displayName).toBe('Aarav K Sharma');
    expect(fetched.body.data.securityEmailsLocked).toBe(true);
    expect(fetched.body.data.user.passwordHash).toBeUndefined();

    const removedAvatar = await request(harness.app)
      .patch('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ avatarUrl: null });
    expect(removedAvatar.status).toBe(200);
    expect(removedAvatar.body.data.user.avatarUrl).toBeNull();

    const audit = await AuditEventModel.findOne({ action: 'PROFILE_UPDATED' });
    expect(audit).not.toBeNull();
  });

  it('persists notification preferences and forbids disabling critical security emails', async () => {
    const aarav = await loginAs('aarav.sharma@university.edu');

    // Attempt to disable security emails via unknown field must fail (.strict())
    const sneakSecurity = await request(harness.app)
      .patch('/api/v1/users/me/preferences')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ emailMatches: false, securityEmails: false });
    expect(sneakSecurity.status).toBe(400);

    const prefRes = await request(harness.app)
      .patch('/api/v1/users/me/preferences')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({
        emailMatches: false,
        emailMessages: false,
        dailyDigest: true,
      });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.data.securityEmailsLocked).toBe(true);
    expect(prefRes.body.data.notificationPrefs.emailMatches).toBe(false);
    expect(prefRes.body.data.notificationPrefs.emailMessages).toBe(false);
    expect(prefRes.body.data.notificationPrefs.dailyDigest).toBe(true);

    const meRes = await request(harness.app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(meRes.body.data.user.notificationPrefs.dailyDigest).toBe(true);
    expect(meRes.body.data.user.notificationPrefs.emailMessages).toBe(false);

    // Record updated consent version
    const consentRes = await request(harness.app)
      .post('/api/v1/users/me/consent')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ version: 'v1.3', accepted: true });
    expect(consentRes.status).toBe(200);
    expect(consentRes.body.data.consentVersion).toBe('v1.3');
    expect(consentRes.body.data.consentHistory.length).toBeGreaterThanOrEqual(2);
  });

  it('never leaks email/phone/trustScore in public profiles or directory and enforces tenant isolation on blocks', async () => {
    const aarav = await loginAs('aarav.sharma@university.edu');
    const priya = await loginAs('priya.nair@university.edu');
    const superAuth = await loginAs('jordan.davis@findit.portal');

    // Public profile lookup returns strictly non-PII fields (FR-USER-02)
    const pubRes = await request(harness.app)
      .get(`/api/v1/users/${priya.user.id}/public`)
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.profile.displayName).toBe('Priya Nair');
    expect(pubRes.body.data.profile.email).toBeUndefined();
    expect(pubRes.body.data.profile.phone).toBeUndefined();
    expect(pubRes.body.data.profile.trustScore).toBeUndefined();
    expect(pubRes.body.data.profile.passwordHash).toBeUndefined();

    // Directory excludes self and exposes no emails
    const dirRes = await request(harness.app)
      .get('/api/v1/users/community-members')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(dirRes.status).toBe(200);
    const members = dirRes.body.data.members as Array<Record<string, unknown>>;
    expect(members.some((m) => m.id === aarav.user.id)).toBe(false);
    expect(members.every((m) => m.email === undefined && m.trustScore === undefined)).toBe(true);

    // Block self rejected
    const selfBlock = await request(harness.app)
      .post('/api/v1/users/me/blocked')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ targetUserId: aarav.user.id });
    expect(selfBlock.status).toBe(400);

    // Cross-tenant block/public lookup rejected (Priya is NOT in comm-corp)
    const corp = await CommunityModel.findOne({ slug: 'comm-corp' });
    const switchCorp = await request(harness.app)
      .post('/api/v1/auth/switch-community')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ communityId: corp!._id.toString() });
    expect(switchCorp.status).toBe(200);
    const corpToken = switchCorp.body.data.accessToken as string;

    expect(
      (
        await request(harness.app)
          .get(`/api/v1/users/${priya.user.id}/public`)
          .set('Authorization', `Bearer ${corpToken}`)
      ).status
    ).toBe(404);
    expect(
      (
        await request(harness.app)
          .post('/api/v1/users/me/blocked')
          .set('Authorization', `Bearer ${corpToken}`)
          .send({ targetUserId: priya.user.id })
      ).status
    ).toBe(404);

    // Switch back to comm-univ -> block & unblock Priya cleanly
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    const switchUniv = await request(harness.app)
      .post('/api/v1/auth/switch-community')
      .set('Authorization', `Bearer ${corpToken}`)
      .send({ communityId: univ!._id.toString() });
    const univToken = switchUniv.body.data.accessToken as string;

    const blockRes = await request(harness.app)
      .post('/api/v1/users/me/blocked')
      .set('Authorization', `Bearer ${univToken}`)
      .send({ targetUserId: priya.user.id });
    expect(blockRes.status).toBe(200);
    expect(blockRes.body.data.blockedUsers).toHaveLength(1);
    expect(blockRes.body.data.blockedUsers[0].email).toBeUndefined();

    const unblockRes = await request(harness.app)
      .delete(`/api/v1/users/me/blocked/${priya.user.id}`)
      .set('Authorization', `Bearer ${univToken}`);
    expect(unblockRes.status).toBe(200);
    expect(unblockRes.body.data.blockedUsers).toHaveLength(0);

    // Keep unused variable acknowledged
    expect(superAuth.user.role).toBe('super_admin');
  });

  it('returns report history, exports personal data without secrets, and enforces active-claim guard on deletion', async () => {
    const aarav = await loginAs('aarav.sharma@university.edu');
    const priya = await loginAs('priya.nair@university.edu');
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    const corp = await CommunityModel.findOne({ slug: 'comm-corp' });

    // Empty history initially
    const emptyHistory = await request(harness.app)
      .get('/api/v1/users/me/history')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(emptyHistory.status).toBe(200);
    expect(emptyHistory.body.data.counts.total).toBe(0);

    // Insert real MongoDB item & claim docs to verify tenant + owner filtering
    const db = mongoose.connection.db!;
    await db.collection('items').insertMany([
      {
        communityId: univ!._id,
        reporterId: new Types.ObjectId(aarav.user.id),
        code: 'FI-1001',
        type: 'lost',
        title: 'Lost Backpack',
        category: 'Bags & Apparel',
        status: 'Reported',
        updatedAt: new Date(),
      },
      {
        communityId: corp!._id,
        reporterId: new Types.ObjectId(aarav.user.id),
        code: 'FI-2002',
        type: 'found',
        title: 'Other Community Item',
        status: 'Posted',
        updatedAt: new Date(),
      },
    ]);

    const historyRes = await request(harness.app)
      .get('/api/v1/users/me/history')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.counts.lost).toBe(1);
    expect(historyRes.body.data.counts.found).toBe(0);
    expect(historyRes.body.data.lostItems[0].title).toBe('Lost Backpack');

    // Block Priya so export includes blockedUsers display name (without email!)
    await request(harness.app)
      .post('/api/v1/users/me/blocked')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ targetUserId: priya.user.id });

    // Data export returns clean personal data without secrets or peer emails
    const exportRes = await request(harness.app)
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(exportRes.status).toBe(200);
    const exp = exportRes.body.data.export;
    expect(exp.account.email).toBe('aarav.sharma@university.edu');
    expect(exp.account.passwordHash).toBeUndefined();
    expect(exp.blockedUsers[0].displayName).toBe('Priya Nair');
    expect(exp.blockedUsers[0].email).toBeUndefined();
    expect(exp.notificationPreferences.criticalSecurityEmails).toBe(true);
    expect(await AuditEventModel.findOne({ action: 'DATA_EXPORTED' })).not.toBeNull();

    // Open claim blocks account deletion (FR-USER-04)
    await db.collection('claims').insertOne({
      communityId: univ!._id,
      claimantId: new Types.ObjectId(aarav.user.id),
      itemTitle: 'Found Wallet',
      status: 'Requested',
      updatedAt: new Date(),
    });

    const blockedDelete = await request(harness.app)
      .post('/api/v1/users/me/deletion-request')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ reason: 'Leaving campus' });
    expect(blockedDelete.status).toBe(409);
    expect(blockedDelete.body.error.code).toBe('ACTIVE_CLAIMS_BLOCK_DELETION');

    // Once claim is closed, deletion request queues for 30 days and can be cancelled
    await db.collection('claims').updateMany({}, { $set: { status: 'Completed' } });

    const delRes = await request(harness.app)
      .post('/api/v1/users/me/deletion-request')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ reason: 'Graduated' });
    expect(delRes.status).toBe(202);
    expect(delRes.body.data.deletionScheduledFor).toBeTruthy();
    expect(await AuditEventModel.findOne({ action: 'ACCOUNT_DELETION_REQUESTED' })).not.toBeNull();

    const cancelRes = await request(harness.app)
      .delete('/api/v1/users/me/deletion-request')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.cancelled).toBe(true);
    expect(await AuditEventModel.findOne({ action: 'ACCOUNT_DELETION_CANCELLED' })).not.toBeNull();
  });
});
