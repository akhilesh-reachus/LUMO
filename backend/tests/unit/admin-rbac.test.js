import { after, before, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { ERROR_CODES } from '../../src/constants/errors.js';
import { ROLES, TRANSACTION_STATUSES, USER_STATUSES } from '../../src/constants/enums.js';
import { GLOBAL_BUDGET_ID } from '../../src/models/GlobalBudget.js';
import { User } from '../../src/models/User.js';
import {
  createUserByAdmin,
  getAdminOverview,
  resetPlatformData,
  resetUserUsageByAdmin,
  rolloverBillingPeriod,
  updatePlatformBudget,
  updateUserByAdmin,
} from '../../src/services/admin.service.js';
import { toUsdNumber } from '../../src/utils/serialize.js';
import { createInMemoryDeps } from './helpers/inMemoryStore.js';

function createQueryStub(result) {
  return {
    select() {
      return this;
    },
    lean: async () => result,
  };
}

describe('Unit Tests — Admin RBAC, User Provisioning, Billing Period Rollover & Reset', () => {
  let server;
  let baseUrl;
  let memberUser;
  let adminUser;

  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    mock.restoreAll();
    memberUser = {
      _id: new mongoose.Types.ObjectId(),
      email: 'member@reachus.local',
      username: 'member1',
      fullName: 'Standard Member',
      role: ROLES.MEMBER,
      status: USER_STATUSES.ACTIVE,
      isActive: true,
      apiAccessEnabled: true,
      tokenVersion: 0,
    };
    adminUser = {
      _id: new mongoose.Types.ObjectId(),
      email: 'admin@reachus.local',
      username: 'admin',
      fullName: 'Admin User',
      role: ROLES.ADMIN,
      status: USER_STATUSES.ACTIVE,
      isActive: true,
      apiAccessEnabled: true,
      tokenVersion: 0,
    };

    mock.method(User, 'findById', (id) => {
      if (String(id) === String(memberUser._id)) return createQueryStub(memberUser);
      if (String(id) === String(adminUser._id)) return createQueryStub(adminUser);
      return createQueryStub(null);
    });
  });

  after(async () => {
    mock.restoreAll();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('rejects unauthenticated and non-ADMIN requests on every /api/admin route', async () => {
    const memberToken = jwt.sign(
      { sub: String(memberUser._id), role: ROLES.MEMBER, tv: 0 },
      env.JWT_SECRET,
      { expiresIn: '1h', algorithm: 'HS256' }
    );

    const fakeId = new mongoose.Types.ObjectId();
    const endpoints = [
      ['GET', '/api/admin/overview'],
      ['GET', '/api/admin/users'],
      ['POST', '/api/admin/users'],
      ['GET', `/api/admin/users/${fakeId}`],
      ['PATCH', `/api/admin/users/${fakeId}`],
      ['POST', `/api/admin/users/${fakeId}/reset-usage`],
      ['POST', '/api/admin/limits/bulk'],
      ['PATCH', '/api/admin/platform-budget'],
      ['POST', '/api/admin/billing-period/rollover'],
      ['GET', `/api/admin/users/${fakeId}/conversations`],
      ['GET', `/api/admin/conversations/${fakeId}`],
      ['GET', '/api/admin/notifications'],
      ['POST', '/api/admin/notifications/mark-all-read'],
      ['PATCH', `/api/admin/notifications/${fakeId}`],
      ['GET', '/api/admin/audit-log'],
      ['POST', '/api/admin/reset-platform-data'],
    ];

    for (const [method, path] of endpoints) {
      const noAuth = await fetch(`${baseUrl}${path}`, { method });
      assert.equal(noAuth.status, 401, `${method} ${path} should require auth`);

      const asMember = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${memberToken}`,
          'Content-Type': 'application/json',
        },
        body: method === 'GET' ? undefined : JSON.stringify({}),
      });
      assert.equal(asMember.status, 403, `${method} ${path} should forbid MEMBER`);
    }
  });

  it('creates MEMBER and ADMIN users, prevents self-lockout, and enforces rollover rules', async () => {
    const deps = createInMemoryDeps();
    const adminId = new mongoose.Types.ObjectId();
    deps.state.users.push({
      _id: adminId,
      email: 'admin@reachus.local',
      username: 'admin',
      fullName: 'Root Admin',
      passwordHash: await bcrypt.hash('StrongPass123!', 10),
      role: ROLES.ADMIN,
      status: USER_STATUSES.ACTIVE,
      isActive: true,
      apiAccessEnabled: true,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    deps.state.allocations.push({
      _id: new mongoose.Types.ObjectId(),
      userId: adminId,
      allocatedTokens: 500_000,
      usedTokens: 0,
      usedInputTokens: 0,
      usedOutputTokens: 0,
      usedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
      reservedTokens: 0,
      billingPeriod: '2026-12',
      limitEnabled: true,
      lifetimeUsedTokens: 0,
      lifetimeInputTokens: 0,
      lifetimeOutputTokens: 0,
      lifetimeCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
    });
    deps.state.budgets.push({
      _id: GLOBAL_BUDGET_ID,
      monthlyBudgetUsd: mongoose.Types.Decimal128.fromString('200.000000'),
      totalBudgetTokens: 5_000_000,
      consumedTokens: 12_000,
      inputTokens: 5_000,
      outputTokens: 7_000,
      reservedTokens: 0,
      totalCostUsd: mongoose.Types.Decimal128.fromString('4.250000'),
      reservedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
      lifetimeConsumedTokens: 12_000,
      lifetimeCostUsd: mongoose.Types.Decimal128.fromString('4.250000'),
      defaultUserAllowance: 100_000,
      maxIndividualAllowance: 250_000,
      globalApiEnabled: true,
      billingPeriod: '2026-12',
      periodStartedAt: new Date(),
      alertThresholds: [50, 75, 90, 100],
    });

    const createdMember = await createUserByAdmin(
      {
        adminId,
        adminName: 'Root Admin',
        fullName: 'Alice Engineer',
        email: 'alice@reachus.local',
        password: 'AliceStrongPass123!',
        role: ROLES.MEMBER,
        allocatedTokens: 75_000,
      },
      deps
    );
    assert.equal(createdMember.role, ROLES.MEMBER);
    assert.equal(createdMember.allocation.allocatedTokens, 75_000);

    // Self-suspension blocked
    await assert.rejects(
      () =>
        updateUserByAdmin(
          {
            adminId,
            adminName: 'Root Admin',
            targetUserId: adminId,
            status: USER_STATUSES.SUSPENDED,
          },
          deps
        ),
      /cannot suspend or deactivate your own/
    );

    // Give Alice some usage, then reset Alice's usage -> lifetime and global spend preserved
    const aliceAlloc = deps.state.allocations.find(
      (a) => String(a.userId) === String(createdMember.id)
    );
    aliceAlloc.usedTokens = 12_000;
    aliceAlloc.lifetimeUsedTokens = 12_000;
    aliceAlloc.usedCostUsd = mongoose.Types.Decimal128.fromString('4.250000');
    aliceAlloc.lifetimeCostUsd = mongoose.Types.Decimal128.fromString('4.250000');

    const afterReset = await resetUserUsageByAdmin(
      { adminId, adminName: 'Root Admin', targetUserId: createdMember.id },
      deps
    );
    assert.equal(afterReset.user.allocation.usedTokens, 0);
    assert.equal(afterReset.user.allocation.lifetimeUsedTokens, 12_000);
    assert.equal(toUsdNumber(deps.state.budgets[0].totalCostUsd), 4.25);

    // Overview analytics returns consistent model breakdown, timeSeries, and speedometer
    deps.state.transactions.push({
      _id: new mongoose.Types.ObjectId(),
      userId: createdMember.id,
      model: 'claude-sonnet-4-20250514',
      billingPeriod: '2026-12',
      status: TRANSACTION_STATUSES.SETTLED,
      actualInputTokens: 5_000,
      actualOutputTokens: 7_000,
      cacheCreationTokens: 0,
      cacheReadTokens: 0,
      actualTotalTokens: 12_000,
      estimatedCostUsd: mongoose.Types.Decimal128.fromString('4.250000'),
      archivedAt: null,
      createdAt: new Date(),
    });
    const overview = await getAdminOverview('30d', { ...deps, claudeConfigured: true });
    assert.equal(overview.claudeConfigured, true);
    assert.equal(overview.speedometer.usedTokens, 12_000);
    assert.equal(overview.budget.actualSpendUsd, 4.25);
    assert.equal(overview.modelBreakdown.length, 1);
    assert.equal(overview.modelBreakdown[0].modelId, 'claude-sonnet-4-20250514');
    assert.ok(overview.timeSeries.length >= 1);

    // Changing billingPeriod silently without rolloverConfirmed is blocked
    await assert.rejects(
      () =>
        updatePlatformBudget(
          {
            adminId,
            adminName: 'Root Admin',
            billingPeriod: '2027-01',
          },
          deps
        ),
      /rollover/
    );

    // Explicit rollover archives old period & resets current period while preserving lifetime
    const rolled = await rolloverBillingPeriod(
      {
        adminId,
        adminName: 'Root Admin',
        nextBillingPeriod: '2027-01',
        reason: 'January cycle start',
      },
      deps
    );
    assert.equal(rolled.budget.billingPeriod, '2027-01');
    assert.equal(rolled.budget.actualSpendUsd, 0);
    assert.equal(rolled.budget.consumedTokens, 0);
    assert.equal(rolled.budget.lifetimeCostUsd, 4.25);
    assert.equal(rolled.snapshot.billingPeriod, '2026-12');
    assert.equal(rolled.snapshot.totalCostUsd, 4.25);

    // Reset platform data archives billed transactions and removes non-admin users
    await resetPlatformData(
      { adminId, adminName: 'Root Admin', confirmation: 'RESET_PLATFORM_DATA' },
      deps
    );
    assert.equal(deps.state.users.length, 1);
    assert.equal(String(deps.state.users[0]._id), String(adminId));
    assert.ok(deps.state.transactions[0].archivedAt instanceof Date);
  });
});
