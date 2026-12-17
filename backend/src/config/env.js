import 'dotenv/config';
import { z } from 'zod';

const DEFAULT_JWT_PLACEHOLDER = 'change-this-to-a-strong-random-secret-at-least-32-chars';

export function isPlaceholderMongoUri(uri) {
  if (!uri) return true;
  return (
    uri.includes('<username>') ||
    uri.includes('<password>') ||
    uri.includes('<cluster-url>') ||
    uri.includes('<db_password>')
  );
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(3000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),

  MONGODB_URI: z
    .string()
    .min(1, 'MONGODB_URI is required')
    .refine(
      (val) => val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'),
      'MONGODB_URI must start with mongodb:// or mongodb+srv://'
    ),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().min(1).default('8h'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),

  ANTHROPIC_API_KEY: z.string().optional().default(''),
  CLAUDE_MODEL: z.string().min(1).default('claude-sonnet-4-20250514'),
  CLAUDE_MAX_TOKENS: z.coerce.number().int().positive().max(64000).default(4096),
  CLAUDE_SYSTEM_PROMPT: z.string().default('You are a helpful AI assistant.'),

  SEED_ADMIN_EMAIL: z.string().email().default('admin@reachus.local'),
  SEED_ADMIN_USERNAME: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[a-zA-Z0-9._-]+$/, 'SEED_ADMIN_USERNAME may only contain letters, numbers, ., _, -')
    .default('admin'),
  SEED_ADMIN_FULL_NAME: z.string().min(1).max(120).default('System Administrator'),
  SEED_ADMIN_PASSWORD: z.string().min(8).default('ChangeMeAdmin123!'),
  SEED_ADMIN_ALLOCATED_TOKENS: z.coerce.number().int().nonnegative().default(1_000_000),
  INITIAL_GLOBAL_TOKEN_BUDGET: z.coerce.number().int().positive().default(10_000_000),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(20),
  CHAT_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  CHAT_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(30),
});

/**
 * Parses and validates environment variables from the given source map.
 */
export function parseEnv(source = process.env) {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  const data = parsed.data;

  if (data.NODE_ENV === 'production') {
    if (isPlaceholderMongoUri(data.MONGODB_URI)) {
      throw new Error('Invalid environment configuration: MONGODB_URI must be set to a live MongoDB Atlas URI in production');
    }
    if (data.JWT_SECRET.length < 32 || data.JWT_SECRET === DEFAULT_JWT_PLACEHOLDER) {
      throw new Error('Invalid environment configuration: JWT_SECRET must be a strong 32+ char secret in production');
    }
    if (!data.ANTHROPIC_API_KEY) {
      throw new Error('Invalid environment configuration: ANTHROPIC_API_KEY is required in production');
    }
  }

  const corsOrigins = data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return Object.freeze({
    ...data,
    corsOrigins,
  });
}

export const env = parseEnv(process.env);
