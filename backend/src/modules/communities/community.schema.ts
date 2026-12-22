import { z } from 'zod';

const domainRegex = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

export const domainListSchema = z
  .array(
    z
      .string()
      .trim()
      .toLowerCase()
      .transform((d) => d.replace(/^@+/, ''))
      .refine((d) => domainRegex.test(d), {
        message: 'Invalid domain format (expected e.g. university.edu)',
      })
  )
  .transform((domains) => Array.from(new Set(domains)));

export const communitySettingsSchema = z.object({
  expiryDays: z.number().int().min(1).max(365),
  maxPostsPerDay: z.number().int().min(1).max(100),
  maxOpenClaims: z.number().int().min(1).max(50),
  sensitiveCategories: z.array(z.string().trim().min(1)).min(1),
});

export const createCommunitySchema = z
  .object({
    name: z.string().trim().min(2, 'Community name must be at least 2 characters').max(120),
    shortName: z.string().trim().min(2, 'Short name must be at least 2 characters').max(60),
    type: z.enum(['college', 'company', 'public']),
    allowedDomains: domainListSchema.default([]),
    zones: z.array(z.string().trim().min(1).max(80)).min(1).default(['Main Campus']),
    initialAdminEmail: z.string().trim().email().toLowerCase().optional(),
    initialAdminName: z.string().trim().min(2).max(50).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type !== 'public' && data.allowedDomains.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['allowedDomains'],
        message: 'At least one allowed email domain is required for college/company communities',
      });
    }
  });

export const updateCommunitySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    shortName: z.string().trim().min(2).max(60).optional(),
    status: z.enum(['active', 'suspended', 'archived']).optional(),
    allowedDomains: domainListSchema.optional(),
    zones: z.array(z.string().trim().min(1).max(80)).min(1).optional(),
    reason: z.string().trim().min(2).max(300).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status && !data.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A reason is required when changing community status',
      });
    }
  });

export const updateCommunitySettingsSchema = z.object({
  settings: communitySettingsSchema,
  reason: z.string().trim().min(2, 'A reason is required for policy changes').max(300),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(['member', 'admin']),
  reason: z.string().trim().min(2, 'A reason is required when changing member role').max(300),
});

export const updateMemberStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
  reason: z.string().trim().min(2, 'A reason is required when changing user status').max(300),
});

export const warnMemberSchema = z.object({
  reason: z.string().trim().min(2, 'A reason is required when warning a member').max(300),
});

export const lockAccountSchema = z.object({
  reason: z.string().trim().min(2, 'A reason is required when locking an account').max(300),
});

export const resolveDomainSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});
