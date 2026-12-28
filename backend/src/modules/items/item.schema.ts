import { z } from 'zod';
import { ITEM_CATEGORIES, ITEM_STATUSES } from './item.model.js';

const coordsSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const uploadMediaSchema = z.object({
  dataUrl: z.string().min(20, 'Image data URL is required'),
});

export const flagMediaSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a reason for flagging this image').max(300),
});

export const removeMediaSchema = z.object({
  reason: z.string().trim().min(2, 'A reason is required when removing an image').max(300),
});

export const createItemSchema = z
  .object({
    type: z.enum(['lost', 'found']),
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120),
    category: z.enum(ITEM_CATEGORIES),
    publicDescription: z
      .string()
      .trim()
      .min(5, 'Public description must be at least 5 characters')
      .max(2000),
    privateIdentifyingDetail: z.string().trim().max(1000).optional(),
    verificationQuestion: z.string().trim().max(300).optional(),
    dateOccurred: z
      .string()
      .trim()
      .refine((v) => !Number.isNaN(new Date(v).getTime()), {
        message: 'Please provide a valid date/time',
      })
      .refine((v) => new Date(v).getTime() <= Date.now() + 5 * 60_000, {
        message: 'Date lost or found cannot be in the future',
      }),
    locationZone: z.string().trim().min(2, 'Location zone is required').max(120),
    approxCoords: coordsSchema.optional(),
    storageMethod: z.enum(['with_finder', 'drop_off']).optional(),
    dropOffPointId: z.string().trim().min(1).optional(),
    mediaIds: z
      .array(z.string().trim().min(1))
      .max(5, 'Maximum 5 photos are allowed per post')
      .default([]),
    estimatedValue: z.string().trim().max(60).optional(),
    sensitiveAcknowledged: z.boolean().optional().default(false),
    confirmDuplicate: z.boolean().optional().default(false),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
    honeypot: z.string().optional().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'found') {
      if (data.mediaIds.length < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['mediaIds'],
          message: 'At least 1 photo is required for a found item report',
        });
      }
      if (!data.storageMethod) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['storageMethod'],
          message: 'Storage method (with finder or drop-off point) is required for found items',
        });
      }
      if (data.storageMethod === 'drop_off' && !data.dropOffPointId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dropOffPointId'],
          message: 'Please select an active drop-off point',
        });
      }
      if (!data.privateIdentifyingDetail || data.privateIdentifyingDetail.trim().length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['privateIdentifyingDetail'],
          message:
            'A private identifying detail (min 3 characters) is required for claim verification',
        });
      }
    }
  });

export const updateItemSchema = z.object({
  version: z.number().int().min(1, 'Current item version is required for safe editing'),
  title: z.string().trim().min(3).max(120).optional(),
  category: z.enum(ITEM_CATEGORIES).optional(),
  publicDescription: z.string().trim().min(5).max(2000).optional(),
  privateIdentifyingDetail: z.string().trim().min(3).max(1000).optional(),
  verificationQuestion: z.string().trim().max(300).optional(),
  dateOccurred: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: 'Please provide a valid date/time',
    })
    .refine((v) => new Date(v).getTime() <= Date.now() + 5 * 60_000, {
      message: 'Date lost or found cannot be in the future',
    })
    .optional(),
  locationZone: z.string().trim().min(2).max(120).optional(),
  approxCoords: coordsSchema.nullable().optional(),
  estimatedValue: z.string().trim().max(60).nullable().optional(),
  mediaIds: z.array(z.string().trim().min(1)).max(5).optional(),
});

export const updateItemStatusSchema = z.object({
  status: z.enum(ITEM_STATUSES),
  note: z.string().trim().max(300).optional(),
  reason: z.string().trim().max(300).optional(),
});

export const listItemsQuerySchema = z.object({
  type: z.enum(['lost', 'found']).optional(),
  category: z.enum(ITEM_CATEGORIES).optional(),
  status: z.enum(ITEM_STATUSES).optional(),
  mine: z.enum(['true', 'false']).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
