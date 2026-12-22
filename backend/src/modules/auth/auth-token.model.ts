import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export type AuthTokenPurpose = 'verify_email' | 'join_community' | 'reset_password';

export interface AuthTokenAttrs {
  userId: Types.ObjectId;
  communityId: Types.ObjectId;
  email: string;
  purpose: AuthTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export type AuthTokenDocument = HydratedDocument<AuthTokenAttrs>;

const authTokenSchema = new Schema<AuthTokenAttrs>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    purpose: {
      type: String,
      enum: ['verify_email', 'join_community', 'reset_password'],
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    collection: 'auth_tokens',
    timestamps: false,
    versionKey: false,
  }
);

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
authTokenSchema.index({ email: 1, purpose: 1, createdAt: -1 });

export const AuthTokenModel: Model<AuthTokenAttrs> =
  (mongoose.models.AuthToken as Model<AuthTokenAttrs>) ||
  mongoose.model<AuthTokenAttrs>('AuthToken', authTokenSchema);
