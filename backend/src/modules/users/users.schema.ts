import { z } from 'zod';

const MAX_AVATAR_BYTES = 512 * 1024; // 512 KB binary ceiling after client resize/EXIF strip
const DATA_URL_IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/;

/**
 * Validates that an uploaded avatar is a safe PNG, JPEG, or WebP data URL whose
 * decoded magic bytes actually match the declared MIME type (NFR-SEC-07).
 */
export function validateAvatarDataUrl(value: string): { valid: boolean; reason?: string } {
  const match = DATA_URL_IMAGE_RE.exec(value);
  if (!match) {
    return {
      valid: false,
      reason: 'Avatar must be a base64-encoded PNG, JPEG, or WebP image',
    };
  }

  const mimeSubtype = match[1];
  const base64Payload = match[2];
  if (!mimeSubtype || !base64Payload) {
    return { valid: false, reason: 'Invalid image payload' };
  }

  const buffer = Buffer.from(base64Payload, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_AVATAR_BYTES) {
    return {
      valid: false,
      reason: `Avatar image must be smaller than ${Math.round(MAX_AVATAR_BYTES / 1024)} KB`,
    };
  }

  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpeg =
    buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  const matchesMime =
    (mimeSubtype === 'png' && isPng) ||
    (mimeSubtype === 'jpeg' && isJpeg) ||
    (mimeSubtype === 'webp' && isWebp);

  if (!matchesMime) {
    return {
      valid: false,
      reason: 'Image file content does not match its declared format',
    };
  }

  return { valid: true };
}

export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be between 2 and 50 characters')
    .max(50, 'Display name must be between 2 and 50 characters')
    .optional(),
  titleOrUnit: z
    .string()
    .trim()
    .max(100, 'Department or unit cannot exceed 100 characters')
    .optional(),
  avatarUrl: z
    .string()
    .nullable()
    .optional()
    .superRefine((val, ctx) => {
      if (val === undefined || val === null) return;
      const check = validateAvatarDataUrl(val);
      if (!check.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: check.reason ?? 'Invalid avatar image',
        });
      }
    }),
});

export const updatePreferencesSchema = z
  .object({
    inAppMatches: z.boolean().optional(),
    inAppClaims: z.boolean().optional(),
    inAppMessages: z.boolean().optional(),
    emailMatches: z.boolean().optional(),
    emailClaims: z.boolean().optional(),
    emailMessages: z.boolean().optional(),
    dailyDigest: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one notification preference must be provided',
  });

export const updateConsentSchema = z.object({
  version: z.string().trim().min(1, 'Consent version is required').max(20),
  accepted: z.literal(true, {
    errorMap: () => ({
      message: 'You must explicitly accept the updated privacy notice',
    }),
  }),
});

export const blockUserSchema = z.object({
  targetUserId: z.string().trim().min(1, 'Target user ID is required'),
});

export const requestDeletionSchema = z.object({
  reason: z.string().trim().max(300, 'Reason cannot exceed 300 characters').optional(),
});

export const communityDirectoryQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
