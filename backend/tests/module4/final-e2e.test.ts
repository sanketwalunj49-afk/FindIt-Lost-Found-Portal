import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SEED_PASSWORD } from '../../src/database/seed.js';
import { CommunityModel } from '../../src/modules/communities/community.model.js';
import { DropOffPointModel } from '../../src/modules/drop-off-points/drop-off-point.model.js';
import { createModuleOneTestHarness, type ModuleOneTestHarness } from '../module1/test-helpers.js';

function buildMinimalJpeg(): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const app0Data = Buffer.from('JFIF\0\x01\x01\x00\x00\x01\x00\x01\x00\x00', 'binary');
  const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, app0Data.length + 2]), app0Data]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x11, 0x22]);
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([soi, app0, sos, eoi]);
}

describe('Module 4 (Final): Full End-to-End Integration Across All 4 Modules', () => {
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

  async function loginAs(email: string) {
    const res = await request(harness.app).post('/api/v1/auth/login').send({
      email,
      password: DEFAULT_SEED_PASSWORD,
    });
    expect(res.status).toBe(200);
    return res.body.data as {
      accessToken: string;
      user: { id: string; role: string; displayName: string };
      activeCommunity: { id: string; slug: string };
    };
  }

  async function uploadTestPhoto(token: string): Promise<string> {
    const res = await request(harness.app)
      .post('/api/v1/items/media')
      .set('Authorization', `Bearer ${token}`)
      .send({ dataUrl: `data:image/jpeg;base64,${buildMinimalJpeg().toString('base64')}` });
    expect(res.status).toBe(201);
    return res.body.data.media.id as string;
  }

  it('executes complete geo-search, saved searches, match dismissal, claim approval, masked chat, mutual handover, and reporting lifecycle', async () => {
    const aarav = await loginAs('aarav.sharma@university.edu');
    const priya = await loginAs('priya.nair@university.edu');
    const meera = await loginAs('meera.rao@university.edu');
    const jordan = await loginAs('jordan.davis@findit.portal');
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    const dropOff = await DropOffPointModel.findOne({ communityId: univ!._id, active: true });

    // 1. Priya posts a non-sensitive found bottle near Science Library (with geo coords)
    const mediaId = await uploadTestPhoto(priya.accessToken);
    const foundBottleRes = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({
        type: 'found',
        title: 'Found Blue Hydro Bottle',
        category: 'Water Bottles & Gear',
        publicDescription: 'Insulated blue bottle found near 2nd floor study tables',
        privateIdentifyingDetail: 'Sticker of a red fox on bottom',
        dateOccurred: new Date(Date.now() - 3600_000).toISOString(),
        locationZone: 'Science Library',
        approxCoords: { lat: 37.775, lng: -122.419 },
        storageMethod: 'drop_off',
        dropOffPointId: dropOff!._id.toString(),
        mediaIds: [mediaId],
      });
    expect(foundBottleRes.status).toBe(201);
    const bottleId = foundBottleRes.body.data.item.id as string;

    // 2. Aarav posts a matching lost bottle
    const lostBottleRes = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({
        type: 'lost',
        title: 'Lost Blue Hydro Bottle',
        category: 'Water Bottles & Gear',
        publicDescription: 'Left my blue insulated bottle in Science Library',
        dateOccurred: new Date(Date.now() - 7200_000).toISOString(),
        locationZone: 'Science Library',
        approxCoords: { lat: 37.7752, lng: -122.4191 },
      });
    expect(lostBottleRes.status).toBe(201);
    const lostBottleId = lostBottleRes.body.data.item.id as string;

    // 3. Discovery geo-radius search (1 km radius returns bottle sorted by distance)
    const searchRes = await request(harness.app)
      .get('/api/v1/discovery/search')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .query({ q: 'bottle', lat: 37.775, lng: -122.419, radiusKm: 1 });
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.items.length).toBe(2);
    expect(searchRes.body.data.items[0].distanceKm).toBe(0);

    // 4. Saved searches CRUD (FR-SRCH-06)
    const saved = await request(harness.app)
      .post('/api/v1/discovery/saved-searches')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ query: 'hydro', typeFilter: 'found', categoryFilter: 'Water Bottles & Gear' });
    expect(saved.status).toBe(201);
    const savedId = saved.body.data.savedSearch.id as string;
    expect(
      (
        await request(harness.app)
          .get('/api/v1/discovery/saved-searches')
          .set('Authorization', `Bearer ${aarav.accessToken}`)
      ).body.data.savedSearches
    ).toHaveLength(1);
    expect(
      (
        await request(harness.app)
          .delete(`/api/v1/discovery/saved-searches/${savedId}`)
          .set('Authorization', `Bearer ${aarav.accessToken}`)
      ).status
    ).toBe(200);

    // 5. Rule-based match list + dismiss (FR-MATCH-01..03)
    const matchesBefore = await request(harness.app)
      .get('/api/v1/discovery/matches')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(matchesBefore.status).toBe(200);
    expect(matchesBefore.body.data.matches.length).toBe(1);

    await request(harness.app)
      .post('/api/v1/discovery/matches/dismiss')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ lostItemId: lostBottleId, foundItemId: bottleId });

    const matchesAfter = await request(harness.app)
      .get('/api/v1/discovery/matches')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(matchesAfter.body.data.matches).toHaveLength(0);

    // 6. Claim cannot be made on own item
    const selfClaim = await request(harness.app)
      .post('/api/v1/claims')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({
        itemId: bottleId,
        answerToQuestion: 'Red fox sticker',
        uniqueIdentifierDesc: 'Dent near cap',
      });
    expect(selfClaim.status).toBe(400);

    // 7. Aarav submits claim (auto-creates masked thread + notifies Priya)
    const claim1Res = await request(harness.app)
      .post('/api/v1/claims')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({
        itemId: bottleId,
        answerToQuestion: 'Red fox sticker on the bottom',
        uniqueIdentifierDesc: 'Small dent near the cap',
      });
    expect(claim1Res.status).toBe(201);
    const claim1Id = claim1Res.body.data.claim.id as string;
    const threadId = claim1Res.body.data.threadId as string;

    // Cross-module check: Module 2 account deletion is BLOCKED while claim1 is active!
    const blockedDelete = await request(harness.app)
      .post('/api/v1/users/me/deletion-request')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ reason: 'Testing guard' });
    expect(blockedDelete.status).toBe(409);
    expect(blockedDelete.body.error.code).toBe('ACTIVE_CLAIMS_BLOCK_DELETION');

    // Notifications centre received claim alert for Priya
    const priyaNotifs = await request(harness.app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${priya.accessToken}`);
    expect(priyaNotifs.status).toBe(200);
    expect(priyaNotifs.body.data.unreadCount).toBeGreaterThanOrEqual(1);
    expect(
      (
        await request(harness.app)
          .post('/api/v1/notifications/read-all')
          .set('Authorization', `Bearer ${priya.accessToken}`)
      ).status
    ).toBe(200);

    // Competing claim by Super Admin Jordan -> approving Aarav puts Jordan On Hold (FR-CLAIM-06)
    const claim2Res = await request(harness.app)
      .post('/api/v1/claims')
      .set('Authorization', `Bearer ${jordan.accessToken}`)
      .send({
        itemId: bottleId,
        answerToQuestion: 'Guessing blue sticker',
        uniqueIdentifierDesc: 'No dents',
      });
    expect(claim2Res.status).toBe(201);
    const claim2Id = claim2Res.body.data.claim.id as string;

    const approve1 = await request(harness.app)
      .post(`/api/v1/claims/${claim1Id}/decide`)
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({ decision: 'approve', reason: 'Exact sticker match' });
    expect(approve1.status).toBe(200);
    expect(approve1.body.data.claim.status).toBe('Verified');

    const jordanClaims = await request(harness.app)
      .get('/api/v1/claims')
      .set('Authorization', `Bearer ${jordan.accessToken}`)
      .query({ itemId: bottleId });
    expect(
      (jordanClaims.body.data.claims as { id: string; status: string }[]).find(
        (c) => c.id === claim2Id
      )?.status
    ).toBe('On Hold');

    // 8. Masked messaging: non-participant Meera gets 403 on non-escalated thread
    expect(
      (
        await request(harness.app)
          .get(`/api/v1/messages/threads/${threadId}`)
          .set('Authorization', `Bearer ${meera.accessToken}`)
      ).status
    ).toBe(403);

    // Sending phone number triggers safety warning; zero email exposure
    const msgRes = await request(harness.app)
      .post(`/api/v1/messages/threads/${threadId}`)
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ text: 'I can pick it up today! Call 9876543210 if needed.' });
    expect(msgRes.status).toBe(201);
    expect(msgRes.body.data.warning).toContain('phone');
    expect(msgRes.body.data.message.senderEmail).toBeUndefined();

    // Module 2 block prevents sending messages between blocked users!
    await request(harness.app)
      .post('/api/v1/users/me/blocked')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({ targetUserId: aarav.user.id });

    const blockedMsg = await request(harness.app)
      .post(`/api/v1/messages/threads/${threadId}`)
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ text: 'Still there?' });
    expect(blockedMsg.status).toBe(403);
    expect(blockedMsg.body.error.code).toBe('USER_BLOCKED');

    // Unblock so handover completes
    await request(harness.app)
      .delete(`/api/v1/users/me/blocked/${aarav.user.id}`)
      .set('Authorization', `Bearer ${priya.accessToken}`);

    // 9. Schedule handover + mutual confirmation -> Returned!
    const sched = await request(harness.app)
      .post(`/api/v1/claims/${claim1Id}/schedule-handover`)
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({
        place: 'Science Library Desk',
        dateTime: new Date(Date.now() + 3600_000).toISOString(),
      });
    expect(sched.status).toBe(200);

    const confirm1 = await request(harness.app)
      .post(`/api/v1/claims/${claim1Id}/confirm-handover`)
      .set('Authorization', `Bearer ${priya.accessToken}`);
    expect(confirm1.status).toBe(200);
    expect(confirm1.body.data.itemStatus).toBe('Awaiting Confirmation');

    const confirm2 = await request(harness.app)
      .post(`/api/v1/claims/${claim1Id}/confirm-handover`)
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(confirm2.status).toBe(200);
    expect(confirm2.body.data.itemStatus).toBe('Returned');
    expect(confirm2.body.data.claim.status).toBe('Completed');

    // 10. Sensitive item requires ADMIN approval (FR-CLAIM-05)
    const idPhoto = await uploadTestPhoto(priya.accessToken);
    const idCardRes = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({
        type: 'found',
        title: '=CMD|Student ID Card',
        category: 'ID Cards & Badges',
        publicDescription: 'Found campus ID badge near Student Union',
        privateIdentifyingDetail: 'Name starts with A, masked photo',
        dateOccurred: new Date(Date.now() - 1800_000).toISOString(),
        locationZone: 'Student Union',
        storageMethod: 'drop_off',
        dropOffPointId: dropOff!._id.toString(),
        mediaIds: [idPhoto],
      });
    expect(idCardRes.status).toBe(201);
    const idCardId = idCardRes.body.data.item.id as string;

    const sensClaim = await request(harness.app)
      .post('/api/v1/claims')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({
        itemId: idCardId,
        answerToQuestion: 'My full name is Aarav Sharma',
        uniqueIdentifierDesc: '2nd Year CS badge',
      });
    const sensClaimId = sensClaim.body.data.claim.id as string;

    const directApproveBlocked = await request(harness.app)
      .post(`/api/v1/claims/${sensClaimId}/decide`)
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({ decision: 'approve' });
    expect(directApproveBlocked.status).toBe(403);
    expect(directApproveBlocked.body.error.code).toBe('ADMIN_APPROVAL_REQUIRED');

    const adminApprove = await request(harness.app)
      .post(`/api/v1/claims/${sensClaimId}/decide`)
      .set('Authorization', `Bearer ${meera.accessToken}`)
      .send({ decision: 'approve', reason: 'Verified student ID at desk' });
    expect(adminApprove.status).toBe(200);

    // 11. 3 distinct flags auto-hide item to Under Review (FR-TRUST-02)
    await request(harness.app)
      .post('/api/v1/moderation/flags')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ targetType: 'item', targetId: idCardId, targetTitle: 'ID Card', reason: 'Visible digits' });
    await request(harness.app)
      .post('/api/v1/moderation/flags')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({ targetType: 'item', targetId: idCardId, targetTitle: 'ID Card', reason: 'Double check masking' });
    const thirdFlag = await request(harness.app)
      .post('/api/v1/moderation/flags')
      .set('Authorization', `Bearer ${jordan.accessToken}`)
      .send({ targetType: 'item', targetId: idCardId, targetTitle: 'ID Card', reason: 'Needs admin check' });
    expect(thirdFlag.status).toBe(201);
    expect(thirdFlag.body.data.autoHidden).toBe(true);

    // Duplicate flag rejected
    const dupFlag = await request(harness.app)
      .post('/api/v1/moderation/flags')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ targetType: 'item', targetId: idCardId, targetTitle: 'ID Card', reason: 'Again' });
    expect(dupFlag.status).toBe(409);

    // 12. Admin moderation queue, reporting reconciliation, formula-safe CSV, & Super Admin metrics
    const casesRes = await request(harness.app)
      .get('/api/v1/moderation/cases')
      .set('Authorization', `Bearer ${meera.accessToken}`);
    expect(casesRes.status).toBe(200);
    expect(casesRes.body.data.cases.length).toBeGreaterThanOrEqual(3);

    const summaryRes = await request(harness.app)
      .get('/api/v1/reports/summary')
      .set('Authorization', `Bearer ${meera.accessToken}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.summary.totalReported).toBe(3);
    expect(summaryRes.body.data.summary.returned).toBe(1);
    expect(summaryRes.body.data.summary.flaggedItems).toBe(1);

    const csvRes = await request(harness.app)
      .get('/api/v1/reports/export-csv')
      .set('Authorization', `Bearer ${meera.accessToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain("'=CMD|Student ID Card"); // CSV formula injection neutralized!
    expect(csvRes.text).not.toContain('Red fox sticker'); // private detail excluded!

    // Platform cross-community report: 403 for member/community admin, 200 for Super Admin
    expect(
      (
        await request(harness.app)
          .get('/api/v1/reports/platform')
          .set('Authorization', `Bearer ${meera.accessToken}`)
      ).status
    ).toBe(403);
    const platRes = await request(harness.app)
      .get('/api/v1/reports/platform')
      .set('Authorization', `Bearer ${jordan.accessToken}`);
    expect(platRes.status).toBe(200);
    expect(platRes.body.data.totals.communities).toBe(2);
    expect(platRes.body.data.totals.returned).toBe(1);
  });

  it('enforces ObjectId guards, finalized claim cancel/dispute guards, participant-only message reporting, and tenant-verified item flagging', async () => {
    const aarav = await loginAs('aarav.sharma@university.edu');
    const priya = await loginAs('priya.nair@university.edu');
    const meera = await loginAs('meera.rao@university.edu');
    const jordan = await loginAs('jordan.davis@findit.portal');
    const corp = await CommunityModel.findOne({ slug: 'comm-corp' });
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    const dropOff = await DropOffPointModel.findOne({ communityId: univ!._id, active: true });

    // Invalid ObjectIds on claim lifecycle routes return 404 (not 500)
    expect(
      (
        await request(harness.app)
          .post('/api/v1/claims/not-an-object-id/schedule-handover')
          .set('Authorization', `Bearer ${aarav.accessToken}`)
          .send({ place: 'Desk', dateTime: new Date(Date.now() + 3600_000).toISOString() })
      ).status
    ).toBe(404);
    expect(
      (
        await request(harness.app)
          .post('/api/v1/claims/not-an-object-id/confirm-handover')
          .set('Authorization', `Bearer ${aarav.accessToken}`)
      ).status
    ).toBe(404);
    expect(
      (
        await request(harness.app)
          .post('/api/v1/claims/not-an-object-id/dispute')
          .set('Authorization', `Bearer ${aarav.accessToken}`)
          .send({ reason: 'Missing item' })
      ).status
    ).toBe(404);
    expect(
      (
        await request(harness.app)
          .post('/api/v1/claims/not-an-object-id/desk-return')
          .set('Authorization', `Bearer ${meera.accessToken}`)
          .send({ reason: 'Verified' })
      ).status
    ).toBe(404);

    // Non-participant cannot report a message in a private thread
    const mediaId = await uploadTestPhoto(priya.accessToken);
    const foundRes = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({
        type: 'found',
        title: 'Found Black Umbrella',
        category: 'Other Valuables',
        publicDescription: 'Compact black umbrella left in lobby',
        privateIdentifyingDetail: 'Wooden curved handle',
        dateOccurred: new Date(Date.now() - 3600_000).toISOString(),
        locationZone: 'Main Lobby',
        storageMethod: 'drop_off',
        dropOffPointId: dropOff!._id.toString(),
        mediaIds: [mediaId],
      });
    expect(foundRes.status).toBe(201);
    const itemId = foundRes.body.data.item.id as string;

    const claimRes = await request(harness.app)
      .post('/api/v1/claims')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({
        itemId,
        answerToQuestion: 'Wooden handle',
        uniqueIdentifierDesc: 'Initials AS',
      });
    expect(claimRes.status).toBe(201);
    const claimId = claimRes.body.data.claim.id as string;
    const threadId = claimRes.body.data.threadId as string;

    const msgRes = await request(harness.app)
      .post(`/api/v1/messages/threads/${threadId}`)
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ text: 'Hello, checking on the umbrella.' });
    const messageId = msgRes.body.data.message.id as string;

    expect(
      (
        await request(harness.app)
          .post(`/api/v1/messages/${messageId}/report`)
          .set('Authorization', `Bearer ${meera.accessToken}`)
          .send({ reason: 'Trying to report non-escalated private message' })
      ).status
    ).toBe(403);

    // Rejecting claim allows exactly 1 resubmission; cancelling rejected claim is blocked
    await request(harness.app)
      .post(`/api/v1/claims/${claimId}/decide`)
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({ decision: 'reject', reason: 'Need more detail' });

    expect(
      (
        await request(harness.app)
          .post(`/api/v1/claims/${claimId}/cancel`)
          .set('Authorization', `Bearer ${aarav.accessToken}`)
      ).status
    ).toBe(400);
    expect(
      (
        await request(harness.app)
          .post(`/api/v1/claims/${claimId}/dispute`)
          .set('Authorization', `Bearer ${aarav.accessToken}`)
          .send({ reason: 'Disputing rejected claim' })
      ).status
    ).toBe(400);

    // Invalid proofMediaId rejected even on resubmission
    expect(
      (
        await request(harness.app)
          .post('/api/v1/claims')
          .set('Authorization', `Bearer ${aarav.accessToken}`)
          .send({
            itemId,
            answerToQuestion: 'Wooden handle with brass tip',
            uniqueIdentifierDesc: 'Initials AS on tag',
            proofMediaIds: ['bad-media-id'],
          })
      ).status
    ).toBe(400);

    // Valid resubmission succeeds once
    expect(
      (
        await request(harness.app)
          .post('/api/v1/claims')
          .set('Authorization', `Bearer ${aarav.accessToken}`)
          .send({
            itemId,
            answerToQuestion: 'Wooden handle with brass tip',
            uniqueIdentifierDesc: 'Initials AS on tag',
          })
      ).status
    ).toBe(200);

    // Cross-tenant item flag returns 404 (not probing leak)
    const switchRes = await request(harness.app)
      .post('/api/v1/auth/switch-community')
      .set('Authorization', `Bearer ${jordan.accessToken}`)
      .send({ communityId: corp!._id.toString() });
    expect(switchRes.status).toBe(200);
    expect(
      (
        await request(harness.app)
          .post('/api/v1/moderation/flags')
          .set('Authorization', `Bearer ${switchRes.body.data.accessToken}`)
          .send({
            targetType: 'item',
            targetId: itemId,
            targetTitle: 'Umbrella',
            reason: 'Cross-tenant flag attempt',
          })
      ).status
    ).toBe(404);

    // Invalid item flag ObjectId returns 404
    expect(
      (
        await request(harness.app)
          .post('/api/v1/moderation/flags')
          .set('Authorization', `Bearer ${aarav.accessToken}`)
          .send({
            targetType: 'item',
            targetId: 'invalid-item-id',
            targetTitle: 'Fake Item',
            reason: 'Testing guard',
          })
      ).status
    ).toBe(404);
  });
});
