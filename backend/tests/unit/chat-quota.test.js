import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { AppError, ERROR_CODES } from '../../src/constants/errors.js';
import { ROLES, TRANSACTION_STATUSES, USER_STATUSES } from '../../src/constants/enums.js';
import { GLOBAL_BUDGET_ID } from '../../src/models/GlobalBudget.js';
import {
  getChatBootstrap,
  getUserConversationDetail,
  listUserConversations,
  sendChatMessage,
  setMessageFeedback,
  softDeleteUserConversation,
  sweepExpiredReservations,
  updateUserConversation,
} from '../../src/services/chat.service.js';
import { callAnthropicMessagesApi } from '../../src/services/claude.service.js';
import { toUsdNumber } from '../../src/utils/serialize.js';
import { createInMemoryDeps } from './helpers/inMemoryStore.js';

function seedUserAndBudget(
  deps,
  {
    allocatedTokens = 20_000,
    usedTokens = 0,
    globalTokens = 100_000,
    monthlyBudgetUsd = 200,
    totalCostUsd = 0,
    apiAccessEnabled = true,
    status = USER_STATUSES.ACTIVE,
    globalApiEnabled = true,
  } = {}
) {
  const userId = new mongoose.Types.ObjectId();
  deps.state.users.push({
    _id: userId,
    email: 'member@reachus.local',
    username: 'member1',
    fullName: 'Test Member',
    role: ROLES.MEMBER,
    status,
    isActive: status === USER_STATUSES.ACTIVE,
    apiAccessEnabled,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  deps.state.allocations.push({
    _id: new mongoose.Types.ObjectId(),
    userId,
    allocatedTokens,
    usedTokens,
    usedInputTokens: 0,
    usedOutputTokens: 0,
    usedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
    reservedTokens: 0,
    billingPeriod: '2026-12',
    limitEnabled: true,
    warningThresholds: [50, 75, 90, 100],
    lifetimeUsedTokens: usedTokens,
    lifetimeInputTokens: 0,
    lifetimeOutputTokens: 0,
    lifetimeCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
  });
  deps.state.budgets.push({
    _id: GLOBAL_BUDGET_ID,
    monthlyBudgetUsd: mongoose.Types.Decimal128.fromString(monthlyBudgetUsd.toFixed(6)),
    totalBudgetTokens: globalTokens,
    consumedTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    reservedTokens: 0,
    totalCostUsd: mongoose.Types.Decimal128.fromString(totalCostUsd.toFixed(6)),
    reservedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
    lifetimeConsumedTokens: 0,
    lifetimeCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
    defaultUserAllowance: 100_000,
    maxIndividualAllowance: 250_000,
    globalApiEnabled,
    billingPeriod: '2026-12',
    periodStartedAt: new Date(),
    alertThresholds: [50, 75, 90, 100],
  });
  return userId;
}

describe('Unit Tests — Chat Usage Accounting, Quota Enforcement, Concurrency & Idempotency', () => {
  it('rejects requests when ANTHROPIC_API_KEY is missing without simulated responses', async () => {
    const deps = createInMemoryDeps();
    const userId = seedUserAndBudget(deps);

    await assert.rejects(
      () =>
        sendChatMessage(
          {
            userId,
            prompt: 'Hello Claude',
            model: 'claude-sonnet-4-20250514',
          },
          {
            ...deps,
            claudeClient: {
              isConfigured: () => false,
              sendMessage: async () => {
                throw new Error('Should not be called');
              },
            },
          }
        ),
      (err) => err instanceof AppError && err.code === ERROR_CODES.CLAUDE_NOT_CONFIGURED && err.statusCode === 503
    );

    await assert.rejects(
      () =>
        callAnthropicMessagesApi({
          model: 'claude-sonnet-4-20250514',
          messages: [{ role: 'user', content: 'Hi' }],
          maxTokens: 100,
          apiKey: '',
        }),
      (err) => err.code === ERROR_CODES.CLAUDE_NOT_CONFIGURED
    );
    assert.equal(deps.state.transactions.length, 0);
    assert.equal(deps.state.messages.length, 0);
  });

  it('validates requested model IDs against server-side allowlist', async () => {
    const deps = createInMemoryDeps();
    const userId = seedUserAndBudget(deps);

    await assert.rejects(
      () =>
        sendChatMessage(
          {
            userId,
            prompt: 'Test unallowlisted model',
            model: 'claude-unknown-model',
          },
          {
            ...deps,
            claudeClient: { isConfigured: () => true, sendMessage: async () => ({}) },
          }
        ),
      (err) => err.code === ERROR_CODES.INVALID_MODEL && err.statusCode === 400
    );
  });

  it('blocks inactive, suspended, API-disabled users and global-paused API', async () => {
    const neverCalled = {
      isConfigured: () => true,
      sendMessage: async () => {
        throw new Error('Claude client should not execute');
      },
    };

    for (const scenario of [
      { opts: { status: USER_STATUSES.INACTIVE }, expectedCode: ERROR_CODES.ACCOUNT_DEACTIVATED },
      { opts: { status: USER_STATUSES.SUSPENDED }, expectedCode: ERROR_CODES.ACCOUNT_SUSPENDED },
      { opts: { apiAccessEnabled: false }, expectedCode: ERROR_CODES.API_ACCESS_DISABLED },
      { opts: { globalApiEnabled: false }, expectedCode: ERROR_CODES.GLOBAL_API_DISABLED },
    ]) {
      const deps = createInMemoryDeps();
      const userId = seedUserAndBudget(deps, scenario.opts);
      await assert.rejects(
        () =>
          sendChatMessage(
            { userId, prompt: 'Hi', model: 'claude-sonnet-4-20250514' },
            { ...deps, claudeClient: neverCalled }
          ),
        (err) => err.code === scenario.expectedCode
      );
    }
  });

  it('reserves before inference, settles actual usage & model pricing, and records messages', async () => {
    const deps = createInMemoryDeps();
    const userId = seedUserAndBudget(deps, { allocatedTokens: 50_000, globalTokens: 200_000 });

    let observedReservedDuringCall = 0;
    const res = await sendChatMessage(
      {
        userId,
        prompt: 'Explain MongoDB ACID transactions.',
        model: 'claude-3-5-haiku-20241022',
        idempotencyKey: 'idem-1',
      },
      {
        ...deps,
        claudeClient: {
          isConfigured: () => true,
          sendMessage: async () => {
            observedReservedDuringCall = deps.state.allocations[0].reservedTokens;
            return {
              content: 'MongoDB uses WiredTiger snapshots.',
              requestedModel: 'claude-3-5-haiku-20241022',
              resolvedModel: 'claude-3-5-haiku-20241022',
              inputTokens: 1_000,
              outputTokens: 500,
              cacheCreationTokens: 0,
              cacheReadTokens: 0,
              stopReason: 'end_turn',
              providerRequestId: 'msg_anthropic_001',
            };
          },
        },
      }
    );

    assert.ok(observedReservedDuringCall > 0);
    assert.equal(deps.state.allocations[0].reservedTokens, 0);
    assert.equal(deps.state.allocations[0].usedTokens, 1_500);
    assert.equal(deps.state.budgets[0].reservedTokens, 0);
    assert.equal(deps.state.budgets[0].consumedTokens, 1_500);
    assert.equal(toUsdNumber(deps.state.budgets[0].totalCostUsd), 0.0028); // 1000*0.8/1M + 500*4/1M
    assert.equal(deps.state.transactions[0].status, TRANSACTION_STATUSES.SETTLED);
    assert.equal(deps.state.transactions[0].anthropicRequestId, 'msg_anthropic_001');
    assert.equal(res.requestId, 'msg_anthropic_001');
    assert.equal(res.userMessage.inputTokens, 1_000);
    assert.equal(res.assistantMessage.outputTokens, 500);
    assert.equal(res.assistantMessage.costUsd, 0.0028);
  });

  it('releases reservations when Anthropic fails and records notification', async () => {
    const deps = createInMemoryDeps();
    const userId = seedUserAndBudget(deps, { allocatedTokens: 20_000, globalTokens: 100_000 });

    await assert.rejects(
      () =>
        sendChatMessage(
          { userId, prompt: 'Trigger failure', model: 'claude-sonnet-4-20250514' },
          {
            ...deps,
            claudeClient: {
              isConfigured: () => true,
              sendMessage: async () => {
                throw new AppError('Anthropic upstream 500', {
                  statusCode: 502,
                  code: ERROR_CODES.CLAUDE_API_ERROR,
                });
              },
            },
          }
        ),
      (err) => err.code === ERROR_CODES.CLAUDE_API_ERROR
    );

    assert.equal(deps.state.allocations[0].reservedTokens, 0);
    assert.equal(deps.state.allocations[0].usedTokens, 0);
    assert.equal(deps.state.budgets[0].reservedTokens, 0);
    assert.equal(toUsdNumber(deps.state.budgets[0].reservedCostUsd), 0);
    assert.equal(deps.state.transactions[0].status, TRANSACTION_STATUSES.RELEASED);
    assert.equal(deps.state.notifications[0].type, 'api_failure');
  });

  it('enforces user limits, global token pool, and USD spending cap without hiding billed usage', async () => {
    const deps = createInMemoryDeps();
    const userId = seedUserAndBudget(deps, {
      allocatedTokens: 100_000,
      usedTokens: 100_000,
    });
    await assert.rejects(
      () =>
        sendChatMessage(
          { userId, prompt: 'Over user quota', model: 'claude-sonnet-4-20250514' },
          { ...deps, claudeClient: { isConfigured: () => true, sendMessage: async () => ({}) } }
        ),
      (err) => err.code === ERROR_CODES.INSUFFICIENT_USER_TOKENS
    );

    const depsUsd = createInMemoryDeps();
    const user2 = seedUserAndBudget(depsUsd, {
      allocatedTokens: 100_000,
      monthlyBudgetUsd: 10,
      totalCostUsd: 10,
    });
    await assert.rejects(
      () =>
        sendChatMessage(
          { userId: user2, prompt: 'Over USD cap', model: 'claude-opus-4-20250514' },
          { ...depsUsd, claudeClient: { isConfigured: () => true, sendMessage: async () => ({}) } }
        ),
      (err) => err.code === ERROR_CODES.PLATFORM_BUDGET_EXHAUSTED && err.statusCode === 402
    );

    // Verify billed usage > estimated reservation is still recorded truthfully
    const depsOver = createInMemoryDeps();
    const user3 = seedUserAndBudget(depsOver, { allocatedTokens: 5_000, globalTokens: 10_000 });
    await sendChatMessage(
      { userId: user3, prompt: 'Short prompt', model: 'claude-sonnet-4-20250514' },
      {
        ...depsOver,
        claudeClient: {
          isConfigured: () => true,
          sendMessage: async () => ({
            content: 'Detailed response',
            requestedModel: 'claude-sonnet-4-20250514',
            resolvedModel: 'claude-sonnet-4-20250514',
            inputTokens: 4_500,
            outputTokens: 1_500,
            cacheCreationTokens: 0,
            cacheReadTokens: 0,
            stopReason: 'end_turn',
            providerRequestId: 'msg_billed_exact',
          }),
        },
      }
    );
    assert.equal(depsOver.state.allocations[0].usedTokens, 6_000);
    assert.equal(depsOver.state.budgets[0].consumedTokens, 6_000);
  });

  it('prevents concurrent requests from bypassing user/global limits', async () => {
    const deps = createInMemoryDeps();
    // Each call reserves >= 4096 (default CLAUDE_MAX_TOKENS) or remaining; with 1200 tokens left,
    // first concurrent call reserves all ~1200 tokens and remaining 4 calls must be rejected!
    const userId = seedUserAndBudget(deps, {
      allocatedTokens: 1_200,
      globalTokens: 100_000,
    });

    let apiCallCount = 0;
    const claudeClient = {
      isConfigured: () => true,
      sendMessage: async () => {
        apiCallCount += 1;
        await new Promise((r) => setTimeout(r, 40));
        return {
          content: 'OK',
          requestedModel: 'claude-3-5-haiku-20241022',
          resolvedModel: 'claude-3-5-haiku-20241022',
          inputTokens: 50,
          outputTokens: 50,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          stopReason: 'end_turn',
          providerRequestId: `msg_conc_${apiCallCount}`,
        };
      },
    };

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, (_, idx) =>
        sendChatMessage(
          {
            userId,
            prompt: `Concurrent prompt ${idx}`,
            model: 'claude-3-5-haiku-20241022',
          },
          { ...deps, claudeClient }
        )
      )
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 4);
    assert.equal(apiCallCount, 1);
    assert.equal(deps.state.allocations[0].reservedTokens, 0);
  });

  it('supports idempotent replay without double-charging and sweeps expired reservations', async () => {
    const deps = createInMemoryDeps();
    const userId = seedUserAndBudget(deps, { allocatedTokens: 50_000, globalTokens: 100_000 });

    let calls = 0;
    const claudeClient = {
      isConfigured: () => true,
      sendMessage: async () => {
        calls += 1;
        return {
          content: 'Single response',
          requestedModel: 'claude-sonnet-4-20250514',
          resolvedModel: 'claude-sonnet-4-20250514',
          inputTokens: 100,
          outputTokens: 200,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          stopReason: 'end_turn',
          providerRequestId: 'msg_idem_01',
        };
      },
    };

    const first = await sendChatMessage(
      { userId, prompt: 'Idempotent check', model: 'claude-sonnet-4-20250514', idempotencyKey: 'abc-123' },
      { ...deps, claudeClient }
    );
    const replay = await sendChatMessage(
      { userId, prompt: 'Idempotent check', model: 'claude-sonnet-4-20250514', idempotencyKey: 'abc-123' },
      { ...deps, claudeClient }
    );

    assert.equal(calls, 1);
    assert.equal(first.idempotentReplay, false);
    assert.equal(replay.idempotentReplay, true);
    assert.equal(replay.assistantMessage.id, first.assistantMessage.id);
    assert.equal(deps.state.allocations[0].usedTokens, 300);

    // Expired reservation sweep
    deps.state.allocations[0].reservedTokens = 500;
    deps.state.budgets[0].reservedTokens = 500;
    deps.state.budgets[0].reservedCostUsd = mongoose.Types.Decimal128.fromString('0.050000');
    deps.state.transactions.push({
      _id: new mongoose.Types.ObjectId(),
      userId,
      model: 'claude-sonnet-4-20250514',
      status: TRANSACTION_STATUSES.RESERVED,
      reservedTokens: 500,
      reservedCostUsd: mongoose.Types.Decimal128.fromString('0.050000'),
      expiresAt: new Date(Date.now() - 10_000),
    });

    const swept = await sweepExpiredReservations(deps);
    assert.equal(swept, 1);
    assert.equal(deps.state.allocations[0].reservedTokens, 0);
    assert.equal(deps.state.budgets[0].reservedTokens, 0);
    assert.equal(toUsdNumber(deps.state.budgets[0].reservedCostUsd), 0);
  });

  it('supports chat bootstrap, conversation listing/updating/deleting, and message feedback while keeping usage ledger intact', async () => {
    const deps = createInMemoryDeps();
    const userId = seedUserAndBudget(deps, { allocatedTokens: 50_000, globalTokens: 100_000 });

    const sent = await sendChatMessage(
      { userId, prompt: 'First conversation message', model: 'claude-sonnet-4-20250514' },
      {
        ...deps,
        claudeClient: {
          isConfigured: () => true,
          sendMessage: async () => ({
            content: 'Hello from Claude',
            requestedModel: 'claude-sonnet-4-20250514',
            resolvedModel: 'claude-sonnet-4-20250514',
            inputTokens: 100,
            outputTokens: 150,
            cacheCreationTokens: 0,
            cacheReadTokens: 0,
            stopReason: 'end_turn',
            providerRequestId: 'msg_conv_01',
          }),
        },
      }
    );

    const bootstrap = await getChatBootstrap(userId, {
      ...deps,
      claudeClient: { isConfigured: () => true },
    });
    assert.equal(bootstrap.claudeConfigured, true);
    assert.equal(bootstrap.conversations.length, 1);
    assert.equal(bootstrap.conversations[0].messages.length, 2);

    const updated = await updateUserConversation(
      userId,
      sent.conversationId,
      { title: 'Renamed Thread', starred: true },
      deps
    );
    assert.equal(updated.title, 'Renamed Thread');
    assert.equal(updated.starred, true);

    const fb = await setMessageFeedback(userId, sent.assistantMessage.id, 'up', deps);
    assert.equal(fb.feedback, 'up');

    const listed = await listUserConversations(userId, { q: 'Renamed' }, deps);
    assert.equal(listed.length, 1);

    const detail = await getUserConversationDetail(userId, sent.conversationId, deps);
    assert.equal(detail.messages[1].feedback, 'up');

    const deleted = await softDeleteUserConversation(userId, sent.conversationId, deps);
    assert.equal(deleted.deleted, true);

    const afterDeleteList = await listUserConversations(userId, {}, deps);
    assert.equal(afterDeleteList.length, 0);
    // Billed usage transaction and allocation usage remain intact after soft delete
    assert.equal(deps.state.allocations[0].usedTokens, 250);
    assert.equal(deps.state.transactions.length, 1);
  });
});
