import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SEED_PASSWORD } from '../../src/database/seed.js';
import { CommunityModel } from '../../src/modules/communities/community.model.js';
import { createModuleOneTestHarness, type ModuleOneTestHarness } from '../module1/test-helpers.js';

describe('Report Replies (Lost & Found)', () => {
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
    return res.body.data.accessToken as string;
  }

  it('allows community members to reply on lost reports, notifies owner, flags phone tips, and enforces tenant + delete permissions', async () => {
    const aaravToken = await loginAs('aarav.sharma@university.edu');
    const priyaToken = await loginAs('priya.nair@university.edu');
    const meeraToken = await loginAs('meera.rao@university.edu');
    const jordanToken = await loginAs('jordan.davis@findit.portal');
    const corp = await CommunityModel.findOne({ slug: 'comm-corp' });

    // Aarav posts a lost keys report
    const lostRes = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${aaravToken}`)
      .send({
        type: 'lost',
        title: 'Lost Bike Keys',
        category: 'Keys & Fobs',
        publicDescription: 'Silver bike keys dropped near Science Library',
        dateOccurred: new Date(Date.now() - 3600_000).toISOString(),
        locationZone: 'Science Library',
      });
    expect(lostRes.status).toBe(201);
    const itemId = lostRes.body.data.item.id as string;

    // Priya replies to Aarav's lost report (includes phone -> safety warning)
    const replyRes = await request(harness.app)
      .post(`/api/v1/items/${itemId}/replies`)
      .set('Authorization', `Bearer ${priyaToken}`)
      .send({ message: 'I found your keys near the desk! Call 9876543210.' });
    expect(replyRes.status).toBe(201);
    expect(replyRes.body.data.reply.authorDisplayName).toBe('Priya Nair');
    expect(replyRes.body.data.reply.authorIsOwner).toBe(false);
    expect(replyRes.body.data.reply.authorEmail).toBeUndefined();
    expect(replyRes.body.data.warning).toContain('phone');
    const replyId = replyRes.body.data.reply.id as string;

    // Owner (Aarav) received an in-app notification
    const notifs = await request(harness.app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${aaravToken}`);
    expect(notifs.status).toBe(200);
    expect(notifs.body.data.unreadCount).toBeGreaterThanOrEqual(1);

    // Owner can list replies
    const listRes = await request(harness.app)
      .get(`/api/v1/items/${itemId}/replies`)
      .set('Authorization', `Bearer ${aaravToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.replies).toHaveLength(1);

    // Another member (Aarav, not reply author or admin) cannot delete Priya's reply
    expect(
      (
        await request(harness.app)
          .delete(`/api/v1/items/${itemId}/replies/${replyId}`)
          .set('Authorization', `Bearer ${aaravToken}`)
      ).status
    ).toBe(403);

    // Cross-tenant reply attempt returns 404
    const switchRes = await request(harness.app)
      .post('/api/v1/auth/switch-community')
      .set('Authorization', `Bearer ${jordanToken}`)
      .send({ communityId: corp!._id.toString() });
    expect(switchRes.status).toBe(200);
    expect(
      (
        await request(harness.app)
          .post(`/api/v1/items/${itemId}/replies`)
          .set('Authorization', `Bearer ${switchRes.body.data.accessToken}`)
          .send({ message: 'Cross-tenant reply attempt' })
      ).status
    ).toBe(404);

    // Admin (Meera) can delete the reply
    expect(
      (
        await request(harness.app)
          .delete(`/api/v1/items/${itemId}/replies/${replyId}`)
          .set('Authorization', `Bearer ${meeraToken}`)
      ).status
    ).toBe(200);
  });
});
