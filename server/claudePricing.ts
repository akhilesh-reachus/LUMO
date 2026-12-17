export interface ClaudeModelPricing {
  id: string;
  label: string;
  tier: 'FLAGSHIP' | 'REASONING' | 'LOW-LATENCY';
  contextWindow: number;
  inputPerMillionUSD: number;
  outputPerMillionUSD: number;
  cacheWritePerMillionUSD: number;
  cacheReadPerMillionUSD: number;
}

export const CLAUDE_MODELS: ClaudeModelPricing[] = [
  {
    id: 'claude-sonnet-4-20250514',
    label: 'Claude Sonnet 4',
    tier: 'FLAGSHIP',
    contextWindow: 200_000,
    inputPerMillionUSD: 3.0,
    outputPerMillionUSD: 15.0,
    cacheWritePerMillionUSD: 3.75,
    cacheReadPerMillionUSD: 0.3,
  },
  {
    id: 'claude-3-7-sonnet-20250219',
    label: 'Claude 3.7 Sonnet',
    tier: 'REASONING',
    contextWindow: 200_000,
    inputPerMillionUSD: 3.0,
    outputPerMillionUSD: 15.0,
    cacheWritePerMillionUSD: 3.75,
    cacheReadPerMillionUSD: 0.3,
  },
  {
    id: 'claude-opus-4-20250514',
    label: 'Claude Opus 4',
    tier: 'FLAGSHIP',
    contextWindow: 200_000,
    inputPerMillionUSD: 15.0,
    outputPerMillionUSD: 75.0,
    cacheWritePerMillionUSD: 18.75,
    cacheReadPerMillionUSD: 1.5,
  },
  {
    id: 'claude-3-5-haiku-20241022',
    label: 'Claude 3.5 Haiku',
    tier: 'LOW-LATENCY',
    contextWindow: 200_000,
    inputPerMillionUSD: 0.8,
    outputPerMillionUSD: 4.0,
    cacheWritePerMillionUSD: 1.0,
    cacheReadPerMillionUSD: 0.08,
  },
];

export function getModelPricing(modelId: string): ClaudeModelPricing {
  return CLAUDE_MODELS.find((m) => m.id === modelId) ?? CLAUDE_MODELS[0];
}

export interface TokenCostBreakdown {
  inputCostUSD: number;
  outputCostUSD: number;
  cacheWriteCostUSD: number;
  cacheReadCostUSD: number;
  totalCostUSD: number;
}

export function calculateClaudeCostUSD(params: {
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens?: number;
  cacheReadTokens?: number;
}): TokenCostBreakdown {
  const pricing = getModelPricing(params.modelId);
  const inputCostUSD = (Math.max(0, params.inputTokens) / 1_000_000) * pricing.inputPerMillionUSD;
  const outputCostUSD = (Math.max(0, params.outputTokens) / 1_000_000) * pricing.outputPerMillionUSD;
  const cacheWriteCostUSD =
    (Math.max(0, params.cacheCreationTokens ?? 0) / 1_000_000) * pricing.cacheWritePerMillionUSD;
  const cacheReadCostUSD =
    (Math.max(0, params.cacheReadTokens ?? 0) / 1_000_000) * pricing.cacheReadPerMillionUSD;

  const totalCostUSD = Number(
    (inputCostUSD + outputCostUSD + cacheWriteCostUSD + cacheReadCostUSD).toFixed(6)
  );

  return {
    inputCostUSD: Number(inputCostUSD.toFixed(6)),
    outputCostUSD: Number(outputCostUSD.toFixed(6)),
    cacheWriteCostUSD: Number(cacheWriteCostUSD.toFixed(6)),
    cacheReadCostUSD: Number(cacheReadCostUSD.toFixed(6)),
    totalCostUSD,
  };
}
