import { Types, type FilterQuery } from 'mongoose';
import { BadRequestError } from '../errors/app-error.js';

/**
 * Enforces mandatory communityId scoping for all tenant-owned repository operations.
 */
export function assertCommunityId(communityId: string): Types.ObjectId {
  if (!communityId || !Types.ObjectId.isValid(communityId)) {
    throw new BadRequestError('Invalid community identifier', undefined, 'INVALID_COMMUNITY_ID');
  }
  return new Types.ObjectId(communityId);
}

/**
 * Combines a mandatory `communityId` predicate with an additional MongoDB filter.
 */
export function withCommunityScope<T extends { communityId: Types.ObjectId }>(
  communityId: string | Types.ObjectId,
  filter: FilterQuery<T> = {}
): FilterQuery<T> {
  const scopedId =
    communityId instanceof Types.ObjectId ? communityId : assertCommunityId(communityId);

  return {
    ...filter,
    communityId: scopedId,
  };
}
