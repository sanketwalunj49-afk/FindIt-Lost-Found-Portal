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

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(50, 'Full name cannot exceed 50 characters'),
    email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
    phoneNumber: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined))
      .refine(
        (val) => {
          if (!val) return true;
          const digits = val.replace(/\D/g, '');
          return digits.length >= 10 && digits.length <= 15 && /^[+\d\s\-()]+$/.test(val);
        },
        { message: 'Please enter a valid phone number (10–15 digits)' }
      ),
    password: passwordSchema,
    confirmPassword: z.string().optional(),
    communityId: z.string().trim().min(1).optional(),
    consentAccepted: z.literal(true, {
      errorMap: () => ({
        message: 'You must accept the Privacy Notice and Terms to register',
      }),
    }),
    consentVersion: z.string().trim().min(1).max(20).default('v1.2'),
    honeypot: z.string().optional().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.confirmPassword !== undefined && data.confirmPassword !== data.password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmPassword'],
        message: 'Passwords do not match',
      });
    }
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password').max(128),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmPassword'],
        message: 'New passwords do not match',
      });
    }
    if (data.newPassword === data.currentPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['newPassword'],
        message: 'New password must be different from your current password',
      });
    }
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
