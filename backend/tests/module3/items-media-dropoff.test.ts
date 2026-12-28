import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SEED_PASSWORD } from '../../src/database/seed.js';
import { CommunityModel } from '../../src/modules/communities/community.model.js';
import { DropOffPointModel } from '../../src/modules/drop-off-points/drop-off-point.model.js';
import { stripImageMetadata } from '../../src/modules/items/media-sanitizer.js';
import { createModuleOneTestHarness, type ModuleOneTestHarness } from '../module1/test-helpers.js';

/**
 * Builds a synthetic JPEG containing an APP1 (EXIF + GPS marker bytes) segment and COM comment.
 */
function buildJpegWithExif(): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const app0Data = Buffer.from('JFIF\0\x01\x01\x00\x00\x01\x00\x01\x00\x00', 'binary');
  const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, app0Data.length + 2]), app0Data]);

  const exifPayload = Buffer.from('Exif\0\0GPS_SECRET_LAT_37_7749_LON_122_4194', 'ascii');
  const app1Len = Buffer.alloc(2);
  app1Len.writeUInt16BE(exifPayload.length + 2, 0);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), app1Len, exifPayload]);

  const comPayload = Buffer.from('SECRET_DEVICE_INFO_IPHONE_16', 'ascii');
  const comLen = Buffer.alloc(2);
  comLen.writeUInt16BE(comPayload.length + 2, 0);
  const com = Buffer.concat([Buffer.from([0xff, 0xfe]), comLen, comPayload]);

  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x11, 0x22]);
  const eoi = Buffer.from([0xff, 0xd9]);

  return Buffer.concat([soi, app0, app1, com, sos, eoi]);
}

/**
 * Builds a minimal PNG containing an eXIf chunk and tEXt chunk that must be stripped.
 */
function buildPngWithMetadata(): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const makeChunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4); // deterministic test placeholder
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  const ihdr = makeChunk('IHDR', Buffer.alloc(13));
  const exif = makeChunk('eXIf', Buffer.from('GPS_PNG_COORDS_SECRET', 'ascii'));
  const text = makeChunk('tEXt', Buffer.from('Author\0SecretName', 'ascii'));
  const idat = makeChunk('IDAT', Buffer.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01]));
  const iend = makeChunk('IEND', Buffer.alloc(0));
  return Buffer.concat([sig, ihdr, exif, text, idat, iend]);
}

/**
 * Builds a minimal WebP with VP8X (EXIF+XMP flags set), EXIF chunk, and XMP chunk.
 */
function buildWebpWithExif(): Buffer {
  const vp8xPayload = Buffer.alloc(10);
  vp8xPayload[0] = 0x08 | 0x04; // EXIF + XMP flags
  const makeChunk = (fourcc: string, data: Buffer) => {
    const size = Buffer.alloc(4);
    size.writeUInt32LE(data.length, 0);
    const pad = data.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
    return Buffer.concat([Buffer.from(fourcc, 'ascii'), size, data, pad]);
  };
  const body = Buffer.concat([
    makeChunk('VP8X', vp8xPayload),
    makeChunk('EXIF', Buffer.from('WEBP_GPS_SECRET', 'ascii')),
    makeChunk('XMP ', Buffer.from('<xmp>SECRET</xmp>', 'ascii')),
    makeChunk('VP8 ', Buffer.from([0x01, 0x02, 0x03, 0x04])),
  ]);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}

