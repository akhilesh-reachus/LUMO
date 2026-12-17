/**
 * Anthropic Claude API model pricing (USD per 1,000,000 tokens).
 * Kept strictly backend-side to track actual Anthropic API expenditure independently
 * from internal application token allocations.
 */
export const CLAUDE_MODEL_PRICING_USD_PER_MTOK = Object.freeze({
  'claude-opus-4-20250514': { input: 15.0, output: 75.0 },
  'claude-sonnet-4-20250514': { input: 3.0, output: 15.0 },
  'claude-3-7-sonnet-20250219': { input: 3.0, output: 15.0 },
  'claude-3-5-sonnet-20241022': { input: 3.0, output: 15.0 },
  'claude-3-5-haiku-20241022': { input: 0.8, output: 4.0 },
  'claude-3-opus-20240229': { input: 15.0, output: 75.0 },
});

const DEFAULT_FALLBACK_PRICING = Object.freeze({ input: 3.0, output: 15.0 });

/**
 * Resolves model pricing by exact ID or prefix match, falling back to Sonnet-tier rates.
 */
export function getModelPricing(model) {
  if (!model) return DEFAULT_FALLBACK_PRICING;
  if (CLAUDE_MODEL_PRICING_USD_PER_MTOK[model]) {
    return CLAUDE_MODEL_PRICING_USD_PER_MTOK[model];
  }
  const normalized = String(model).toLowerCase();
  if (normalized.includes('opus')) return { input: 15.0, output: 75.0 };
  if (normalized.includes('haiku')) return { input: 0.8, output: 4.0 };
  return DEFAULT_FALLBACK_PRICING;
}

/**
 * Calculates estimated Anthropic expenditure in USD rounded to 6 decimal places.
 */
export function calculateEstimatedCostUsd(model, inputTokens, outputTokens) {
  const pricing = getModelPricing(model);
  const inputCost = (Math.max(0, Number(inputTokens) || 0) / 1_000_000) * pricing.input;
  const outputCost = (Math.max(0, Number(outputTokens) || 0) / 1_000_000) * pricing.output;
  return Number((inputCost + outputCost).toFixed(6));
}
