import type { z } from 'zod';
import { ForbiddenError, NotFoundError } from '../../common/errors/app-error.js';
import type { RequestContext } from '../../common/types/api.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import {
  toDropOffPointDTO,
  type DropOffPointDTO,
  type DropOffPointRepository,
} from './drop-off-point.repository.js';
import type { createDropOffPointSchema, updateDropOffPointSchema } from './drop-off-point.schema.js';

export type CreateDropOffPointInput = z.infer<typeof createDropOffPointSchema>;
export type UpdateDropOffPointInput = z.infer<typeof updateDropOffPointSchema>;

export class DropOffPointService {
  constructor(
    private readonly dropOffRepo: DropOffPointRepository,
    private readonly auditRepo: AuditRepository
  ) {}

  public async list(actor: RequestContext, activeOnly = true): Promise<DropOffPointDTO[]> {
    const isAdmin = actor.role === 'admin' || actor.role === 'super_admin';
    return this.dropOffRepo.listByCommunity(actor.activeCommunityId, isAdmin ? activeOnly : true);
  }

  public async create(
    actor: RequestContext,
    input: CreateDropOffPointInput
  ): Promise<DropOffPointDTO> {
    if (actor.role !== 'admin' && actor.role !== 'super_admin') {
      throw new ForbiddenError('Administrator permissions required to manage drop-off points');
    }

    const doc = await this.dropOffRepo.create({
      communityId: actor.activeCommunityId,
      name: input.name,
      location: input.location,
      hours: input.hours,
      active: input.active,
      createdBy: actor.userId,
    });

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'DROPOFF_CREATED',
      targetEntity: 'DropOffPoint',
      targetId: doc._id.toString(),
      newValue: { name: doc.name, location: doc.location, hours: doc.hours, active: doc.active },
      details: `Created drop-off point "${doc.name}" at ${doc.location}`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return toDropOffPointDTO(doc);
  }

  public async update(
    actor: RequestContext,
    pointId: string,
    input: UpdateDropOffPointInput
  ): Promise<DropOffPointDTO> {
    if (actor.role !== 'admin' && actor.role !== 'super_admin') {
      throw new ForbiddenError('Administrator permissions required to manage drop-off points');
    }

    const doc = await this.dropOffRepo.findByIdInCommunity(actor.activeCommunityId, pointId);
    if (!doc) {
      throw new NotFoundError('Drop-off point not found in this community');
    }

    const previous = {
      name: doc.name,
      location: doc.location,
      hours: doc.hours,
      active: doc.active,
    };

    if (input.name !== undefined) doc.name = input.name;
    if (input.location !== undefined) doc.location = input.location;
    if (input.hours !== undefined) doc.hours = input.hours;
    if (input.active !== undefined) doc.active = input.active;
    await doc.save();

    const action =
      previous.active && !doc.active
        ? 'DROPOFF_DEACTIVATED'
        : !previous.active && doc.active
          ? 'DROPOFF_ACTIVATED'
          : 'DROPOFF_UPDATED';

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action,
      targetEntity: 'DropOffPoint',
      targetId: doc._id.toString(),
      previousValue: previous,
      newValue: { name: doc.name, location: doc.location, hours: doc.hours, active: doc.active },
      details: `Updated drop-off point "${doc.name}"`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return toDropOffPointDTO(doc);
  }
}