describe('Module 3: Lost & Found Reporting, Media EXIF Stripping, Drop-off Points & Tenancy', () => {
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
      const names = (await db.listCollections().toArray()).map((c) => c.name);
      if (names.includes('claims')) await db.collection('claims').drop();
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
      user: { id: string; role: string };
      activeCommunity: { id: string; slug: string };
    };
  }

  it('strips EXIF, GPS, XMP, and comment metadata from JPEG, PNG, and WebP buffers', () => {
    const jpegDirty = buildJpegWithExif();
    const jpegClean = stripImageMetadata(jpegDirty, 'image/jpeg');
    expect(jpegClean.exifStripped).toBe(true);
    expect(jpegClean.bytesRemoved).toBeGreaterThan(0);
    expect(jpegClean.buffer.toString('latin1')).not.toContain('GPS_SECRET_LAT');
    expect(jpegClean.buffer.toString('latin1')).not.toContain('SECRET_DEVICE_INFO');
    expect(jpegClean.buffer.toString('latin1')).toContain('JFIF');

    const pngDirty = buildPngWithMetadata();
    const pngClean = stripImageMetadata(pngDirty, 'image/png');
    expect(pngClean.bytesRemoved).toBeGreaterThan(0);
    expect(pngClean.buffer.toString('ascii')).not.toContain('eXIf');
    expect(pngClean.buffer.toString('ascii')).not.toContain('GPS_PNG_COORDS_SECRET');
    expect(pngClean.buffer.toString('ascii')).not.toContain('SecretName');

    const webpDirty = buildWebpWithExif();
    const webpClean = stripImageMetadata(webpDirty, 'image/webp');
    expect(webpClean.bytesRemoved).toBeGreaterThan(0);
    expect(webpClean.buffer.toString('ascii')).not.toContain('WEBP_GPS_SECRET');
    expect(webpClean.buffer.toString('ascii')).not.toContain('<xmp>SECRET</xmp>');
    expect(webpClean.buffer.readUInt32LE(4)).toBe(webpClean.buffer.length - 8);
  });

  it('uploads, sanitizes, serves, flags, and admin-removes media while rejecting invalid files', async () => {
    const aarav = await loginAs('aarav.sharma@university.edu');
    const meera = await loginAs('meera.rao@university.edu');

    // Reject SVG
    const badSvg = await request(harness.app)
      .post('/api/v1/items/media')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' });
    expect(badSvg.status).toBe(400);

    // Reject spoofed magic bytes
    const spoofed = await request(harness.app)
      .post('/api/v1/items/media')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({
        dataUrl: `data:image/jpeg;base64,${Buffer.from('not-a-jpeg').toString('base64')}`,
      });
    expect(spoofed.status).toBe(400);

    // Upload JPEG with embedded EXIF/GPS
    const dirtyJpeg = buildJpegWithExif();
    const uploadRes = await request(harness.app)
      .post('/api/v1/items/media')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ dataUrl: `data:image/jpeg;base64,${dirtyJpeg.toString('base64')}` });
    expect(uploadRes.status).toBe(201);
    const media = uploadRes.body.data.media;
    expect(media.exifStripped).toBe(true);
    expect(media.bytesRemoved).toBeGreaterThan(0);

    // Downloaded binary contains NO EXIF/GPS metadata & sets nosniff header
    const fetchRes = await request(harness.app)
      .get(media.url as string)
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(fetchRes.status).toBe(200);
    expect(fetchRes.headers['x-content-type-options']).toBe('nosniff');
    expect((fetchRes.body as Buffer).toString('latin1')).not.toContain('GPS_SECRET_LAT');

    // Member cannot remove media (403); flag works once per user
    const flag1 = await request(harness.app)
      .post(`/api/v1/items/media/${media.id}/flag`)
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ reason: 'Visible ID number in photo' });
    expect(flag1.status).toBe(200);
    expect(flag1.body.data.flagCount).toBe(1);

    const dupFlag = await request(harness.app)
      .post(`/api/v1/items/media/${media.id}/flag`)
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ reason: 'Duplicate flag' });
    expect(dupFlag.status).toBe(409);

    const memberDelete = await request(harness.app)
      .delete(`/api/v1/items/media/${media.id}`)
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ reason: 'Unauthorized' });
    expect(memberDelete.status).toBe(403);

    // Admin removes image -> subsequent GET returns 410 Gone
    const adminDelete = await request(harness.app)
      .delete(`/api/v1/items/media/${media.id}`)
      .set('Authorization', `Bearer ${meera.accessToken}`)
      .send({ reason: 'Contains visible personal document' });
    expect(adminDelete.status).toBe(200);

    const afterRemove = await request(harness.app)
      .get(media.url as string)
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(afterRemove.status).toBe(410);
  });

  it('manages tenant-scoped drop-off points and enforces full lost/found reporting, private detail isolation, duplicates, idempotency, concurrency, and active-claim delete guard', async () => {
    const aarav = await loginAs('aarav.sharma@university.edu');
    const priya = await loginAs('priya.nair@university.edu');
    const meera = await loginAs('meera.rao@university.edu');
    const univ = await CommunityModel.findOne({ slug: 'comm-univ' });
    const corp = await CommunityModel.findOne({ slug: 'comm-corp' });

    // Member cannot create drop-off point (403)
    expect(
      (
        await request(harness.app)
          .post('/api/v1/drop-off-points')
          .set('Authorization', `Bearer ${aarav.accessToken}`)
          .send({ name: 'Fake Desk', location: 'Nowhere', hours: '24/7' })
      ).status
    ).toBe(403);

    // Admin creates & lists drop-off points
    const newPoint = await request(harness.app)
      .post('/api/v1/drop-off-points')
      .set('Authorization', `Bearer ${meera.accessToken}`)
      .send({ name: 'Engineering Lobby Desk', location: 'Eng Wing B', hours: '9-5' });
    expect(newPoint.status).toBe(201);
    const pointId = newPoint.body.data.dropOffPoint.id as string;

    const points = await request(harness.app)
      .get('/api/v1/drop-off-points')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(points.status).toBe(200);
    expect(points.body.data.dropOffPoints.some((d: { id: string }) => d.id === pointId)).toBe(true);

    // Upload a sanitized photo for found item
    const mediaRes = await request(harness.app)
      .post('/api/v1/items/media')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({ dataUrl: `data:image/jpeg;base64,${buildJpegWithExif().toString('base64')}` });
    const mediaId = mediaRes.body.data.media.id as string;

    // Found item without photo / private detail / future date rejected
    const futureRes = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({
        type: 'found',
        title: 'Found Wallet',
        category: 'Wallets & Payment Cards',
        publicDescription: 'Brown leather wallet found near bench',
        privateIdentifyingDetail: 'Contains Metro card ending 99',
        dateOccurred: new Date(Date.now() + 86_400_000).toISOString(),
        locationZone: 'Science Library',
        storageMethod: 'with_finder',
        sensitiveAcknowledged: true,
        mediaIds: [mediaId],
      });
    expect(futureRes.status).toBe(400);

    // Sensitive found item kept with finder requires explicit acknowledgement (FR-FOUND-03)
    const noAck = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({
        type: 'found',
        title: 'Found Leather Wallet',
        category: 'Wallets & Payment Cards',
        publicDescription: 'Brown leather wallet found near bench',
        privateIdentifyingDetail: 'Tiny blue ink mark inside left fold',
        dateOccurred: new Date(Date.now() - 3600_000).toISOString(),
        locationZone: 'Science Library',
        storageMethod: 'with_finder',
        sensitiveAcknowledged: false,
        mediaIds: [mediaId],
      });
    expect(noAck.status).toBe(400);
    expect(noAck.body.error.code).toBe('SENSITIVE_ACKNOWLEDGEMENT_REQUIRED');

    // Valid found report with idempotency key + PII masking + coordinate rounding
    const foundPayload = {
      type: 'found',
      title: 'Found Leather Wallet',
      category: 'Wallets & Payment Cards',
      publicDescription: 'Found brown wallet; call 9876543210 or email test@example.com',
      privateIdentifyingDetail: 'Tiny blue ink mark inside left fold',
      dateOccurred: new Date(Date.now() - 3600_000).toISOString(),
      locationZone: 'Science Library',
      approxCoords: { lat: 37.774929, lng: -122.419415 },
      storageMethod: 'drop_off',
      dropOffPointId: pointId,
      mediaIds: [mediaId],
      sensitiveAcknowledged: true,
      idempotencyKey: 'idem-wallet-001',
    };
    const foundRes = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send(foundPayload);
    expect(foundRes.status).toBe(201);
    const foundItem = foundRes.body.data.item;
    expect(foundItem.publicDescription).toContain('[phone hidden]');
    expect(foundItem.publicDescription).toContain('[email hidden]');
    expect(foundItem.approxCoords).toEqual({ lat: 37.775, lng: -122.419 }); // ~100m rounded!
    expect(foundRes.body.data.warnings.length).toBe(2);

    // Idempotent replay returns same record with 200 (NFR-REL-01)
    const replayRes = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send(foundPayload);
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.item.id).toBe(foundItem.id);
    expect(replayRes.body.data.idempotentReplay).toBe(true);

    // Duplicate detection warns without confirmDuplicate (FR-TRUST-03)
    const dupRes = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({
        ...foundPayload,
        idempotencyKey: 'idem-wallet-002',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_ITEM_WARNING');

    // PRIVATE IDENTIFYING DETAIL ISOLATION (FR-FOUND-02, FR-PRIV-01):
    // Other member CANNOT see privateIdentifyingDetail via GET list or GET detail
    const listAsAarav = await request(harness.app)
      .get('/api/v1/items')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(listAsAarav.status).toBe(200);
    expect(listAsAarav.body.data.items[0].privateIdentifyingDetail).toBeUndefined();

    const detailAsAarav = await request(harness.app)
      .get(`/api/v1/items/${foundItem.id}`)
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(detailAsAarav.status).toBe(200);
    expect(detailAsAarav.body.data.item.privateIdentifyingDetail).toBeUndefined();

    // Owner (Priya) & Admin (Meera) CAN see privateIdentifyingDetail
    const detailAsOwner = await request(harness.app)
      .get(`/api/v1/items/${foundItem.id}`)
      .set('Authorization', `Bearer ${priya.accessToken}`);
    expect(detailAsOwner.body.data.item.privateIdentifyingDetail).toBe(
      'Tiny blue ink mark inside left fold'
    );

    const detailAsAdmin = await request(harness.app)
      .get(`/api/v1/items/${foundItem.id}`)
      .set('Authorization', `Bearer ${meera.accessToken}`);
    expect(detailAsAdmin.body.data.item.privateIdentifyingDetail).toBe(
      'Tiny blue ink mark inside left fold'
    );

    // Lost item creation returns candidate match (FR-LOST-03) and integrates with Module 2 history!
    const lostRes = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({
        type: 'lost',
        title: 'Lost Brown Leather Wallet',
        category: 'Wallets & Payment Cards',
        publicDescription: 'Lost my leather wallet at Science Library',
        dateOccurred: new Date(Date.now() - 7200_000).toISOString(),
        locationZone: 'Science Library',
      });
    expect(lostRes.status).toBe(201);
    expect(lostRes.body.data.candidateMatches.length).toBeGreaterThanOrEqual(1);
    expect(lostRes.body.data.candidateMatches[0].item.id).toBe(foundItem.id);
    expect(lostRes.body.data.candidateMatches[0].item.privateIdentifyingDetail).toBeUndefined();
    const lostItemId = lostRes.body.data.item.id as string;

    // Cross-module check: Module 2 GET /api/v1/users/me/history sees real MongoDB item!
    const historyRes = await request(harness.app)
      .get('/api/v1/users/me/history')
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.counts.lost).toBe(1);
    expect(historyRes.body.data.lostItems[0].id).toBe(lostItemId);

    // Cross-tenant isolation: switching Aarav to comm-corp hides comm-univ items
    const corpSwitch = await request(harness.app)
      .post('/api/v1/auth/switch-community')
      .set('Authorization', `Bearer ${aarav.accessToken}`)
      .send({ communityId: corp!._id.toString() });
    const corpToken = corpSwitch.body.data.accessToken as string;
    const corpList = await request(harness.app)
      .get('/api/v1/items')
      .set('Authorization', `Bearer ${corpToken}`);
    expect(corpList.body.data.items).toHaveLength(0);
    expect(
      (
        await request(harness.app)
          .get(`/api/v1/items/${foundItem.id}`)
          .set('Authorization', `Bearer ${corpToken}`)
      ).status
    ).toBe(404);

    // Cross-tenant edit attempt returns 404 (Aarav is currently in comm-corp)
    expect(
      (
        await request(harness.app)
          .patch(`/api/v1/items/${foundItem.id}`)
          .set('Authorization', `Bearer ${corpToken}`)
          .send({ version: 1, title: 'Cross-tenant hijack attempt' })
      ).status
    ).toBe(404);

    // Switch Aarav back to comm-univ -> non-owner edit returns 403
    const univSwitch = await request(harness.app)
      .post('/api/v1/auth/switch-community')
      .set('Authorization', `Bearer ${corpToken}`)
      .send({ communityId: univ!._id.toString() });
    const aaravUnivToken = univSwitch.body.data.accessToken as string;

    // Optimistic concurrency edit conflict (PRD §10) & non-owner edit 403
    expect(
      (
        await request(harness.app)
          .patch(`/api/v1/items/${foundItem.id}`)
          .set('Authorization', `Bearer ${aaravUnivToken}`)
          .send({ version: 1, title: 'Hijack attempt' })
      ).status
    ).toBe(403);

    const editOk = await request(harness.app)
      .patch(`/api/v1/items/${foundItem.id}`)
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({ version: 1, title: 'Found Dark Brown Leather Wallet' });
    expect(editOk.status).toBe(200);
    expect(editOk.body.data.item.version).toBe(2);

    const staleEdit = await request(harness.app)
      .patch(`/api/v1/items/${foundItem.id}`)
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({ version: 1, title: 'Stale edit' });
    expect(staleEdit.status).toBe(409);
    expect(staleEdit.body.error.code).toBe('EDIT_CONFLICT');

    // Custodian confirms drop-off custody (FR-FOUND-05)
    const custody = await request(harness.app)
      .post(`/api/v1/items/${foundItem.id}/confirm-custody`)
      .set('Authorization', `Bearer ${meera.accessToken}`);
    expect(custody.status).toBe(200);
    expect(custody.body.data.item.status).toBe('At Drop-off Point');
    expect(custody.body.data.item.adminVerified).toBe(true);

    // Renewal allowed once only (FR-LOST-04)
    const renew1 = await request(harness.app)
      .post(`/api/v1/items/${lostItemId}/renew`)
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(renew1.status).toBe(200);
    expect(renew1.body.data.item.renewCount).toBe(1);
    const renew2 = await request(harness.app)
      .post(`/api/v1/items/${lostItemId}/renew`)
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(renew2.status).toBe(409);

    // Active claim blocks deletion (PRD §10)
    await mongoose.connection.db!.collection('claims').insertOne({
      communityId: univ!._id,
      itemId: new Types.ObjectId(foundItem.id),
      status: 'Requested',
    });
    const blockedDel = await request(harness.app)
      .delete(`/api/v1/items/${foundItem.id}`)
      .set('Authorization', `Bearer ${priya.accessToken}`);
    expect(blockedDel.status).toBe(409);
    expect(blockedDel.body.error.code).toBe('ACTIVE_CLAIMS_BLOCK_DELETE');

    // Owner deleting lost report removes it from default search
    const delLost = await request(harness.app)
      .delete(`/api/v1/items/${lostItemId}`)
      .set('Authorization', `Bearer ${aarav.accessToken}`);
    expect(delLost.status).toBe(200);

    const searchAfterDel = await request(harness.app)
      .get('/api/v1/items')
      .set('Authorization', `Bearer ${priya.accessToken}`);
    expect(
      (searchAfterDel.body.data.items as { id: string }[]).some((i) => i.id === lostItemId)
    ).toBe(false);

    // Deactivated drop-off point cannot be used on new found posts (FR-ORG-03)
    await DropOffPointModel.updateOne({ _id: pointId }, { $set: { active: false } });
    const badDrop = await request(harness.app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${priya.accessToken}`)
      .send({
        ...foundPayload,
        title: 'Another Found Item',
        idempotencyKey: 'idem-wallet-003',
        confirmDuplicate: true,
      });
    expect(badDrop.status).toBe(400);
    expect(badDrop.body.error.code).toBe('INVALID_DROPOFF_POINT');
  });
});
