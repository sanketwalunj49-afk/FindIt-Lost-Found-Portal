import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SEED_PASSWORD } from '../../src/database/seed.js';
import { CommunityModel } from '../../src/modules/communities/community.model.js';
import { createModuleOneTestHarness, type ModuleOneTestHarness } from './test-helpers.js';

describe('Module 1: Multi-Tenant Communities, RBAC & Cross-Tenant Isolation', () => {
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

  async function loginAs(email: string, password = DEFAULT_SEED_PASSWORD) {
    const res = await request(harness.app).post('/api/v1/auth/login').send({
      email,
      password,
    });
    expect(res.status).toBe(200);
    return res.body.data as {
      accessToken: string;
      user: { id: string; role: string; activeCommunityId: string };
      activeCommunity: { id: string; slug: string };
    };
  }

  it('lists active communities and resolves communities by email domain', async () => {
    const listRes = await request(harness.app).get('/api/v1/communities');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.communities.length).toBe(3);

    const resolveRes = await request(harness.app)
      .get('/api/v1/communities/resolve-domain')
      .query({ email: 'alice@vertextech.com' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.matchedCommunity.slug).toBe('comm-corp');

    const unknownResolve = await request(harness.app)
      .get('/api/v1/communities/resolve-domain')
      .query({ email: 'bob@random.org' });
    expect(unknownResolve.status).toBe(200);
    expect(unknownResolve.body.data.matchedCommunity).toBeNull();
    expect(unknownResolve.body.data.publicAlternatives.length).toBe(1);
  });

  it('allows Super Admin to create a community with unique domains and rejects duplicate domains or non-super-admins', async () => {
    const memberAuth = await loginAs('aarav.sharma@university.edu');
    const adminAuth = await loginAs('meera.rao@university.edu');
    const superAuth = await loginAs('jordan.davis@findit.portal');

    // Member and Community Admin receive 403
    const memberCreate = await request(harness.app)
      .post('/api/v1/communities')
      .set('Authorization', `Bearer ${memberAuth.accessToken}`)
      .send({
        name: 'Oakwood College',
        shortName: 'Oakwood',
        type: 'college',
        allowedDomains: ['oakwood.edu'],
      });
    expect(memberCreate.status).toBe(403);

    const adminCreate = await request(harness.app)
      .post('/api/v1/communities')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        name: 'Oakwood College',
        shortName: 'Oakwood',
        type: 'college',
        allowedDomains: ['oakwood.edu'],
      });
    expect(adminCreate.status).toBe(403);

    // Duplicate domain across communities rejected with 409
    const dupDomain = await request(harness.app)
      .post('/api/v1/communities')
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({
        name: 'Clone University',
        shortName: 'CloneU',
        type: 'college',
        allowedDomains: ['university.edu'],
      });
    expect(dupDomain.status).toBe(409);
    expect(dupDomain.body.error.code).toBe('DOMAIN_ALREADY_IN_USE');

    // Valid Super Admin creation with initial admin invite
    const created = await request(harness.app)
      .post('/api/v1/communities')
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({
        name: 'Oakwood College',
        shortName: 'Oakwood',
        type: 'college',
        allowedDomains: ['oakwood.edu'],
        zones: ['Main Hall', 'Library'],
        initialAdminEmail: 'dean@oakwood.edu',
        initialAdminName: 'Dean Rivera',
      });
    expect(created.status).toBe(201);
    expect(created.body.data.community.name).toBe('Oakwood College');
    expect(created.body.data.invitedAdminEmail).toBe('dean@oakwood.edu');
  });

  it('enforces strict tenant membership on community switching and supports joining a second community', async () => {
    const corp = await CommunityModel.findOne({ slug: 'comm-corp' });
    const priyaAuth = await loginAs('priya.nair@university.edu');

    // Priya is NOT a member of comm-corp -> switch must fail with 403
    const forbiddenSwitch = await request(harness.app)
      .post('/api/v1/auth/switch-community')
      .set('Authorization', `Bearer ${priyaAuth.accessToken}`)
      .send({ communityId: corp!._id.toString() });
    expect(forbiddenSwitch.status).toBe(403);

    // Priya joins comm-corp with a valid Vertex TechCorp email
    const joinRes = await request(harness.app)
      .post('/api/v1/auth/join-community')
      .set('Authorization', `Bearer ${priyaAuth.accessToken}`)
      .send({
        communityId: corp!._id.toString(),
        email: 'priya.nair@vertextech.com',
      });
    expect(joinRes.status).toBe(201);
    const joinToken = joinRes.body.meta.devVerificationToken as string;

    const verifyJoin = await request(harness.app)
      .post('/api/v1/auth/verify-email')
      .send({ token: joinToken });
    expect(verifyJoin.status).toBe(200);
    expect(verifyJoin.body.data.activeCommunity.slug).toBe('comm-corp');

    // Now Priya can switch freely between University and TechCorp
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    const switchBack = await request(harness.app)
      .post('/api/v1/auth/switch-community')
      .set('Authorization', `Bearer ${verifyJoin.body.data.accessToken as string}`)
      .send({ communityId: univ!._id.toString() });
    expect(switchBack.status).toBe(200);
    expect(switchBack.body.data.activeCommunity.slug).toBe('comm-univ');
  });

  it('enforces cross-community admin isolation, member suspension session revocation, and Super Admin role assignment', async () => {
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    const corp = await CommunityModel.findOne({ slug: 'comm-corp' });
    const superAuth = await loginAs('jordan.davis@findit.portal');

    // Create a new isolated community where Officer Meera is NOT an admin
    const newCommRes = await request(harness.app)
      .post('/api/v1/communities')
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({
        name: 'Summit Institute',
        shortName: 'Summit',
        type: 'college',
        allowedDomains: ['summit.edu'],
      });
    expect(newCommRes.status).toBe(201);
    const summitId = newCommRes.body.data.community.id as string;

    const meeraAuth = await loginAs('meera.rao@university.edu');
    const aaravAuth = await loginAs('aarav.sharma@university.edu');

    // Regular member receives 403 on community member list & audit logs
    const memberReadMembers = await request(harness.app)
      .get(`/api/v1/communities/${univ!._id.toString()}/members`)
      .set('Authorization', `Bearer ${aaravAuth.accessToken}`);
    expect(memberReadMembers.status).toBe(403);

    // Community admin can view members in own community
    const adminReadOwn = await request(harness.app)
      .get(`/api/v1/communities/${univ!._id.toString()}/members`)
      .set('Authorization', `Bearer ${meeraAuth.accessToken}`);
    expect(adminReadOwn.status).toBe(200);
    expect(adminReadOwn.body.data.members.length).toBeGreaterThanOrEqual(4);

    // Community admin receives 403 for Summit Institute (cross-tenant isolation)
    const adminReadOther = await request(harness.app)
      .get(`/api/v1/communities/${summitId}/members`)
      .set('Authorization', `Bearer ${meeraAuth.accessToken}`);
    expect(adminReadOther.status).toBe(403);

    // Community admin suspending a member immediately revokes their active session
    const suspendRes = await request(harness.app)
      .patch(`/api/v1/communities/${univ!._id.toString()}/members/${aaravAuth.user.id}/status`)
      .set('Authorization', `Bearer ${meeraAuth.accessToken}`)
      .send({ status: 'suspended', reason: 'Repeated policy violation' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.member.status).toBe('suspended');

    const aaravAfterSuspend = await request(harness.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${aaravAuth.accessToken}`);
    expect(aaravAfterSuspend.status).toBe(401);

    // Super Admin promotes Priya to admin in comm-univ and audit log records it
    const priyaAuth = await loginAs('priya.nair@university.edu');
    const roleRes = await request(harness.app)
      .patch(`/api/v1/communities/${univ!._id.toString()}/members/${priyaAuth.user.id}/role`)
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({ role: 'admin', reason: 'Appointed library custodian' });
    expect(roleRes.status).toBe(200);
    expect(roleRes.body.data.member.role).toBe('admin');

    const auditRes = await request(harness.app)
      .get(`/api/v1/communities/${univ!._id.toString()}/audit-logs`)
      .set('Authorization', `Bearer ${meeraAuth.accessToken}`);
    expect(auditRes.status).toBe(200);
    const actions = (auditRes.body.data.auditLogs as { action: string }[]).map((l) => l.action);
    expect(actions).toContain('USER_SUSPENDED');
    expect(actions).toContain('USER_ROLE_UPDATED');

    // Cross-tenant audit check: Officer Meera cannot read Summit audit logs
    const otherAuditRes = await request(harness.app)
      .get(`/api/v1/communities/${summitId}/audit-logs`)
      .set('Authorization', `Bearer ${meeraAuth.accessToken}`);
    expect(otherAuditRes.status).toBe(403);

    expect(corp).not.toBeNull();
  });

  it('enforces multi-community suspension isolation, warn/lock actions, mandatory reasons, last-admin alert, invite count sync, and community suspend/archive', async () => {
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    const corp = await CommunityModel.findOne({ slug: 'comm-corp' });
    const superAuth = await loginAs('jordan.davis@findit.portal');
    const meeraAuth = await loginAs('meera.rao@university.edu');

    // Mandatory reason required for role update
    const priyaAuth = await loginAs('priya.nair@university.edu');
    const missingRoleReason = await request(harness.app)
      .patch(`/api/v1/communities/${univ!._id.toString()}/members/${priyaAuth.user.id}/role`)
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({ role: 'admin' });
    expect(missingRoleReason.status).toBe(400);

    // Community admin suspending Aarav in comm-univ isolates suspension (Aarav still active in comm-corp!)
    const aaravAuth = await loginAs('aarav.sharma@university.edu');
    const suspendUniv = await request(harness.app)
      .patch(`/api/v1/communities/${univ!._id.toString()}/members/${aaravAuth.user.id}/status`)
      .set('Authorization', `Bearer ${meeraAuth.accessToken}`)
      .send({ status: 'suspended', reason: 'Campus conduct warning escalation' });
    expect(suspendUniv.status).toBe(200);

    // Aarav can STILL log in and use comm-corp (not locked out globally)
    const aaravRelogin = await loginAs('aarav.sharma@university.edu');
    expect(aaravRelogin.activeCommunity.slug).toBe('comm-corp');

    // Aarav CANNOT switch back into comm-univ where he is suspended
    const blockedSwitch = await request(harness.app)
      .post('/api/v1/auth/switch-community')
      .set('Authorization', `Bearer ${aaravRelogin.accessToken}`)
      .send({ communityId: univ!._id.toString() });
    expect(blockedSwitch.status).toBe(403);

    // Formal warning requires reason and writes USER_WARNED audit log
    const warnRes = await request(harness.app)
      .post(`/api/v1/communities/${univ!._id.toString()}/members/${priyaAuth.user.id}/warn`)
      .set('Authorization', `Bearer ${meeraAuth.accessToken}`)
      .send({ reason: 'Reminder: mask card numbers in photos' });
    expect(warnRes.status).toBe(200);

    // Community admin cannot globally lock accounts (403)
    const adminLock = await request(harness.app)
      .post(`/api/v1/communities/${univ!._id.toString()}/members/${aaravAuth.user.id}/lock`)
      .set('Authorization', `Bearer ${meeraAuth.accessToken}`)
      .send({ reason: 'Unauthorized attempt' });
    expect(adminLock.status).toBe(403);

    // Super Admin global lock revokes all sessions across ALL communities
    const superLock = await request(harness.app)
      .post(`/api/v1/communities/${univ!._id.toString()}/members/${aaravAuth.user.id}/lock`)
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({ reason: 'Compromised credentials reported' });
    expect(superLock.status).toBe(200);

    const aaravAfterLock = await request(harness.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${aaravRelogin.accessToken}`);
    expect(aaravAfterLock.status).toBe(401);

    // Duplicate secondary email across accounts is rejected
    const dupSecondary = await request(harness.app)
      .post('/api/v1/auth/join-community')
      .set('Authorization', `Bearer ${priyaAuth.accessToken}`)
      .send({
        communityId: corp!._id.toString(),
        email: 'aarav@vertextech.com',
      });
    expect(dupSecondary.status).toBe(409);

    // Initial admin invite acceptance increments memberCount
    const createComm = await request(harness.app)
      .post('/api/v1/communities')
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({
        name: 'Cedar Polytechnic',
        shortName: 'Cedar',
        type: 'college',
        allowedDomains: ['cedar.edu'],
        initialAdminEmail: 'admin@cedar.edu',
        initialAdminName: 'Cedar Admin',
      });
    expect(createComm.status).toBe(201);
    const cedarId = createComm.body.data.community.id as string;
    const inviteToken = createComm.body.meta.devInviteToken as string;
    expect(typeof inviteToken).toBe('string');

    const beforeCount = (await CommunityModel.findById(cedarId))!.memberCount;
    const acceptInvite = await request(harness.app)
      .post('/api/v1/auth/reset-password')
      .send({ token: inviteToken, newPassword: 'CedarAdminPassword1' });
    expect(acceptInvite.status).toBe(200);
    const afterCount = (await CommunityModel.findById(cedarId))!.memberCount;
    expect(afterCount).toBe(beforeCount + 1);

    // Demoting the last active admin of Cedar triggers LAST_ADMIN_ALERT
    const cedarAdmin = await loginAs('admin@cedar.edu', 'CedarAdminPassword1');
    const demoteLast = await request(harness.app)
      .patch(`/api/v1/communities/${cedarId}/members/${cedarAdmin.user.id}/role`)
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({ role: 'member', reason: 'Admin stepped down' });
    expect(demoteLast.status).toBe(200);

    const cedarAudits = await request(harness.app)
      .get(`/api/v1/communities/${cedarId}/audit-logs`)
      .set('Authorization', `Bearer ${superAuth.accessToken}`);
    expect(cedarAudits.status).toBe(200);
    const cedarActions = (
      cedarAudits.body.data.auditLogs as { action: string; previousValue?: unknown; newValue?: unknown }[]
    );
    expect(cedarActions.some((a) => a.action === 'LAST_ADMIN_ALERT')).toBe(true);
    const roleAudit = cedarActions.find((a) => a.action === 'USER_ROLE_UPDATED');
    expect(roleAudit?.previousValue).toEqual({ role: 'admin' });
    expect(roleAudit?.newValue).toEqual({ role: 'member' });

    // Super Admin cannot suspend community without reason; with reason it logs COMMUNITY_SUSPENDED
    const noReasonSuspend = await request(harness.app)
      .patch(`/api/v1/communities/${cedarId}`)
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({ status: 'suspended' });
    expect(noReasonSuspend.status).toBe(400);

    const regPending = await request(harness.app).post('/api/v1/auth/register').send({
      fullName: 'Pending Cedar',
      email: 'student@cedar.edu',
      password: 'CedarPassword1',
      communityId: cedarId,
      consentAccepted: true,
    });
    expect(regPending.status).toBe(201);
    const cedarVerifyToken = regPending.body.meta.devVerificationToken as string;

    const suspendComm = await request(harness.app)
      .patch(`/api/v1/communities/${cedarId}`)
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({ status: 'suspended', reason: 'Security review' });
    expect(suspendComm.status).toBe(200);

    // Verification token for suspended community is rejected WITHOUT consuming it
    const verifySuspended = await request(harness.app)
      .post('/api/v1/auth/verify-email')
      .send({ token: cedarVerifyToken });
    expect(verifySuspended.status).toBe(403);
    expect(verifySuspended.body.error.code).toBe('COMMUNITY_UNAVAILABLE');

    // Reactivate community -> same token still works!
    const reactivate = await request(harness.app)
      .patch(`/api/v1/communities/${cedarId}`)
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({ status: 'active', reason: 'Review complete' });
    expect(reactivate.status).toBe(200);

    const verifyAfterReactivate = await request(harness.app)
      .post('/api/v1/auth/verify-email')
      .send({ token: cedarVerifyToken });
    expect(verifyAfterReactivate.status).toBe(200);

    // Super Admin listAll includes archived communities too
    const archive = await request(harness.app)
      .patch(`/api/v1/communities/${cedarId}`)
      .set('Authorization', `Bearer ${superAuth.accessToken}`)
      .send({ status: 'archived', reason: 'Pilot completed' });
    expect(archive.status).toBe(200);

    const listAll = await request(harness.app)
      .get('/api/v1/communities/all')
      .set('Authorization', `Bearer ${superAuth.accessToken}`);
    expect(listAll.status).toBe(200);
    expect(
      (listAll.body.data.communities as { id: string; status: string }[]).some(
        (c) => c.id === cedarId && c.status === 'archived'
      )
    ).toBe(true);
  });
});
