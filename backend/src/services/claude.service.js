import { env, isAnthropicConfigured } from '../config/env.js';
import { requireAllowedClaudeModel } from '../config/pricing.js';
import { AppError, ERROR_CODES } from '../constants/errors.js';

/**
 * Estimates input tokens conservatively for pre-flight quota reservation.
 */
export function estimateConversationTokens({ systemPrompt = '', messages = [], newPrompt = '' }) {
  let chars = String(systemPrompt || '').length + String(newPrompt || '').length;
  for (const msg of messages) {
    chars += String(msg?.content || '').length;
  }
  const messageOverhead = (messages.length + 1) * 12;
  return Math.max(16, Math.ceil(chars / 3.2) + messageOverhead + 24);
}

/**
 * Calls the Anthropic Messages API strictly using the backend environment key.
 * Never returns simulated/mock responses.
 */
export async function callAnthropicMessagesApi(
  {
    model,
    messages,
    maxTokens,
    systemPrompt = env.CLAUDE_SYSTEM_PROMPT,
    apiKey = env.ANTHROPIC_API_KEY,
    timeoutMs = env.CLAUDE_REQUEST_TIMEOUT_MS,
  },
  { fetchImpl = fetch } = {}
) {
  const modelMeta = requireAllowedClaudeModel(model);

  if (!isAnthropicConfigured({ ANTHROPIC_API_KEY: apiKey })) {
    throw new AppError(
      'Anthropic API key is not configured on the backend. Set ANTHROPIC_API_KEY in backend/.env to enable Claude chat.',
      {
        statusCode: 503,
        code: ERROR_CODES.CLAUDE_NOT_CONFIGURED,
      }
    );
  }

  const boundedMaxTokens = Math.max(
    1,
    Math.min(Number(maxTokens) || env.CLAUDE_MAX_TOKENS, modelMeta.maxOutputTokens)
  );

  let response;
  try {
    response = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey.trim(),
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: modelMeta.id,
        max_tokens: boundedMaxTokens,
        system: systemPrompt,
        messages,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new AppError(
      isTimeout
        ? 'Anthropic API request timed out. No tokens were charged.'
        : 'Unable to reach Anthropic API. Please try again later.',
      {
        statusCode: 502,
        code: ERROR_CODES.CLAUDE_API_ERROR,
      }
    );
  }

  if (!response.ok) {
    let providerMessage = `Anthropic API returned HTTP ${response.status}`;
    try {
      const errBody = await response.json();
      if (errBody?.error?.message) {
        providerMessage = `Anthropic API error (${response.status}): ${String(errBody.error.message).slice(0, 240)}`;
      }
    } catch {
      const raw = await response.text().catch(() => '');
      if (raw) {
        providerMessage = `Anthropic API error (${response.status}): ${raw.slice(0, 200)}`;
      }
    }

    throw new AppError(providerMessage, {
      statusCode: response.status === 429 ? 429 : 502,
      code: ERROR_CODES.CLAUDE_API_ERROR,
    });
  }

  const data = await response.json();
  const textContent = Array.isArray(data?.content)
    ? data.content
        .filter((block) => block?.type === 'text' && typeof block.text === 'string')
        .map((block) => block.text)
        .join('\n\n')
    : '';

  const usage = data?.usage ?? {};

  return {
    content: textContent || '(Empty response from Anthropic Claude API)',
    requestedModel: modelMeta.id,
    resolvedModel: data?.model || modelMeta.id,
    inputTokens: Math.max(0, Number(usage.input_tokens ?? 0)),
    outputTokens: Math.max(0, Number(usage.output_tokens ?? 0)),
    cacheCreationTokens: Math.max(0, Number(usage.cache_creation_input_tokens ?? 0)),
    cacheReadTokens: Math.max(0, Number(usage.cache_read_input_tokens ?? 0)),
    stopReason: data?.stop_reason || 'end_turn',
    providerRequestId: data?.id || `anthropic-${Date.now()}`,
  };
}

export const defaultClaudeClient = Object.freeze({
  isConfigured: () => isAnthropicConfigured(env),
  sendMessage: (params) => callAnthropicMessagesApi(params),
});
