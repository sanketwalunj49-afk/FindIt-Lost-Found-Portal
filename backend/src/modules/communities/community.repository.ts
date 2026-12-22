import { Types } from 'mongoose';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import { ConflictError } from '../../common/errors/app-error.js';
import {
  AllowedDomainModel,
  CommunityModel,
  type CommunityDocument,
  type CommunitySettings,
  type CommunityStatus,
  type CommunityType,
} from './community.model.js';

export interface CommunityDTO {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  type: CommunityType;
  allowedDomains: string[];
  zones: string[];
  status: CommunityStatus;
  memberCount: number;
  settings: CommunitySettings;
}

export function toCommunityDTO(doc: CommunityDocument): CommunityDTO {
  return {
    id: doc._id.toString(),
    slug: doc.slug,
    name: doc.name,
    shortName: doc.shortName,
    type: doc.type,
    allowedDomains: [...doc.allowedDomains],
    zones: [...doc.zones],
    status: doc.status,
    memberCount: doc.memberCount,
    settings: {
      expiryDays: doc.settings.expiryDays,
      maxPostsPerDay: doc.settings.maxPostsPerDay,
      maxOpenClaims: doc.settings.maxOpenClaims,
      sensitiveCategories: [...doc.settings.sensitiveCategories],
    },
  };
}

export class CommunityRepository {
  public async listActive(): Promise<CommunityDTO[]> {
    const docs = await CommunityModel.find({ status: 'active' }).sort({ createdAt: 1 });
    return docs.map(toCommunityDTO);
  }

  public async listAll(includeArchived = true): Promise<CommunityDTO[]> {
    const filter = includeArchived ? {} : { status: { $ne: 'archived' } };
    const docs = await CommunityModel.find(filter).sort({ createdAt: 1 });
    return docs.map(toCommunityDTO);
  }

  public async findById(communityId: string): Promise<CommunityDocument | null> {
    const objectId = assertCommunityId(communityId);
    return CommunityModel.findById(objectId);
  }

  public async findBySlug(slug: string): Promise<CommunityDocument | null> {
    return CommunityModel.findOne({ slug: slug.trim().toLowerCase() });
  }

  public async findByIds(communityIds: Types.ObjectId[]): Promise<CommunityDTO[]> {
    if (communityIds.length === 0) return [];
    const docs = await CommunityModel.find({ _id: { $in: communityIds } }).sort({ createdAt: 1 });
    return docs.map(toCommunityDTO);
  }

  public async findCommunityByDomain(domain: string): Promise<CommunityDocument | null> {
    const normalized = domain.trim().toLowerCase();
    const mapping = await AllowedDomainModel.findOne({ domain: normalized });
    if (!mapping) return null;
    return CommunityModel.findById(mapping.communityId);
  }

  public async findConflictingDomains(
    domains: string[],
    excludeCommunityId?: string
  ): Promise<string[]> {
    if (domains.length === 0) return [];
    const filter: Record<string, unknown> = {
      domain: { $in: domains.map((d) => d.toLowerCase()) },
    };
    if (excludeCommunityId) {
      filter.communityId = { $ne: assertCommunityId(excludeCommunityId) };
    }
    const conflicts = await AllowedDomainModel.find(filter).lean();
    return conflicts.map((c) => c.domain);
  }

  public async createWithDomains(input: {
    slug: string;
    name: string;
    shortName: string;
    type: CommunityType;
    allowedDomains: string[];
    zones: string[];
    settings?: Partial<CommunitySettings>;
  }): Promise<CommunityDocument> {
    const conflicts = await this.findConflictingDomains(input.allowedDomains);
    if (conflicts.length > 0) {
      throw new ConflictError(
        `Domain(s) already assigned to another community: ${conflicts.join(', ')}`,
        { conflictingDomains: conflicts },
        'DOMAIN_ALREADY_IN_USE'
      );
    }

    const community = await CommunityModel.create({
      slug: input.slug,
      name: input.name,
      shortName: input.shortName,
      type: input.type,
      allowedDomains: input.allowedDomains,
      zones: input.zones,
      status: 'active',
      memberCount: 0,
      settings: input.settings ?? {},
    });

    if (input.allowedDomains.length > 0) {
      try {
        await AllowedDomainModel.insertMany(
          input.allowedDomains.map((domain) => ({
            domain: domain.toLowerCase(),
            communityId: community._id,
          }))
        );
      } catch (err) {
        // Roll back community if concurrent request claimed a domain first
        await CommunityModel.deleteOne({ _id: community._id });
        if (err instanceof Error && 'code' in err && (err as { code?: number }).code === 11000) {
          throw new ConflictError(
            'One or more allowed domains are already registered to another community',
            undefined,
            'DOMAIN_ALREADY_IN_USE'
          );
        }
        throw err;
      }
    }

    return community;
  }

  public async replaceAllowedDomains(communityId: string, newDomains: string[]): Promise<void> {
    const objectId = assertCommunityId(communityId);
    const conflicts = await this.findConflictingDomains(newDomains, communityId);
    if (conflicts.length > 0) {
      throw new ConflictError(
        `Domain(s) already assigned to another community: ${conflicts.join(', ')}`,
        { conflictingDomains: conflicts },
        'DOMAIN_ALREADY_IN_USE'
      );
    }

    await AllowedDomainModel.deleteMany({
      communityId: objectId,
      domain: { $nin: newDomains },
    });

    const existing = await AllowedDomainModel.find({ communityId: objectId }).lean();
    const existingSet = new Set(existing.map((d) => d.domain));
    const toInsert = newDomains.filter((d) => !existingSet.has(d));

    if (toInsert.length > 0) {
      try {
        await AllowedDomainModel.insertMany(
          toInsert.map((domain) => ({
            domain: domain.toLowerCase(),
            communityId: objectId,
          }))
        );
      } catch (err) {
        if (err instanceof Error && 'code' in err && (err as { code?: number }).code === 11000) {
          throw new ConflictError(
            'One or more allowed domains are already registered to another community',
            undefined,
            'DOMAIN_ALREADY_IN_USE'
          );
        }
        throw err;
      }
    }
  }

  public async incrementMemberCount(
    communityId: string | Types.ObjectId,
    delta: number
  ): Promise<void> {
    const objectId =
      communityId instanceof Types.ObjectId ? communityId : assertCommunityId(communityId);
    await CommunityModel.updateOne({ _id: objectId }, { $inc: { memberCount: delta } });
  }
}
