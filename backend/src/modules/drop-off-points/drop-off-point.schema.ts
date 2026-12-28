import { z } from 'zod';

export const createDropOffPointSchema = z.object({
  name: z.string().trim().min(2, 'Drop-off desk name must be at least 2 characters').max(100),
  location: z.string().trim().min(2, 'Building/room location is required').max(160),
  hours: z.string().trim().min(2, 'Operating hours are required').max(120),
  active: z.boolean().optional().default(true),
});

export const updateDropOffPointSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    location: z.string().trim().min(2).max(160).optional(),
    hours: z.string().trim().min(2).max(120).optional(),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be updated',
  });
