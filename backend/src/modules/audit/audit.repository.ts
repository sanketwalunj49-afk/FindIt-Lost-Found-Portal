import { Types } from 'mongoose';
import type { UserRole } from '../../common/types/api.js';
import { AuditEventModel } from './audit-event.model.js';

export interface RecordAuditEventInput {
  communityId?: string | Types.ObjectId | null;
  actorId?: string | Types.ObjectId | null;
  actorName: string;
  actorRole: UserRole | 'system';
  action: string;
  targetEntity: string;
  targetId: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string;
  details: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface AuditLogDTO {
  id: string;
  communityId: string | null;
  actorName: string;
  actorRole: UserRole | 'system';
  action: string;
  targetEntity: string;
  targetId: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string;
  details: string;
  deviceClass?: 'mobile' | 'tablet' | 'desktop' | 'api' | 'unknown';
  timestamp: string;
}

function deriveDeviceClass(userAgent?: string): 'mobile' | 'tablet' | 'desktop' | 'api' | 'unknown' {
  if (!userAgent || userAgent === 'unknown') return 'unknown';
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet|playbook|silk/.test(ua)) return 'tablet';
  if (/mobi|android|iphone|ipod/.test(ua)) return 'mobile';
  if (/mozilla|chrome|safari|firefox|edge|opr\//.test(ua)) return 'desktop';
  return 'api';
}

export class AuditRepository {
  public async record(input: RecordAuditEventInput): Promise<AuditLogDTO> {
    const deviceClass = deriveDeviceClass(input.userAgent);
    const doc = await AuditEventModel.create({
      communityId: input.communityId ? new Types.ObjectId(input.communityId) : null,
      actorId: input.actorId ? new Types.ObjectId(input.actorId) : null,
      actorName: input.actorName,
      actorRole: input.actorRole,
      action: input.action,
      targetEntity: input.targetEntity,
      targetId: input.targetId,
      previousValue: input.previousValue,
      newValue: input.newValue,
      reason: input.reason,
      details: input.details,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      deviceClass,
      timestamp: new Date(),
    });

    return {
      id: doc._id.toString(),
      communityId: doc.communityId ? doc.communityId.toString() : null,
      actorName: doc.actorName,
      actorRole: doc.actorRole as UserRole | 'system',
      action: doc.action,
      targetEntity: doc.targetEntity,
      targetId: doc.targetId,
      previousValue: doc.previousValue,
      newValue: doc.newValue,
      reason: doc.reason ?? undefined,
      details: doc.details,
      deviceClass: doc.deviceClass ?? 'unknown',
      timestamp: doc.timestamp.toISOString(),
    };
  }

  public async listByCommunity(communityId: string, limit = 50): Promise<AuditLogDTO[]> {
    const docs = await AuditEventModel.find({
      communityId: new Types.ObjectId(communityId),
    })
      .sort({ timestamp: -1 })
      .limit(Math.min(limit, 200))
      .lean();

    return docs.map((doc) => ({
      id: doc._id.toString(),
      communityId: doc.communityId ? doc.communityId.toString() : null,
      actorName: doc.actorName,
      actorRole: doc.actorRole as UserRole | 'system',
      action: doc.action,
      targetEntity: doc.targetEntity,
      targetId: doc.targetId,
      previousValue: doc.previousValue,
      newValue: doc.newValue,
      reason: doc.reason ?? undefined,
      details: doc.details,
      deviceClass: doc.deviceClass ?? 'unknown',
      timestamp: new Date(doc.timestamp).toISOString(),
    }));
  }
}
