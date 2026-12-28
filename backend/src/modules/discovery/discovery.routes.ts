import { Router, type NextFunction, type Request, type Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import { BadRequestError, NotFoundError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/response.js';
import type { AuthMiddleware } from '../../middleware/auth.js';
import { ITEM_CATEGORIES, ItemModel, type ItemDocument } from '../items/item.model.js';
import { toItemDTO, type ItemRepository } from '../items/item.repository.js';
import { DismissedMatchModel, SavedSearchModel } from './discovery.model.js';

const searchQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(['lost', 'found']).optional(),
  category: z.enum(ITEM_CATEGORIES).optional(),
  zone: z.string().trim().max(120).optional(),
  dropOffPointId: z.string().trim().optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce
    .number()
    .refine((v) => [1, 5, 10, 25].includes(v), {
      message: 'radiusKm must be one of 1, 5, 10, or 25',
    })
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const savedSearchSchema = z.object({
  query: z.string().trim().max(100).default(''),
  typeFilter: z.enum(['all', 'lost', 'found']).default('all'),
  categoryFilter: z.enum(['all', ...ITEM_CATEGORIES]).default('all'),
});

const dismissMatchSchema = z.object({
  lostItemId: z.string().trim().min(1),
  foundItemId: z.string().trim().min(1),
});

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function scorePair(lost: ItemDocument, found: ItemDocument): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];
  if (lost.category === found.category) {
    score += 35;
    reasons.push(`Same category (${lost.category})`);
  }
  const lt = tokenize(`${lost.title} ${lost.publicDescription}`);
  const ft = tokenize(`${found.title} ${found.publicDescription}`);
  const shared: string[] = [];
  for (const w of lt) {
    if (ft.has(w)) shared.push(w);
  }
  if (shared.length > 0) {
    score += Math.min(40, Math.round((shared.length / Math.max(1, Math.min(lt.size, ft.size))) * 45));
    reasons.push(`Keyword overlap: ${shared.slice(0, 3).join(', ')}`);
  }
  if (lost.locationZone.toLowerCase() === found.locationZone.toLowerCase()) {
    score += 15;
    reasons.push(`Same zone (${lost.locationZone})`);
  }
  const diffDays =
    Math.abs(lost.dateOccurred.getTime() - found.dateOccurred.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays <= 2) {
    score += 10;
    reasons.push('Within 48h window');
  } else if (diffDays <= 7) {
    score += 5;
    reasons.push('Within 7 days');
  }
  return { score: Math.min(100, score), reasons };
}

