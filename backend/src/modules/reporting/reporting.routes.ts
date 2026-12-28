import { Router, type NextFunction, type Request, type Response } from 'express';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import { sendSuccess } from '../../common/http/response.js';
import type { AuthMiddleware } from '../../middleware/auth.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import { ClaimModel } from '../claims/claim.model.js';
import { CommunityModel } from '../communities/community.model.js';
import { ItemModel } from '../items/item.model.js';
import { ModerationCaseModel } from '../moderation/moderation.model.js';

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function createReportingRouter(
  auditRepo: AuditRepository,
  authMiddleware: AuthMiddleware
): Router {
  const router = Router();
  router.use(authMiddleware.authenticate);

  // FR-RPT-01 & FR-ADM-01: Tenant-scoped community KPIs & reconciled report summary
  router.get(
    '/summary',
    authMiddleware.requireRole('admin', 'super_admin'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const scoped = assertCommunityId(req.auth!.activeCommunityId);
        const itemFilter: Record<string, unknown> = { communityId: scoped };

        if (typeof req.query.from === 'string' && !Number.isNaN(new Date(req.query.from).getTime())) {
          itemFilter.createdAt = {
            ...((itemFilter.createdAt as Record<string, Date>) ?? {}),
            $gte: new Date(req.query.from),
          };
        }
        if (typeof req.query.to === 'string' && !Number.isNaN(new Date(req.query.to).getTime())) {
          itemFilter.createdAt = {
            ...((itemFilter.createdAt as Record<string, Date>) ?? {}),
            $lte: new Date(req.query.to),
          };
        }

        const [items, openModerationCases, pendingClaims, escalatedClaims] = await Promise.all([
          ItemModel.find(itemFilter).lean(),
          ModerationCaseModel.countDocuments({
            communityId: scoped,
            status: { $in: ['Open', 'In Review'] },
          }),
          ClaimModel.countDocuments({
            communityId: scoped,
            status: { $in: ['Requested', 'Needs More Proof'] },
          }),
          ClaimModel.countDocuments({ communityId: scoped, status: 'Escalated' }),
        ]);

        const totalReported = items.length;
        const returnedItems = items.filter((i) => i.status === 'Returned' || i.status === 'Closed');
        const unclaimedItems = items.filter((i) => i.status === 'Expired');
        const openItems = items.filter(
          (i) => !['Returned', 'Closed', 'Expired', 'Removed', 'Resolved'].includes(i.status)
        );
        const flaggedItems = items.filter((i) => i.flagCount > 0 || i.status === 'Under Review');

        const returnHours: number[] = [];
        for (const item of returnedItems) {
          const hrs =
            (new Date(item.updatedAt).getTime() - new Date(item.createdAt).getTime()) /
            (1000 * 60 * 60);
          if (hrs >= 0) returnHours.push(hrs);
        }
        const avgTimeToReturnHours =
          returnHours.length > 0
            ? Number((returnHours.reduce((a, b) => a + b, 0) / returnHours.length).toFixed(1))
            : null;

        const categoryCounts: Record<string, number> = {};
        const zoneCounts: Record<string, number> = {};
        for (const item of items) {
          categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;
          zoneCounts[item.locationZone] = (zoneCounts[item.locationZone] ?? 0) + 1;
        }

        const topCategories = Object.entries(categoryCounts)
          .map(([category, count]) => ({ category, count }))
          .sort((a, b) => b.count - a.count);
        const hotspotZones = Object.entries(zoneCounts)
          .map(([zone, count]) => ({ zone, count }))
          .sort((a, b) => b.count - a.count);

        sendSuccess(res, {
          summary: {
            totalReported,
            openItems: openItems.length,
            flaggedItems: flaggedItems.length,
            returned: returnedItems.length,
            unclaimed: unclaimedItems.length,
            returnRatePct:
              totalReported > 0 ? Number(((returnedItems.length / totalReported) * 100).toFixed(1)) : 0,
            avgTimeToReturnHours,
            openModerationCases,
            pendingClaims,
            escalatedClaims,
            topCategories,
            hotspotZones,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // FR-ADM-09: Community CSV export (excludes private identifying details & PII, formula-injection safe)
  router.get(
    '/export-csv',
    authMiddleware.requireRole('admin', 'super_admin'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = req.auth!;
        const scoped = assertCommunityId(actor.activeCommunityId);
        const items = await ItemModel.find({ communityId: scoped }).sort({ createdAt: -1 }).lean();

        const header = ['Code', 'Type', 'Title', 'Category', 'Zone', 'Status', 'DateOccurred'].join(
          ','
        );
        const rows = items.map((i) =>
          [
            escapeCsvCell(i.code),
            escapeCsvCell(i.type),
            escapeCsvCell(i.title),
            escapeCsvCell(i.category),
            escapeCsvCell(i.locationZone),
            escapeCsvCell(i.status),
            escapeCsvCell(new Date(i.dateOccurred).toISOString()),
          ].join(',')
        );
        const csv = [header, ...rows].join('\n');

        await auditRepo.record({
          communityId: actor.activeCommunityId,
          actorId: actor.userId,
          actorName: actor.displayName,
          actorRole: actor.role,
          action: 'DATA_EXPORTED',
          targetEntity: 'CommunityReport',
          targetId: actor.activeCommunityId,
          details: `Exported community CSV report (${items.length} rows; private details excluded).`,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        });

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="findit-${actor.activeCommunityId}-report.csv"`
        );
        res.status(200).send(csv);
      } catch (err) {
        next(err);
      }
    }
  );

  // FR-RPT-02 & FR-ADM-07: Super Admin cross-community platform metrics
  router.get(
    '/platform',
    authMiddleware.requireRole('super_admin'),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const communities = await CommunityModel.find().sort({ createdAt: 1 }).lean();
        const metrics = await Promise.all(
          communities.map(async (c) => {
            const [totalItems, returnedItems] = await Promise.all([
              ItemModel.countDocuments({ communityId: c._id }),
              ItemModel.countDocuments({
                communityId: c._id,
                status: { $in: ['Returned', 'Closed'] },
              }),
            ]);
            return {
              communityId: c._id.toString(),
              name: c.name,
              type: c.type,
              status: c.status,
              memberCount: c.memberCount,
              totalItems,
              returnedItems,
              returnRatePct:
                totalItems > 0 ? Number(((returnedItems / totalItems) * 100).toFixed(1)) : 0,
            };
          })
        );

        sendSuccess(res, {
          communities: metrics,
          totals: {
            communities: communities.length,
            members: metrics.reduce((acc, m) => acc + m.memberCount, 0),
            items: metrics.reduce((acc, m) => acc + m.totalItems, 0),
            returned: metrics.reduce((acc, m) => acc + m.returnedItems, 0),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
