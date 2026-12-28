import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export interface DropOffPointAttrs {
  communityId: Types.ObjectId;
  name: string;
  location: string;
  hours: string;
  active: boolean;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type DropOffPointDocument = HydratedDocument<DropOffPointAttrs>;

const dropOffPointSchema = new Schema<DropOffPointAttrs>(
  {
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    location: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 160,
    },
    hours: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    active: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    collection: 'drop_off_points',
    timestamps: true,
    versionKey: false,
  }
);

dropOffPointSchema.index({ communityId: 1, active: 1, name: 1 });

export const DropOffPointModel: Model<DropOffPointAttrs> =
  (mongoose.models.DropOffPoint as Model<DropOffPointAttrs>) ||
  mongoose.model<DropOffPointAttrs>('DropOffPoint', dropOffPointSchema);
