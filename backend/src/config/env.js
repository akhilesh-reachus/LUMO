import 'dotenv/config';
import { z } from 'zod';

const DEFAULT_JWT_PLACEHOLDER = 'change-this-to-a-strong-random-secret-at-least-32-chars';

const KNOWN_WEAK_PASSWORDS = new Set([
  'changemeadmin123!',
  'admin123',
  'admin1234',
  'password',
  'password123',
  'password123!',
  '12345678',
  'replace-with-strong-admin-password',
]);

export function isPlaceholderMongoUri(uri) {
  if (!uri) return true;
  return (
    uri.includes('<username>') ||
    uri.includes('<password>') ||
    uri.includes('<cluster-url>') ||
    uri.includes('<db_password>')
  );
}

export function isPlaceholderAnthropicKey(key) {
  if (!key) return true;
  const trimmed = String(key).trim();
  if (!trimmed) return true;
  return (
    trimmed.includes('your-anthropic-api-key') ||
    trimmed.includes('<anthropic-api-key>') ||
    trimmed === 'sk-ant-placeholder'
  );
}

export function isAnthropicConfigured(source = env) {
  return Boolean(source?.ANTHROPIC_API_KEY && !isPlaceholderAnthropicKey(source.ANTHROPIC_API_KEY));
}

export function validateSeedAdminPassword(password) {
  if (!password || typeof password !== 'string') {
    throw new Error('SEED_ADMIN_PASSWORD is required to bootstrap the initial admin account');
  }
  const trimmed = password.trim();
  if (trimmed.length < 12) {
    throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters long');
  }
  if (KNOWN_WEAK_PASSWORDS.has(trimmed.toLowerCase())) {
    throw new Error('SEED_ADMIN_PASSWORD must not use a known weak or placeholder value');
  }
  if (!/[A-Z]/.test(trimmed) || !/[a-z]/.test(trimmed) || !/[0-9]/.test(trimmed)) {
    throw new Error(
      'SEED_ADMIN_PASSWORD must include uppercase, lowercase, and numeric characters'
    );
  }
}

function parseBooleanFlag(defaultVal = false) {
  return z.preprocess((val) => {
    if (val === undefined || val === null || val === '') return defaultVal;
    if (typeof val === 'boolean') return val;
    const normalized = String(val).trim().toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
    if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
    return val;
  }, z.boolean());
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
  ALLOW_PUBLIC_REGISTRATION: parseBooleanFlag(false),

  ANTHROPIC_API_KEY: z.string().optional().default(''),
  CLAUDE_MODEL: z.string().min(1).default('claude-sonnet-4-20250514'),
  CLAUDE_MAX_TOKENS: z.coerce.number().int().positive().max(64000).default(4096),
  CLAUDE_SYSTEM_PROMPT: z
    .string()
    .default('You are LUMO AI, a concise, technical enterprise assistant. Format responses cleanly with Markdown.'),
  CLAUDE_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().max(300_000).default(60_000),

  SEED_ADMIN_EMAIL: z
    .string()
    .optional()
    .default('')
    .refine((v) => !v || z.string().email().safeParse(v).success, 'SEED_ADMIN_EMAIL must be a valid email'),
  SEED_ADMIN_USERNAME: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[a-zA-Z0-9._-]+$/, 'SEED_ADMIN_USERNAME may only contain letters, numbers, ., _, -')
    .default('admin'),
  SEED_ADMIN_FULL_NAME: z.string().min(1).max(120).default('System Administrator'),
  SEED_ADMIN_PASSWORD: z.string().optional().default(''),
  SEED_ADMIN_ALLOCATED_TOKENS: z.coerce.number().int().nonnegative().default(1_000_000),
  INITIAL_GLOBAL_TOKEN_BUDGET: z.coerce.number().int().positive().default(10_000_000),
  INITIAL_MONTHLY_BUDGET_USD: z.coerce.number().positive().max(1_000_000).default(200),
  DEFAULT_USER_ALLOCATION_TOKENS: z.coerce.number().int().nonnegative().default(100_000),
  MAX_INDIVIDUAL_ALLOCATION_TOKENS: z.coerce.number().int().positive().default(250_000),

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
  const corsOrigins = data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (data.NODE_ENV === 'production') {
    if (isPlaceholderMongoUri(data.MONGODB_URI)) {
      throw new Error(
        'Invalid environment configuration: MONGODB_URI must be set to a live MongoDB Atlas URI in production'
      );
    }
    if (data.JWT_SECRET.length < 32 || data.JWT_SECRET === DEFAULT_JWT_PLACEHOLDER) {
      throw new Error(
        'Invalid environment configuration: JWT_SECRET must be a strong 32+ char secret in production'
      );
    }
    if (isPlaceholderAnthropicKey(data.ANTHROPIC_API_KEY)) {
      throw new Error(
        'Invalid environment configuration: ANTHROPIC_API_KEY is required in production'
      );
    }
    if (corsOrigins.includes('*')) {
      throw new Error(
        'Invalid environment configuration: CORS_ORIGIN cannot be wildcard (*) in production'
      );
    }
    if (data.SEED_ADMIN_PASSWORD) {
      validateSeedAdminPassword(data.SEED_ADMIN_PASSWORD);
    }
  }

  return Object.freeze({
    ...data,
    corsOrigins,
  });
}

export const env = parseEnv(process.env);
