import { Types } from 'mongoose';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import { DropOffPointModel, type DropOffPointDocument } from './drop-off-point.model.js';

export interface DropOffPointDTO {
  id: string;
  communityId: string;
  name: string;
  location: string;
  hours: string;
  active: boolean;
}

export function toDropOffPointDTO(doc: DropOffPointDocument): DropOffPointDTO {
  return {
    id: doc._id.toString(),
    communityId: doc.communityId.toString(),
    name: doc.name,
    location: doc.location,
    hours: doc.hours,
    active: doc.active,
  };
}

export class DropOffPointRepository {
  public async listByCommunity(communityId: string, activeOnly = true): Promise<DropOffPointDTO[]> {
    const scoped = assertCommunityId(communityId);
    const filter: Record<string, unknown> = { communityId: scoped };
    if (activeOnly) {
      filter.active = true;
    }
    const docs = await DropOffPointModel.find(filter).sort({ name: 1 });
    return docs.map(toDropOffPointDTO);
  }

  public async findByIdInCommunity(
    communityId: string,
    pointId: string
  ): Promise<DropOffPointDocument | null> {
    const scoped = assertCommunityId(communityId);
    if (!Types.ObjectId.isValid(pointId)) return null;
    return DropOffPointModel.findOne({ _id: new Types.ObjectId(pointId), communityId: scoped });
  }

  public async create(input: {
    communityId: string;
    name: string;
    location: string;
    hours: string;
    active: boolean;
    createdBy: string;
  }): Promise<DropOffPointDocument> {
    const scoped = assertCommunityId(input.communityId);
    return DropOffPointModel.create({
      communityId: scoped,
      name: input.name,
      location: input.location,
      hours: input.hours,
      active: input.active,
      createdBy: new Types.ObjectId(input.createdBy),
    });
  }
}
