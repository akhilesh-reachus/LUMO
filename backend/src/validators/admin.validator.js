import mongoose from 'mongoose';
import { z } from 'zod';
import { ROLES, USER_STATUSES } from '../constants/enums.js';
import { passwordPolicySchema } from './auth.validator.js';

const objectIdString = z
  .string()
  .trim()
  .refine((val) => mongoose.isValidObjectId(val), 'Invalid identifier format');

export const idParamSchema = z.object({
  id: objectIdString,
});

export const overviewQuerySchema = z.object({
  range: z.enum(['today', '7d', '30d', 'cycle']).optional().default('30d'),
});

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().trim().email('Valid email address is required').max(255),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(64)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may only contain letters, numbers, ., _, -')
    .optional(),
  password: passwordPolicySchema,
  role: z.enum([ROLES.ADMIN, ROLES.MEMBER]).optional().default(ROLES.MEMBER),
  allocatedTokens: z.coerce.number().int().nonnegative().max(100_000_000).optional(),
  apiAccessEnabled: z.boolean().optional().default(true),
  adminNotes: z.string().max(2000).optional().default('Provisioned by administrator.'),
});

export const updateUserSchema = z
  .object({
    allocatedTokens: z.coerce.number().int().nonnegative().max(100_000_000).optional(),
    status: z.enum([USER_STATUSES.ACTIVE, USER_STATUSES.INACTIVE, USER_STATUSES.SUSPENDED]).optional(),
    apiAccessEnabled: z.boolean().optional(),
    adminNotes: z.string().max(2000).optional(),
    role: z.enum([ROLES.ADMIN, ROLES.MEMBER]).optional(),
  })
  .refine(
    (data) => Object.values(data).some((v) => v !== undefined),
    'At least one field to update must be provided'
  );

export const resetUserUsageSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const bulkLimitsSchema = z.object({
  userIds: z.array(objectIdString).min(1, 'Select at least one user').max(500),
  operation: z.enum(['assign', 'increase', 'decrease', 'reset_usage']),
  amount: z.coerce.number().int().nonnegative().max(100_000_000).optional().default(0),
  reason: z.string().trim().max(500).optional().default(''),
});

export const updatePlatformBudgetSchema = z
  .object({
    monthlyBudgetUsd: z.coerce.number().min(1).max(1_000_000).optional(),
    totalBudgetTokens: z.coerce.number().int().nonnegative().max(1_000_000_000).optional(),
    defaultUserAllowance: z.coerce.number().int().nonnegative().max(100_000_000).optional(),
    maxIndividualAllowance: z.coerce.number().int().min(1000).max(100_000_000).optional(),
    globalApiEnabled: z.boolean().optional(),
    alertThresholds: z
      .array(z.coerce.number().int().min(1).max(100))
      .max(10)
      .optional(),
    billingPeriod: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}(?:-[a-zA-Z0-9._-]+)?$/, 'Billing period must use YYYY-MM format')
      .optional(),
    rolloverConfirmed: z.boolean().optional().default(false),
  })
  .refine(
    (data) => Object.keys(data).some((k) => k !== 'rolloverConfirmed' && data[k] !== undefined),
    'At least one configuration field must be provided'
  );

export const rolloverBillingPeriodSchema = z.object({
  nextBillingPeriod: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}(?:-[a-zA-Z0-9._-]+)?$/, 'nextBillingPeriod must use YYYY-MM format'),
  reason: z.string().trim().max(500).optional().default('Billing period rollover'),
  resetUserUsage: z.boolean().optional().default(true),
  confirmResetCurrentPeriod: z.boolean().optional().default(false),
});

export const userConversationsQuerySchema = z.object({
  q: z.string().max(200).optional().default(''),
  sort: z.enum(['newest', 'oldest']).optional().default('newest'),
});

export const updateNotificationSchema = z
  .object({
    isRead: z.boolean().optional(),
    dismissed: z.boolean().optional(),
  })
  .refine(
    (data) => data.isRead !== undefined || data.dismissed !== undefined,
    'Provide isRead or dismissed'
  );

export const resetPlatformDataSchema = z.object({
  confirmation: z.literal('RESET_PLATFORM_DATA'),
});
