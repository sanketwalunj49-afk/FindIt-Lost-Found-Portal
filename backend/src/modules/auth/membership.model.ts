import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import type { UserRole } from '../../common/types/api.js';

export type MembershipStatus = 'pending' | 'active' | 'suspended';

export interface MembershipAttrs {
  userId: Types.ObjectId;
  communityId: Types.ObjectId;
  role: UserRole;
  status: MembershipStatus;
  verifiedEmail: string;
  joinedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type MembershipDocument = HydratedDocument<MembershipAttrs>;

const membershipSchema = new Schema<MembershipAttrs>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
    },
    role: {
      type: String,
      enum: ['member', 'admin', 'super_admin'],
      default: 'member',
    },
    status: {
      type: String,
      enum: ['pending', 'active', 'suspended'],
      default: 'pending',
    },
    verifiedEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    joinedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'memberships',
    timestamps: true,
    versionKey: false,
  }
);

membershipSchema.index({ userId: 1, communityId: 1 }, { unique: true });
membershipSchema.index({ communityId: 1, status: 1 });

export const MembershipModel: Model<MembershipAttrs> =
  (mongoose.models.Membership as Model<MembershipAttrs>) ||
  mongoose.model<MembershipAttrs>('Membership', membershipSchema);
