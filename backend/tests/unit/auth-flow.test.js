import { after, before, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { createApp } from '../../src/app.js';
import { ROLES } from '../../src/constants/enums.js';
import { TokenAllocation } from '../../src/models/TokenAllocation.js';
import { User } from '../../src/models/User.js';
import { seedDatabase } from '../../src/scripts/seed.js';

function createQueryStub(result) {
  return {
    select() {
      return this;
    },
    lean: async () => result,
  };
}

describe('Unit Tests — Authentication HTTP Flow & Token Revocation (Mocked MongoDB)', () => {
  let server;
  let baseUrl;
  let memberDoc;
  let allocationDoc;

  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    mock.restoreAll();
    const userId = new mongoose.Types.ObjectId();
    const passwordHash = await bcrypt.hash('MemberPass123!', 10);

    memberDoc = {
      _id: userId,
      email: 'member@reachus.local',
      username: 'member1',
      fullName: 'Test Member',
      passwordHash,
      role: ROLES.MEMBER,
      isActive: true,
      tokenVersion: 0,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    allocationDoc = {
      userId,
      allocatedTokens: 100_000,
      usedTokens: 20_000,
      reservedTokens: 0,
      lifetimeUsedTokens: 20_000,
      lifetimeInputTokens: 8_000,
      lifetimeOutputTokens: 12_000,
      lifetimeCostUsd: mongoose.Types.Decimal128.fromString('0.204000'),
      lastResetAt: null,
      updatedAt: new Date(),
    };

    mock.method(User, 'findOne', (query) => {
      const orClauses = query?.$or || [];
      const matched = orClauses.some(
        (clause) => clause.email === memberDoc.email || clause.username === memberDoc.username
      );
      return createQueryStub(matched ? { ...memberDoc } : null);
    });

    mock.method(User, 'findById', (id) => {
      const matched = String(id) === String(memberDoc._id);
      return createQueryStub(matched ? { ...memberDoc } : null);
    });

    mock.method(User, 'updateOne', async (_filter, update) => {
      if (update?.$set?.lastLoginAt) {
        memberDoc.lastLoginAt = update.$set.lastLoginAt;
      }
      return { modifiedCount: 1 };
    });

    mock.method(User, 'findByIdAndUpdate', (id, update) => {
      if (String(id) !== String(memberDoc._id)) {
        return createQueryStub(null);
      }
      if (update?.$set?.passwordHash) {
        memberDoc.passwordHash = update.$set.passwordHash;
      }
      if (update?.$inc?.tokenVersion) {
        memberDoc.tokenVersion += update.$inc.tokenVersion;
      }
      return createQueryStub({ ...memberDoc });
    });

    mock.method(TokenAllocation, 'findOne', (query) => {
      const matched = String(query?.userId) === String(memberDoc._id);
      return createQueryStub(matched ? { ...allocationDoc } : null);
    });
  });

  after(async () => {
    mock.restoreAll();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('GET /api/auth/config exposes registration posture and POST /api/auth/register returns 404 when disabled', async () => {
    const cfgRes = await fetch(`${baseUrl}/api/auth/config`);
    const cfgBody = await cfgRes.json();
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgBody.data.allowPublicRegistration, false);

    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'new@example.com', password: 'Password123!' }),
    });
    assert.equal(res.status, 404);
  });

  it('logs in via email or username, fetches /api/auth/me, and rotates tokenVersion on password change', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'member1', password: 'MemberPass123!' }),
    });
    const loginBody = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assert.equal(loginBody.data.tokenType, 'Bearer');
    assert.equal('passwordHash' in loginBody.data.user, false);
    assert.equal(loginBody.data.user.allocation.remainingTokens, 80_000);

    const token1 = loginBody.data.accessToken;
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(meRes.status, 200);

    const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token1}`,
      },
      body: JSON.stringify({
        currentPassword: 'MemberPass123!',
        newPassword: 'UpdatedPassword456!',
      }),
    });
    const changeBody = await changeRes.json();
    assert.equal(changeRes.status, 200);
    const token2 = changeBody.data.accessToken;

    const revokedRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(revokedRes.status, 401);

    const validRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.equal(validRes.status, 200);
  });

  it('blocks deactivated users on both login and existing Bearer tokens', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'member@reachus.local', password: 'MemberPass123!' }),
    });
    const { data } = await loginRes.json();

    memberDoc.isActive = false;

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${data.accessToken}` },
    });
    assert.equal(meRes.status, 403);

    const blockedLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'member@reachus.local', password: 'MemberPass123!' }),
    });
    assert.equal(blockedLoginRes.status, 403);
  });

  it('blocks suspended users on both login and existing Bearer tokens', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'member@reachus.local', password: 'MemberPass123!' }),
    });
    const { data } = await loginRes.json();

    memberDoc.status = 'SUSPENDED';

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${data.accessToken}` },
    });
    assert.equal(meRes.status, 403);
    const meErr = await meRes.json();
    assert.equal(meErr.error.code, 'ACCOUNT_SUSPENDED');
  });

  it('seedDatabase creates initial admin and global budget idempotently and validates allocation bounds', async () => {
    const state = {
      users: [],
      allocations: [],
      budgets: [],
      histories: [],
      audits: [],
    };

    const withSession = (val) => ({ session: async () => val });
    const fakeModels = {
      GLOBAL_BUDGET_ID: 'GLOBAL_BUDGET',
      User: {
        createIndexes: async () => {},
        findOne: (q) =>
          withSession(
            state.users.find((u) => q.$or.some((c) => c.email === u.email || c.username === u.username)) || null
          ),
        create: async ([doc]) => {
          const created = { _id: new mongoose.Types.ObjectId(), ...doc };
          state.users.push(created);
          return [created];
        },
      },
      TokenAllocation: {
        createIndexes: async () => {},
        findOne: (q) => withSession(state.allocations.find((a) => String(a.userId) === String(q.userId)) || null),
        create: async ([doc]) => {
          state.allocations.push(doc);
          return [doc];
        },
      },
      GlobalBudget: {
        createIndexes: async () => {},
        findById: (id) => withSession(state.budgets.find((b) => b._id === id) || null),
        create: async ([doc]) => {
          state.budgets.push(doc);
          return [doc];
        },
      },
      Conversation: { createIndexes: async () => {} },
      Message: { createIndexes: async () => {} },
      TokenUsageTransaction: { createIndexes: async () => {} },
      TokenAllocationHistory: {
        createIndexes: async () => {},
        create: async ([doc]) => {
          state.histories.push(doc);
          return [doc];
        },
      },
      AdminAuditLog: {
        createIndexes: async () => {},
        create: async ([doc]) => {
          state.audits.push(doc);
          return [doc];
        },
      },
    };

    const fakeMongoose = {
      startSession: async () => ({
        withTransaction: async (fn) => fn(),
        endSession: async () => {},
      }),
    };

    const seedEnv = {
      SEED_ADMIN_EMAIL: 'admin@reachus.local',
      SEED_ADMIN_USERNAME: 'admin',
      SEED_ADMIN_FULL_NAME: 'Admin',
      SEED_ADMIN_PASSWORD: 'SeedPassword123!',
      SEED_ADMIN_ALLOCATED_TOKENS: 1_000_000,
      INITIAL_GLOBAL_TOKEN_BUDGET: 10_000_000,
      BCRYPT_ROUNDS: 10,
    };

    const first = await seedDatabase({ env: seedEnv, models: fakeModels, mongooseInstance: fakeMongoose });
    assert.equal(first.adminCreated, true);
    assert.equal(first.budgetCreated, true);
    assert.equal(state.users.length, 1);
    assert.equal(state.allocations.length, 1);
    assert.equal(state.budgets.length, 1);
    assert.equal(state.histories.length, 2);
    assert.equal(state.audits.length, 1);

    const second = await seedDatabase({ env: seedEnv, models: fakeModels, mongooseInstance: fakeMongoose });
    assert.equal(second.adminCreated, false);
    assert.equal(second.budgetCreated, false);
    assert.equal(state.users.length, 1);

    await assert.rejects(
      () =>
        seedDatabase({
          env: { ...seedEnv, SEED_ADMIN_ALLOCATED_TOKENS: 20_000_000 },
          models: fakeModels,
          mongooseInstance: fakeMongoose,
        }),
      /cannot exceed INITIAL_GLOBAL_TOKEN_BUDGET/
    );
  });
});
