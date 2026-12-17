import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { ROLES, USER_STATUSES } from '../../src/constants/enums.js';
import { AdminAuditLog } from '../../src/models/AdminAuditLog.js';
import { Conversation } from '../../src/models/Conversation.js';
import { GLOBAL_BUDGET_ID, GlobalBudget } from '../../src/models/GlobalBudget.js';
import { Message } from '../../src/models/Message.js';
import { Notification } from '../../src/models/Notification.js';
import { TokenAllocation } from '../../src/models/TokenAllocation.js';
import { TokenAllocationHistory } from '../../src/models/TokenAllocationHistory.js';
import { TokenUsageTransaction } from '../../src/models/TokenUsageTransaction.js';
import { User } from '../../src/models/User.js';
import { seedDatabase } from '../../src/scripts/seed.js';
import { sendChatMessage } from '../../src/services/chat.service.js';

describe('Integration Tests — End-to-End MongoDB Transactions, Concurrency, RBAC & Admin APIs', () => {
  let server;
  let baseUrl;
  let adminToken;
  const suffix = Date.now();
  const createdUserIds = [];
  let initialBudgetSnapshot = null;

  before(async () => {
    await connectDatabase();
    await seedDatabase({ env });
    initialBudgetSnapshot = await GlobalBudget.findById(GLOBAL_BUDGET_ID).lean();

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: env.SEED_ADMIN_EMAIL,
        password: env.SEED_ADMIN_PASSWORD,
      }),
    });
    const loginBody = await loginRes.json();
    assert.equal(loginRes.status, 200);
    adminToken = loginBody.data.accessToken;
  });

  after(async () => {
    if (createdUserIds.length > 0) {
      await Message.deleteMany({ userId: { $in: createdUserIds } }).catch(() => {});
      await Conversation.deleteMany({ userId: { $in: createdUserIds } }).catch(() => {});
      await TokenUsageTransaction.deleteMany({ userId: { $in: createdUserIds } }).catch(() => {});
      await TokenAllocationHistory.deleteMany({ targetUserId: { $in: createdUserIds } }).catch(
        () => {}
      );
      await TokenAllocation.deleteMany({ userId: { $in: createdUserIds } }).catch(() => {});
      await Notification.deleteMany({ userId: { $in: createdUserIds } }).catch(() => {});
      await AdminAuditLog.deleteMany({ targetUserId: { $in: createdUserIds } }).catch(() => {});
      await User.deleteMany({ _id: { $in: createdUserIds } }).catch(() => {});
    }
    if (initialBudgetSnapshot) {
      await GlobalBudget.updateOne(
        { _id: GLOBAL_BUDGET_ID },
        {
          $set: {
            consumedTokens: initialBudgetSnapshot.consumedTokens,
            inputTokens: initialBudgetSnapshot.inputTokens,
            outputTokens: initialBudgetSnapshot.outputTokens,
            reservedTokens: initialBudgetSnapshot.reservedTokens,
            totalCostUsd: initialBudgetSnapshot.totalCostUsd,
            reservedCostUsd: initialBudgetSnapshot.reservedCostUsd,
            lifetimeConsumedTokens: initialBudgetSnapshot.lifetimeConsumedTokens,
            lifetimeCostUsd: initialBudgetSnapshot.lifetimeCostUsd,
          },
        }
      ).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDatabase();
  });

  it('admin creates user, enforces RBAC, handles concurrent MongoDB reservations, and suspends user', async () => {
    const memberEmail = `e2e.member.${suffix}@reachus.local`;
    const createRes = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        fullName: 'E2E Test Member',
        email: memberEmail,
        password: 'E2eMemberPass123!',
        role: ROLES.MEMBER,
        allocatedTokens: 1_500,
      }),
    });
    const createBody = await createRes.json();
    assert.equal(createRes.status, 201);
    const memberId = createBody.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(memberId));

    // Member login & RBAC verification
    const memberLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: memberEmail,
        password: 'E2eMemberPass123!',
      }),
    });
    const memberLoginBody = await memberLoginRes.json();
    assert.equal(memberLoginRes.status, 200);
    const memberToken = memberLoginBody.data.accessToken;

    const forbiddenAdminRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    assert.equal(forbiddenAdminRes.status, 403);

    // Concurrent MongoDB ACID reservation test using stubbed Anthropic response
    let callCount = 0;
    const stubClient = {
      isConfigured: () => true,
      sendMessage: async () => {
        callCount += 1;
        await new Promise((r) => setTimeout(r, 50));
        return {
          content: 'MongoDB transaction reply',
          requestedModel: 'claude-3-5-haiku-20241022',
          resolvedModel: 'claude-3-5-haiku-20241022',
          inputTokens: 40,
          outputTokens: 60,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          stopReason: 'end_turn',
          providerRequestId: `msg_e2e_${callCount}_${suffix}`,
        };
      },
    };

    const outcomes = await Promise.allSettled(
      Array.from({ length: 4 }, (_, i) =>
        sendChatMessage(
          {
            userId: memberId,
            prompt: `Concurrent MongoDB check ${i}`,
            model: 'claude-3-5-haiku-20241022',
          },
          { claudeClient: stubClient }
        )
      )
    );

    const wins = outcomes.filter((o) => o.status === 'fulfilled');
    const losses = outcomes.filter((o) => o.status === 'rejected');
    assert.equal(
      wins.length,
      1,
      `Expected 1 winner, got ${wins.length}. Rejection reasons: ${losses
        .map((l) => `${l.reason?.code || ''}:${l.reason?.message}`)
        .join(' | ')}`
    );
    assert.equal(losses.length, 3);
    assert.equal(callCount, 1);

    const convId = wins[0].value.conversationId;
    const bootstrapRes = await fetch(`${baseUrl}/api/chat/bootstrap`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    const bootstrapBody = await bootstrapRes.json();
    assert.equal(bootstrapRes.status, 200);
    assert.ok(bootstrapBody.data.conversations.some((c) => c.id === convId));

    // Admin overview & reset-usage check
    const overviewRes = await fetch(`${baseUrl}/api/admin/overview?range=30d`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(overviewRes.status, 200);

    const resetRes = await fetch(`${baseUrl}/api/admin/users/${memberId}/reset-usage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: 'E2E test reset' }),
    });
    const resetBody = await resetRes.json();
    assert.equal(resetRes.status, 200);
    assert.equal(resetBody.data.user.allocation.usedTokens, 0);
    assert.equal(resetBody.data.user.allocation.lifetimeUsedTokens, 100);

    // Admin suspends user -> member token immediately blocked
    const suspendRes = await fetch(`${baseUrl}/api/admin/users/${memberId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: USER_STATUSES.SUSPENDED }),
    });
    assert.equal(suspendRes.status, 200);

    const blockedRes = await fetch(`${baseUrl}/api/chat/bootstrap`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    assert.equal(blockedRes.status, 403);
  });
});
