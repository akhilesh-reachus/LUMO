import { getModelPricing } from './claudePricing.ts';

export interface ClaudeMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

export interface ClaudeAPIResult {
  content: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  isMock: boolean;
  providerRequestId: string;
}

export function isClaudeLiveConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY.trim().length > 10);
}

function estimateTokens(text: string): number {
  return Math.max(8, Math.ceil(text.trim().length / 3.7));
}

function buildDevMockResponse(prompt: string, modelId: string): string {
  const model = getModelPricing(modelId);
  const lower = prompt.toLowerCase();

  if (lower.includes('sql') || lower.includes('postgres') || lower.includes('index') || lower.includes('database')) {
    return `### Query & Indexing Analysis (${model.label})

To keep write amplification low while serving high-cardinality tenant queries, combine a **covering partial index** with \`BRIN\` on append-only timestamps:

\`\`\`sql
CREATE INDEX CONCURRENTLY idx_ledger_active_tenant
  ON token_ledger (tenant_id, created_at DESC)
  INCLUDE (input_tokens, output_tokens, cost_usd)
  WHERE archived_at IS NULL;
\`\`\`

1. **Hot working set**: Only unarchived rows enter the B-Tree.
2. **Index-only scans**: \`INCLUDE\` avoids heap fetches on billing rollups.

*Simulated Claude development response — configure \`ANTHROPIC_API_KEY\` on the backend for live Anthropic API inference.*`;
  }

  if (lower.includes('code') || lower.includes('typescript') || lower.includes('react') || lower.includes('rate') || lower.includes('api')) {
    return `### Implementation Pattern (${model.label})

Use an atomic transaction boundary on the server so concurrent bursts never overspend token budgets:

\`\`\`typescript
export async function executeGuardedCall<T>(
  validateQuota: () => void,
  runModel: () => Promise<T>,
  commitUsage: (result: T) => void
): Promise<T> {
  validateQuota();
  const result = await runModel();
  commitUsage(result);
  return result;
}
\`\`\`

- **Zero client trust**: Token counts and USD cost are derived strictly from the server-side provider response.
- **Idempotency**: Attach a deterministic request ID on retries.

*Simulated Claude development response — configure \`ANTHROPIC_API_KEY\` on the backend for live Anthropic API inference.*`;
  }

  return `### ${model.label} Synthesis

Processed your prompt: **"${prompt.slice(0, 100)}${prompt.length > 100 ? '…' : ''}"**

- **Model Tier**: \`${model.tier}\` (\`$${model.inputPerMillionUSD}/1M in · $${model.outputPerMillionUSD}/1M out\`)
- **Context Window**: \`${model.contextWindow.toLocaleString()} tokens\`

#### Key Recommendations
1. Isolate state mutations behind explicit validation guards before dispatching external inference calls.
2. Track input, output, and prompt-cache token buckets separately so unit economics remain transparent per user.

*Simulated Claude development response — configure \`ANTHROPIC_API_KEY\` on the backend for live Anthropic API inference.*`;
}

export async function callClaudeMessagesAPI(params: {
  model: string;
  messages: ClaudeMessageInput[];
  systemPrompt?: string;
}): Promise<ClaudeAPIResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();

  if (apiKey) {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: params.model,
        max_tokens: 1536,
        system:
          params.systemPrompt ||
          'You are LUMO AI, a concise, technical enterprise assistant. Format responses cleanly with Markdown.',
        messages: params.messages,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Anthropic API error (${response.status}): ${errorText.slice(0, 240)}`);
    }

    const data = (await response.json()) as {
      id: string;
      model: string;
      content: Array<{ type: string; text?: string }>;
      usage: {
        input_tokens: number;
        output_tokens: number;
        cache_creation_input_tokens?: number;
        cache_read_input_tokens?: number;
      };
    };

    const textContent = data.content
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n\n');

    return {
      content: textContent || '(Empty response from Claude API)',
      model: data.model || params.model,
      inputTokens: data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
      cacheCreationTokens: data.usage?.cache_creation_input_tokens ?? 0,
      cacheReadTokens: data.usage?.cache_read_input_tokens ?? 0,
      isMock: false,
      providerRequestId: data.id || `anthropic-${Date.now()}`,
    };
  }

  // Explicit development fallback when ANTHROPIC_API_KEY is not set
  await new Promise((r) => setTimeout(r, 420));
  const lastUserMsg =
    [...params.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const content = buildDevMockResponse(lastUserMsg, params.model);
  const historyTokens = params.messages
    .slice(0, -1)
    .reduce((sum, m) => sum + Math.round(estimateTokens(m.content) * 0.45), 0);

  return {
    content,
    model: params.model,
    inputTokens: estimateTokens(lastUserMsg) + historyTokens + 45,
    outputTokens: estimateTokens(content),
    cacheCreationTokens: 0,
    cacheReadTokens: historyTokens > 0 ? Math.min(historyTokens, 120) : 0,
    isMock: true,
    providerRequestId: `mock-msg-${Date.now()}`,
  };
}
