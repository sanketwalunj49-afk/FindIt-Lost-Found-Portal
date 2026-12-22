import { z } from 'zod';
import { validatePasswordPolicy } from '../../common/security/password.js';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password cannot exceed 128 characters')
  .superRefine((val, ctx) => {
    const check = validatePasswordPolicy(val);
    if (!check.valid) {
      for (const reason of check.reasons) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: reason,
        });
      }
    }
  });

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(50, 'Full name cannot exceed 50 characters'),
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: passwordSchema,
  communityId: z.string().trim().min(1).optional(),
  consentAccepted: z.literal(true, {
    errorMap: () => ({
      message: 'You must accept the Privacy Notice and Terms to register',
    }),
  }),
  consentVersion: z.string().trim().min(1).max(20).default('v1.2'),
  honeypot: z.string().optional().default(''),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(10, 'Verification token is required'),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  purpose: z.enum(['verify_email', 'join_community']).default('verify_email'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128),
  honeypot: z.string().optional().default(''),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10, 'Reset token is required'),
  newPassword: passwordSchema,
});

export const refreshSchema = z.object({
  refreshToken: z.string().trim().min(10).optional(),
});

export const switchCommunitySchema = z.object({
  communityId: z.string().trim().min(1, 'communityId is required'),
});

export const joinCommunitySchema = z.object({
  communityId: z.string().trim().min(1, 'communityId is required'),
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
});