export function createDiscoveryRouter(
  itemRepo: ItemRepository,
  authMiddleware: AuthMiddleware,
  apiPrefix = '/api/v1'
): Router {
  const router = Router();
  router.use(authMiddleware.authenticate);

  // FR-SRCH-01..05, 07: Combined search, filters, geo-radius distance sort, pagination (20/page)
  router.get('/search', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = searchQuerySchema.parse(req.query);
      const scoped = assertCommunityId(req.auth!.activeCommunityId);
      const filter: Record<string, unknown> = {
        communityId: scoped,
        status: { $nin: ['Resolved', 'Expired', 'Removed', 'Closed', 'Under Review'] },
      };

      if (q.type) filter.type = q.type;
      if (q.category) filter.category = q.category;
      if (q.zone) {
        const escaped = q.zone.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.locationZone = { $regex: escaped, $options: 'i' };
      }
      if (q.dropOffPointId && Types.ObjectId.isValid(q.dropOffPointId)) {
        filter.dropOffPointId = new Types.ObjectId(q.dropOffPointId);
      }
      if (q.dateFrom || q.dateTo) {
        const range: Record<string, Date> = {};
        if (q.dateFrom && !Number.isNaN(new Date(q.dateFrom).getTime())) {
          range.$gte = new Date(q.dateFrom);
        }
        if (q.dateTo && !Number.isNaN(new Date(q.dateTo).getTime())) {
          range.$lte = new Date(q.dateTo);
        }
        if (Object.keys(range).length > 0) filter.dateOccurred = range;
      }
      if (q.q) {
        const escaped = q.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { title: { $regex: escaped, $options: 'i' } },
          { category: { $regex: escaped, $options: 'i' } },
          { publicDescription: { $regex: escaped, $options: 'i' } },
          { locationZone: { $regex: escaped, $options: 'i' } },
        ];
      }

      const docs = await ItemModel.find(filter).sort({ updatedAt: -1 }).limit(500);
      const hasGeoFilter = q.lat !== undefined && q.lng !== undefined && q.radiusKm !== undefined;

      let ranked = docs.map((doc) => {
        let distanceKm: number | null = null;
        if (hasGeoFilter && doc.approxCoords) {
          distanceKm = Number(
            haversineKm(q.lat!, q.lng!, doc.approxCoords.lat, doc.approxCoords.lng).toFixed(2)
          );
        }
        return { doc, distanceKm };
      });

      if (hasGeoFilter) {
        ranked = ranked
          .filter((r) => r.distanceKm !== null && r.distanceKm <= q.radiusKm!)
          .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
      }

      const total = ranked.length;
      const start = (q.page - 1) * q.limit;
      const slice = ranked.slice(start, start + q.limit);

      const allMediaIds = slice.flatMap((s) => s.doc.mediaIds);
      const mediaMap = await itemRepo.loadMediaMap(req.auth!.activeCommunityId, allMediaIds, apiPrefix);

      sendSuccess(res, {
        items: slice.map((s) => ({
          ...toItemDTO(s.doc, mediaMap, false),
          distanceKm: s.distanceKm,
        })),
        pagination: {
          page: q.page,
          limit: q.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / q.limit)),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // FR-SRCH-06: Saved searches
  router.get('/saved-searches', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const scoped = assertCommunityId(req.auth!.activeCommunityId);
      const docs = await SavedSearchModel.find({
        communityId: scoped,
        userId: new Types.ObjectId(req.auth!.userId),
      }).sort({ createdAt: -1 });
      sendSuccess(res, {
        savedSearches: docs.map((d) => ({
          id: d._id.toString(),
          communityId: d.communityId.toString(),
          query: d.query,
          typeFilter: d.typeFilter,
          categoryFilter: d.categoryFilter,
          createdAt: d.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/saved-searches', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = savedSearchSchema.parse(req.body);
      const doc = await SavedSearchModel.create({
        communityId: assertCommunityId(req.auth!.activeCommunityId),
        userId: new Types.ObjectId(req.auth!.userId),
        query: input.query,
        typeFilter: input.typeFilter,
        categoryFilter: input.categoryFilter,
      });
      sendSuccess(
        res,
        {
          savedSearch: {
            id: doc._id.toString(),
            communityId: doc.communityId.toString(),
            query: doc.query,
            typeFilter: doc.typeFilter,
            categoryFilter: doc.categoryFilter,
            createdAt: doc.createdAt.toISOString(),
          },
        },
        201
      );
    } catch (err) {
      next(err);
    }
  });

  router.delete(
    '/saved-searches/:id',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const id = String(req.params.id);
        if (!Types.ObjectId.isValid(id)) {
          throw new NotFoundError('Saved search not found');
        }
        const deleted = await SavedSearchModel.findOneAndDelete({
          _id: new Types.ObjectId(id),
          communityId: assertCommunityId(req.auth!.activeCommunityId),
          userId: new Types.ObjectId(req.auth!.userId),
        });
        if (!deleted) {
          throw new NotFoundError('Saved search not found');
        }
        sendSuccess(res, { deleted: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // FR-MATCH-01..03: Rule-based matches excluding dismissed pairs
  router.get('/matches', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const scoped = assertCommunityId(req.auth!.activeCommunityId);
      const userObjId = new Types.ObjectId(req.auth!.userId);

      const [myLost, activeFound, dismissed] = await Promise.all([
        ItemModel.find({
          communityId: scoped,
          reporterId: userObjId,
          type: 'lost',
          status: { $nin: ['Returned', 'Resolved', 'Closed', 'Expired', 'Removed'] },
        }),
        ItemModel.find({
          communityId: scoped,
          type: 'found',
          status: { $nin: ['Returned', 'Resolved', 'Closed', 'Expired', 'Removed', 'Under Review'] },
        }),
        DismissedMatchModel.find({ userId: userObjId, communityId: scoped }).lean(),
      ]);

      const dismissedKeys = new Set(
        dismissed.map((d) => `${d.lostItemId.toString()}::${d.foundItemId.toString()}`)
      );

      const pairs: { lost: ItemDocument; found: ItemDocument; score: number; reasons: string[] }[] =
        [];
      for (const lost of myLost) {
        for (const found of activeFound) {
          const key = `${lost._id.toString()}::${found._id.toString()}`;
          if (dismissedKeys.has(key)) continue;
          const { score, reasons } = scorePair(lost, found);
          if (score >= 30) {
            pairs.push({ lost, found, score, reasons });
          }
        }
      }

      pairs.sort((a, b) => b.score - a.score);
      const allMediaIds = pairs.flatMap((p) => [...p.lost.mediaIds, ...p.found.mediaIds]);
      const mediaMap = await itemRepo.loadMediaMap(req.auth!.activeCommunityId, allMediaIds, apiPrefix);

      sendSuccess(res, {
        matches: pairs.slice(0, 25).map((p) => ({
          lostItem: toItemDTO(p.lost, mediaMap, false),
          foundItem: toItemDTO(p.found, mediaMap, false),
          score: p.score,
          reasons: p.reasons,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/matches/dismiss', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = dismissMatchSchema.parse(req.body);
      if (!Types.ObjectId.isValid(input.lostItemId) || !Types.ObjectId.isValid(input.foundItemId)) {
        throw new BadRequestError('Valid lostItemId and foundItemId are required');
      }
      await DismissedMatchModel.updateOne(
        {
          userId: new Types.ObjectId(req.auth!.userId),
          lostItemId: new Types.ObjectId(input.lostItemId),
          foundItemId: new Types.ObjectId(input.foundItemId),
        },
        {
          $setOnInsert: {
            communityId: assertCommunityId(req.auth!.activeCommunityId),
            userId: new Types.ObjectId(req.auth!.userId),
            lostItemId: new Types.ObjectId(input.lostItemId),
            foundItemId: new Types.ObjectId(input.foundItemId),
          },
        },
        { upsert: true }
      );
      sendSuccess(res, { dismissed: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
