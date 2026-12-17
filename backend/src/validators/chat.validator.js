import mongoose from 'mongoose';
import { z } from 'zod';
import { ALLOWED_CLAUDE_MODEL_IDS } from '../config/pricing.js';

const objectIdString = z
  .string()
  .trim()
  .refine((val) => mongoose.isValidObjectId(val), 'Invalid identifier format');

export const conversationIdParamSchema = z.object({
  id: objectIdString,
});

export const messageIdParamSchema = z.object({
  id: objectIdString,
});

export const sendChatSchema = z.object({
  conversationId: objectIdString.nullable().optional(),
  prompt: z.string().trim().min(1, 'Prompt cannot be empty').max(32_000, 'Prompt is too long'),
  model: z
    .string()
    .trim()
    .refine(
      (val) => ALLOWED_CLAUDE_MODEL_IDS.includes(val),
      `Model must be one of: ${ALLOWED_CLAUDE_MODEL_IDS.join(', ')}`
    ),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export const listConversationsQuerySchema = z.object({
  q: z.string().max(200).optional().default(''),
  includeMessages: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
});

export const updateConversationSchema = z
  .object({
    title: z.string().trim().min(1, 'Title cannot be empty').max(255).optional(),
    starred: z.boolean().optional(),
    isArchived: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined || data.starred !== undefined || data.isArchived !== undefined,
    'At least one conversation field must be provided'
  );

export const feedbackSchema = z.object({
  feedback: z.enum(['up', 'down']).nullable(),
});
