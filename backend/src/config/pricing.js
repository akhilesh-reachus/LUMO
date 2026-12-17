import { AppError, ERROR_CODES } from '../constants/errors.js';

/**
 * Server-side allowlist and pricing catalog for Anthropic Claude models.
 * Pricing is USD per 1,000,000 tokens and kept strictly backend-side.
 */
export const CLAUDE_MODEL_CATALOG = Object.freeze([
  Object.freeze({
    id: 'claude-sonnet-4-20250514',
    label: 'Claude Sonnet 4',
    tier: 'FLAGSHIP',
    contextWindow: 200_000,
    maxOutputTokens: 16_384,
    inputPerMillionUSD: 3.0,
    outputPerMillionUSD: 15.0,
    cacheWritePerMillionUSD: 3.75,
    cacheReadPerMillionUSD: 0.3,
  }),
  Object.freeze({
    id: 'claude-3-7-sonnet-20250219',
    label: 'Claude 3.7 Sonnet',
    tier: 'REASONING',
    contextWindow: 200_000,
    maxOutputTokens: 16_384,
    inputPerMillionUSD: 3.0,
    outputPerMillionUSD: 15.0,
    cacheWritePerMillionUSD: 3.75,
    cacheReadPerMillionUSD: 0.3,
  }),
  Object.freeze({
    id: 'claude-opus-4-20250514',
    label: 'Claude Opus 4',
    tier: 'FLAGSHIP',
    contextWindow: 200_000,
    maxOutputTokens: 16_384,
    inputPerMillionUSD: 15.0,
    outputPerMillionUSD: 75.0,
    cacheWritePerMillionUSD: 18.75,
    cacheReadPerMillionUSD: 1.5,
  }),
  Object.freeze({
    id: 'claude-3-5-sonnet-20241022',
    label: 'Claude 3.5 Sonnet',
    tier: 'REASONING',
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    inputPerMillionUSD: 3.0,
    outputPerMillionUSD: 15.0,
    cacheWritePerMillionUSD: 3.75,
    cacheReadPerMillionUSD: 0.3,
  }),
  Object.freeze({
    id: 'claude-3-5-haiku-20241022',
    label: 'Claude 3.5 Haiku',
    tier: 'LOW-LATENCY',
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    inputPerMillionUSD: 0.8,
    outputPerMillionUSD: 4.0,
    cacheWritePerMillionUSD: 1.0,
    cacheReadPerMillionUSD: 0.08,
  }),
]);

const MODEL_MAP = new Map(CLAUDE_MODEL_CATALOG.map((model) => [model.id, model]));

export const CLAUDE_MODEL_PRICING_USD_PER_MTOK = Object.freeze(
  Object.fromEntries(
    CLAUDE_MODEL_CATALOG.map((model) => [
      model.id,
      Object.freeze({
        input: model.inputPerMillionUSD,
        output: model.outputPerMillionUSD,
        cacheWrite: model.cacheWritePerMillionUSD,
        cacheRead: model.cacheReadPerMillionUSD,
      }),
    ])
  )
);

export const ALLOWED_CLAUDE_MODEL_IDS = Object.freeze(
  CLAUDE_MODEL_CATALOG.map((model) => model.id)
);

export function isAllowedClaudeModel(modelId) {
  return typeof modelId === 'string' && MODEL_MAP.has(modelId.trim());
}

/**
 * Resolves an allowlisted Claude model specification or throws INVALID_MODEL.
 */
export function requireAllowedClaudeModel(modelId) {
  const normalized = typeof modelId === 'string' ? modelId.trim() : '';
  const model = MODEL_MAP.get(normalized);
  if (!model) {
    throw new AppError(`Model "${modelId}" is not in the server-side allowlist`, {
      statusCode: 400,
      code: ERROR_CODES.INVALID_MODEL,
      details: [{ path: 'model', message: `Allowed models: ${ALLOWED_CLAUDE_MODEL_IDS.join(', ')}` }],
    });
  }
  return model;
}

/**
 * Resolves pricing for an allowlisted model (never silently accepts unknown models in active flows).
 */
export function getModelPricing(modelId, { allowUnknownForHistorical = false } = {}) {
  const entry = typeof modelId === 'string' ? MODEL_MAP.get(modelId.trim()) : null;
  if (entry) {
    return {
      input: entry.inputPerMillionUSD,
      output: entry.outputPerMillionUSD,
      cacheWrite: entry.cacheWritePerMillionUSD,
      cacheRead: entry.cacheReadPerMillionUSD,
    };
  }
  if (allowUnknownForHistorical) {
    return { input: 3.0, output: 15.0, cacheWrite: 3.75, cacheRead: 0.3 };
  }
  throw new AppError(`Unknown Claude model pricing requested: ${modelId}`, {
    statusCode: 400,
    code: ERROR_CODES.INVALID_MODEL,
  });
}

/**
 * Calculates full model-weighted USD expenditure breakdown rounded to 6 decimal places.
 */
export function calculateCostBreakdown(
  modelId,
  { inputTokens = 0, outputTokens = 0, cacheCreationTokens = 0, cacheReadTokens = 0 } = {},
  { allowUnknownForHistorical = false } = {}
) {
  const pricing = getModelPricing(modelId, { allowUnknownForHistorical });
  const inputCostUsd = (Math.max(0, Number(inputTokens) || 0) / 1_000_000) * pricing.input;
  const outputCostUsd = (Math.max(0, Number(outputTokens) || 0) / 1_000_000) * pricing.output;
  const cacheWriteCostUsd =
    (Math.max(0, Number(cacheCreationTokens) || 0) / 1_000_000) * pricing.cacheWrite;
  const cacheReadCostUsd =
    (Math.max(0, Number(cacheReadTokens) || 0) / 1_000_000) * pricing.cacheRead;

  const totalCostUsd = Number(
    (inputCostUsd + outputCostUsd + cacheWriteCostUsd + cacheReadCostUsd).toFixed(6)
  );

  return {
    inputCostUsd: Number(inputCostUsd.toFixed(6)),
    outputCostUsd: Number(outputCostUsd.toFixed(6)),
    cacheWriteCostUsd: Number(cacheWriteCostUsd.toFixed(6)),
    cacheReadCostUsd: Number(cacheReadCostUsd.toFixed(6)),
    totalCostUsd,
  };
}

/**
 * Calculates estimated Anthropic expenditure in USD rounded to 6 decimal places.
 */
export function calculateEstimatedCostUsd(
  model,
  inputTokens,
  outputTokens,
  cacheCreationTokens = 0,
  cacheReadTokens = 0
) {
  return calculateCostBreakdown(model, {
    inputTokens,
    outputTokens,
    cacheCreationTokens,
    cacheReadTokens,
  }).totalCostUsd;
}
