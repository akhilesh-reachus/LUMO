import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { CLAUDE_MODEL_CATALOG, calculateCostBreakdown } from '../config/pricing.js';
import {
  ALLOCATION_ACTIONS,
  ALLOCATION_SCOPES,
  MESSAGE_ROLES,
  MESSAGE_STATUSES,
  NOTIFICATION_SEVERITIES,
  ROLES,
  TRANSACTION_STATUSES,
  USER_STATUSES,
} from '../constants/enums.js';
import { AppError, ERROR_CODES } from '../constants/errors.js';
import { AdminAuditLog } from '../models/AdminAuditLog.js';
import { BillingCycleSnapshot } from '../models/BillingCycleSnapshot.js';
import { Conversation } from '../models/Conversation.js';
import { GLOBAL_BUDGET_ID, GlobalBudget } from '../models/GlobalBudget.js';
import { Message } from '../models/Message.js';
import { Notification } from '../models/Notification.js';
import { TokenAllocation } from '../models/TokenAllocation.js';
import { TokenAllocationHistory } from '../models/TokenAllocationHistory.js';
import { TokenUsageTransaction } from '../models/TokenUsageTransaction.js';
import { User } from '../models/User.js';
import {
  serializeAuditLog,
  serializeBillingSnapshot,
  serializeGlobalBudget,
  serializeMessage,
  serializeNotification,
  serializeUser,
  toTokenNumber,
  toUsdNumber,
} from '../utils/serialize.js';
import { resolveUniqueUsername } from './auth.service.js';
import { sweepExpiredReservations } from './chat.service.js';

function getStartDateForRange(range, budget) {
  const now = new Date();
  if (range === 'today') {
    return {
      startDate: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
      bucketMode: 'hour',
    };
  }
  if (range === '7d') {
    const d = new Date(now.getTime() - 6 * 86_400_000);
    d.setHours(0, 0, 0, 0);
    return { startDate: d, bucketMode: 'day' };
  }
  if (range === '30d') {
    const d = new Date(now.getTime() - 29 * 86_400_000);
    d.setHours(0, 0, 0, 0);
    return { startDate: d, bucketMode: 'day' };
  }
  const cycleStart = budget?.periodStartedAt
    ? new Date(budget.periodStartedAt)
    : new Date(now.getFullYear(), now.getMonth(), 1);
  cycleStart.setHours(0, 0, 0, 0);
  return { startDate: cycleStart, bucketMode: 'day' };
}

function buildTimeSeriesFromTransactions(transactions, range, budget) {
  const now = new Date();
  const { startDate, bucketMode } = getStartDateForRange(range, budget);
  const monthlyBudgetUsd = toUsdNumber(budget?.monthlyBudgetUsd);
  const buckets = new Map();

  if (bucketMode === 'hour') {
    for (const h of [0, 4, 8, 12, 16, 20]) {
      const key = String(h).padStart(2, '0');
      buckets.set(key, {
        label: `${key}:00`,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        costUsd: 0,
      });
    }
    for (const tx of transactions) {
      const ts = new Date(tx.createdAt);
      if (ts < startDate) continue;
      const slot = Math.floor(ts.getHours() / 4) * 4;
      const key = String(slot).padStart(2, '0');
      const b = buckets.get(key);
      if (b) {
        b.inputTokens += toTokenNumber(tx.actualInputTokens);
        b.outputTokens += toTokenNumber(tx.actualOutputTokens);
        b.totalTokens += toTokenNumber(tx.actualTotalTokens);
        b.costUsd = Number((b.costUsd + toUsdNumber(tx.estimatedCostUsd)).toFixed(6));
      }
    }
  } else {
    const dayCount = Math.max(
      1,
      Math.min(31, Math.ceil((now.getTime() - startDate.getTime()) / 86_400_000) + 1)
    );
    for (let i = 0; i < dayCount; i++) {
      const d = new Date(startDate.getTime() + i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      buckets.set(key, {
        label,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        costUsd: 0,
      });
    }
    for (const tx of transactions) {
      const ts = new Date(tx.createdAt);
      if (ts < startDate) continue;
      const key = ts.toISOString().slice(0, 10);
      const b = buckets.get(key);
      if (b) {
        b.inputTokens += toTokenNumber(tx.actualInputTokens);
        b.outputTokens += toTokenNumber(tx.actualOutputTokens);
        b.totalTokens += toTokenNumber(tx.actualTotalTokens);
        b.costUsd = Number((b.costUsd + toUsdNumber(tx.estimatedCostUsd)).toFixed(6));
      }
    }
  }

  let runningCost = 0;
  return Array.from(buckets.values()).map((b) => {
    runningCost = Number((runningCost + b.costUsd).toFixed(6));
    return {
      ...b,
      remainingBudgetUsd: Math.max(0, Number((monthlyBudgetUsd - runningCost).toFixed(2))),
    };
  });
}

export async function listEnrichedUsers({
  UserModel = User,
  TokenAllocationModel = TokenAllocation,
  ConversationModel = Conversation,
  MessageModel = Message,
} = {}) {
  const [users, allocations, convCounts, msgCounts] = await Promise.all([
    UserModel.find({}).sort({ createdAt: -1 }).lean(),
    TokenAllocationModel.find({}).lean(),
    ConversationModel.aggregate([
      { $match: { deletedByUserAt: null } },
      { $group: { _id: '$userId', count: { $sum: 1 } } },
    ]),
    MessageModel.aggregate([
      { $match: { status: MESSAGE_STATUSES.COMPLETED } },
      { $group: { _id: '$userId', count: { $sum: 1 } } },
    ]),
  ]);

  const allocMap = new Map(allocations.map((a) => [String(a.userId), a]));
  const convMap = new Map(convCounts.map((c) => [String(c._id), c.count]));
  const msgMap = new Map(msgCounts.map((m) => [String(m._id), m.count]));

  const enriched = users.map((u) => {
    const id = String(u._id);
    return serializeUser({
      ...u,
      tokenAllocation: allocMap.get(id) ?? null,
      conversationCount: convMap.get(id) ?? 0,
      messageCount: msgMap.get(id) ?? 0,
    });
  });

  return enriched.sort(
    (a, b) => (b.allocation?.usedTokens ?? 0) - (a.allocation?.usedTokens ?? 0)
  );
}

export async function getAdminOverview(
  range = '30d',
  deps = {}
) {
  const {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    GlobalBudgetModel = GlobalBudget,
    ConversationModel = Conversation,
    MessageModel = Message,
    TokenUsageTransactionModel = TokenUsageTransaction,
    BillingCycleSnapshotModel = BillingCycleSnapshot,
    claudeConfigured = false,
  } = deps;

  const [users, budgetDoc, snapshots] = await Promise.all([
    listEnrichedUsers({
      UserModel,
      TokenAllocationModel,
      ConversationModel,
      MessageModel,
    }),
    GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).lean(),
    BillingCycleSnapshotModel.find({}).sort({ createdAt: -1 }).limit(12).lean(),
  ]);

  if (!budgetDoc) {
    throw new AppError('Global platform budget is not initialized. Run seed script.', {
      statusCode: 503,
      code: ERROR_CODES.INTERNAL_ERROR,
    });
  }

  const periodTxs = await TokenUsageTransactionModel.find({
    billingPeriod: budgetDoc.billingPeriod,
    status: TRANSACTION_STATUSES.SETTLED,
    archivedAt: null,
  })
    .sort({ createdAt: 1 })
    .lean();

  const stats = users.reduce(
    (acc, u) => {
      acc.totalUsers += 1;
      if (u.status === USER_STATUSES.ACTIVE) acc.activeUsers += 1;
      acc.totalConversations += u.conversationCount ?? 0;
      acc.totalMessages += u.messageCount ?? 0;
      const alloc = u.allocation;
      acc.combinedUserAllocations += alloc?.allocatedTokens ?? 0;
      const pct = alloc?.usagePercentage ?? 0;
      if (pct >= 75 && pct < 100) acc.usersApproachingLimit += 1;
      if (pct >= 100) acc.usersExceededLimit += 1;
      return acc;
    },
    {
      totalUsers: 0,
      activeUsers: 0,
      totalConversations: 0,
      totalMessages: 0,
      totalInputTokens: toTokenNumber(budgetDoc.inputTokens),
      totalOutputTokens: toTokenNumber(budgetDoc.outputTokens),
      totalTokensConsumed: toTokenNumber(budgetDoc.consumedTokens),
      combinedUserAllocations: 0,
      usersApproachingLimit: 0,
      usersExceededLimit: 0,
    }
  );

  const allocatedPlatformTokens = toTokenNumber(budgetDoc.totalBudgetTokens);
  const usedPlatformTokens = toTokenNumber(budgetDoc.consumedTokens);
  const remainingPlatformTokens = Math.max(
    0,
    allocatedPlatformTokens - usedPlatformTokens - toTokenNumber(budgetDoc.reservedTokens)
  );
  const platformTokenUsagePct =
    allocatedPlatformTokens > 0
      ? Math.min(100, Number(((usedPlatformTokens / allocatedPlatformTokens) * 100).toFixed(1)))
      : usedPlatformTokens > 0
      ? 100
      : 0;

  // Model breakdown from settled period transactions
  const modelMap = new Map();
  for (const tx of periodTxs) {
    const modelId = tx.model;
    if (!modelMap.has(modelId)) {
      modelMap.set(modelId, {
        modelId,
        inputTokens: 0,
        outputTokens: 0,
        cacheCreationTokens: 0,
        cacheReadTokens: 0,
        totalCostUsd: 0,
        messageCount: 0,
      });
    }
    const entry = modelMap.get(modelId);
    entry.inputTokens += toTokenNumber(tx.actualInputTokens);
    entry.outputTokens += toTokenNumber(tx.actualOutputTokens);
    entry.cacheCreationTokens += toTokenNumber(tx.cacheCreationTokens);
    entry.cacheReadTokens += toTokenNumber(tx.cacheReadTokens);
    entry.totalCostUsd = Number((entry.totalCostUsd + toUsdNumber(tx.estimatedCostUsd)).toFixed(6));
    entry.messageCount += 1;
  }

  const catalogMap = new Map(CLAUDE_MODEL_CATALOG.map((m) => [m.id, m]));
  const modelBreakdown = Array.from(modelMap.values())
    .map((m) => {
      const meta = catalogMap.get(m.modelId);
      const breakdown = calculateCostBreakdown(
        m.modelId,
        {
          inputTokens: m.inputTokens,
          outputTokens: m.outputTokens,
          cacheCreationTokens: m.cacheCreationTokens,
          cacheReadTokens: m.cacheReadTokens,
        },
        { allowUnknownForHistorical: true }
      );
      return {
        modelId: m.modelId,
        label: meta?.label || m.modelId,
        inputTokens: m.inputTokens,
        outputTokens: m.outputTokens,
        totalTokens: m.inputTokens + m.outputTokens,
        inputCostUsd: breakdown.inputCostUsd,
        outputCostUsd: breakdown.outputCostUsd,
        totalCostUsd: m.totalCostUsd,
        messageCount: m.messageCount,
      };
    })
    .sort((a, b) => b.totalCostUsd - a.totalCostUsd);

  const totalInputCostUsd = Number(
    modelBreakdown.reduce((sum, m) => sum + m.inputCostUsd, 0).toFixed(4)
  );
  const totalOutputCostUsd = Number(
    modelBreakdown.reduce((sum, m) => sum + m.outputCostUsd, 0).toFixed(4)
  );

  const serializedBudget = serializeGlobalBudget(budgetDoc);

  return {
    claudeConfigured: Boolean(claudeConfigured),
    stats,
    speedometer: {
      usedTokens: usedPlatformTokens,
      allocatedTokens: allocatedPlatformTokens,
      remainingTokens: remainingPlatformTokens,
      usagePercentage: platformTokenUsagePct,
    },
    budget: {
      ...serializedBudget,
      inputCostUsd: totalInputCostUsd,
      outputCostUsd: totalOutputCostUsd,
      overAllocatedCapacity: stats.combinedUserAllocations > allocatedPlatformTokens,
      combinedUserAllocations: stats.combinedUserAllocations,
    },
    timeSeries: buildTimeSeriesFromTransactions(periodTxs, range, budgetDoc),
    modelBreakdown,
    recentBillingCycles: snapshots.map(serializeBillingSnapshot),
    activity: {
      mostActive: [...users]
        .sort(
          (a, b) =>
            new Date(b.lastActiveAt || 0).getTime() - new Date(a.lastActiveAt || 0).getTime()
        )
        .slice(0, 5),
      highestConsumers: [...users]
        .sort((a, b) => (b.allocation?.usedTokens ?? 0) - (a.allocation?.usedTokens ?? 0))
        .slice(0, 5),
      recentlyRegistered: [...users]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 5),
      approachingLimit: users
        .filter((u) => {
          const pct = u.allocation?.usagePercentage ?? 0;
          return pct >= 75 && pct < 100;
        })
        .sort(
          (a, b) => (b.allocation?.usagePercentage ?? 0) - (a.allocation?.usagePercentage ?? 0)
        ),
      exceedingLimit: users
        .filter((u) => (u.allocation?.usagePercentage ?? 0) >= 100)
        .sort((a, b) => (b.allocation?.usedTokens ?? 0) - (a.allocation?.usedTokens ?? 0)),
    },
  };
}

export async function createUserByAdmin(
  {
    adminId,
    adminName,
    fullName,
    email,
    username,
    password,
    role = ROLES.MEMBER,
    allocatedTokens,
    apiAccessEnabled = true,
    adminNotes = 'Provisioned by administrator.',
  },
  deps = {}
) {
  const {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    GlobalBudgetModel = GlobalBudget,
    TokenAllocationHistoryModel = TokenAllocationHistory,
    AdminAuditLogModel = AdminAuditLog,
    mongooseInstance = mongoose,
  } = deps;

  const normalizedEmail = email.trim().toLowerCase();
  const resolvedUsername = await resolveUniqueUsername(normalizedEmail, username, UserModel);

  const duplicate = await UserModel.findOne({
    $or: [{ email: normalizedEmail }, { username: resolvedUsername }],
  }).lean();
  if (duplicate) {
    throw new AppError('An account with that email or username already exists', {
      statusCode: 409,
      code: ERROR_CODES.CONFLICT,
    });
  }

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);

  let createdUserId;
  const session = await mongooseInstance.startSession();
  try {
    await session.withTransaction(async () => {
      const budget = await GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).session(session).lean();
      const limitVal =
        typeof allocatedTokens === 'number'
          ? Math.max(0, Math.round(allocatedTokens))
          : budget?.defaultUserAllowance ?? env.DEFAULT_USER_ALLOCATION_TOKENS;
      const billingPeriod = budget?.billingPeriod ?? new Date().toISOString().slice(0, 7);
      const alertThresholds = budget?.alertThresholds ?? [50, 75, 90, 100];
      const now = new Date();

      const [userDoc] = await UserModel.create(
        [
          {
            email: normalizedEmail,
            username: resolvedUsername,
            fullName: fullName.trim(),
            passwordHash,
            role: role === ROLES.ADMIN ? ROLES.ADMIN : ROLES.MEMBER,
            status: USER_STATUSES.ACTIVE,
            isActive: true,
            apiAccessEnabled: Boolean(apiAccessEnabled),
            adminNotes: adminNotes.trim(),
            createdById: adminId,
            lastActiveAt: now,
          },
        ],
        { session }
      );
      createdUserId = userDoc._id;

      await TokenAllocationModel.create(
        [
          {
            userId: userDoc._id,
            allocatedTokens: limitVal,
            billingPeriod,
            warningThresholds: alertThresholds,
            updatedById: adminId,
          },
        ],
        { session }
      );

      await TokenAllocationHistoryModel.create(
        [
          {
            targetUserId: userDoc._id,
            performedById: adminId,
            scope: ALLOCATION_SCOPES.USER,
            action: ALLOCATION_ACTIONS.ASSIGN,
            previousAllocatedTokens: 0,
            newAllocatedTokens: limitVal,
            previousUsedTokens: 0,
            newUsedTokens: 0,
            deltaTokens: limitVal,
            reason: 'Initial allocation created during admin user provisioning',
          },
        ],
        { session }
      );

      await AdminAuditLogModel.create(
        [
          {
            adminId,
            adminName,
            targetUserId: userDoc._id,
            targetUserName: userDoc.fullName,
            action: 'CREATE_USER',
            resourceType: 'USER',
            resourceId: String(userDoc._id),
            previousValue: '(none)',
            newValue: `${normalizedEmail} (${userDoc.role}, ${limitVal.toLocaleString()} tok)`,
            details: `Created ${userDoc.role} account for ${userDoc.fullName}.`,
          },
        ],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  const all = await listEnrichedUsers(deps);
  return all.find((u) => u.id === String(createdUserId));
}

export async function getUserProfileForAdmin(targetUserId, deps = {}) {
  const { AdminAuditLogModel = AdminAuditLog } = deps;
  const all = await listEnrichedUsers(deps);
  const user = all.find((u) => u.id === String(targetUserId));
  if (!user) {
    throw new AppError('User not found', { statusCode: 404, code: ERROR_CODES.NOT_FOUND });
  }

  const auditRows = await AdminAuditLogModel.find({ targetUserId })
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('adminId', 'fullName')
    .populate('targetUserId', 'fullName')
    .lean();

  return {
    user,
    auditLog: auditRows.map(serializeAuditLog),
  };
}

export async function updateUserByAdmin(
  {
    adminId,
    adminName,
    targetUserId,
    allocatedTokens,
    status,
    apiAccessEnabled,
    adminNotes,
    role,
  },
  deps = {}
) {
  const {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    TokenAllocationHistoryModel = TokenAllocationHistory,
    AdminAuditLogModel = AdminAuditLog,
    mongooseInstance = mongoose,
  } = deps;

  if (String(adminId) === String(targetUserId)) {
    if (status && status !== USER_STATUSES.ACTIVE) {
      throw new AppError('You cannot suspend or deactivate your own administrator account', {
        statusCode: 400,
        code: ERROR_CODES.VALIDATION_ERROR,
      });
    }
    if (role && role !== ROLES.ADMIN) {
      throw new AppError('You cannot demote your own administrator role', {
        statusCode: 400,
        code: ERROR_CODES.VALIDATION_ERROR,
      });
    }
    if (apiAccessEnabled === false) {
      throw new AppError('You cannot disable API access on your own active administrator account', {
        statusCode: 400,
        code: ERROR_CODES.VALIDATION_ERROR,
      });
    }
  }

  const session = await mongooseInstance.startSession();
  try {
    await session.withTransaction(async () => {
      const targetUser = await UserModel.findById(targetUserId).session(session).lean();
      if (!targetUser) {
        throw new AppError('User not found', { statusCode: 404, code: ERROR_CODES.NOT_FOUND });
      }
      const targetAlloc = await TokenAllocationModel.findOne({ userId: targetUserId })
        .session(session)
        .lean();

      if (typeof allocatedTokens === 'number') {
        const sanitizedLimit = Math.max(0, Math.round(allocatedTokens));
        const prevLimit = targetAlloc?.allocatedTokens ?? 0;

        await TokenAllocationModel.findOneAndUpdate(
          { userId: targetUserId },
          {
            $set: {
              allocatedTokens: sanitizedLimit,
              updatedById: adminId,
            },
          },
          { session, upsert: true }
        );

        const delta = sanitizedLimit - prevLimit;
        const action =
          delta > 0
            ? ALLOCATION_ACTIONS.INCREASE
            : delta < 0
            ? ALLOCATION_ACTIONS.DECREASE
            : ALLOCATION_ACTIONS.ASSIGN;

        await TokenAllocationHistoryModel.create(
          [
            {
              targetUserId,
              performedById: adminId,
              scope: ALLOCATION_SCOPES.USER,
              action,
              previousAllocatedTokens: prevLimit,
              newAllocatedTokens: sanitizedLimit,
              previousUsedTokens: targetAlloc?.usedTokens ?? 0,
              newUsedTokens: targetAlloc?.usedTokens ?? 0,
              deltaTokens: delta,
              reason: 'Individual token allocation updated by administrator',
            },
          ],
          { session }
        );

        await AdminAuditLogModel.create(
          [
            {
              adminId,
              adminName,
              targetUserId,
              targetUserName: targetUser.fullName,
              action: 'UPDATE_USER_LIMIT',
              resourceType: 'TOKEN_ALLOCATION',
              resourceId: String(targetUserId),
              previousValue: String(prevLimit),
              newValue: String(sanitizedLimit),
              details: 'Individual token allocation updated by administrator.',
            },
          ],
          { session }
        );
      }

      const userSet = {};
      let bumpTokenVersion = false;

      if (status && Object.values(USER_STATUSES).includes(status) && status !== targetUser.status) {
        userSet.status = status;
        userSet.isActive = status === USER_STATUSES.ACTIVE;
        if (status === USER_STATUSES.SUSPENDED) {
          userSet.apiAccessEnabled = false;
          bumpTokenVersion = true;
        } else if (status === USER_STATUSES.INACTIVE) {
          bumpTokenVersion = true;
        } else if (
          status === USER_STATUSES.ACTIVE &&
          targetUser.status === USER_STATUSES.SUSPENDED &&
          typeof apiAccessEnabled !== 'boolean'
        ) {
          userSet.apiAccessEnabled = true;
        }

        await AdminAuditLogModel.create(
          [
            {
              adminId,
              adminName,
              targetUserId,
              targetUserName: targetUser.fullName,
              action: status === USER_STATUSES.SUSPENDED ? 'SUSPEND_USER' : 'UPDATE_USER_STATUS',
              resourceType: 'USER',
              resourceId: String(targetUserId),
              previousValue: targetUser.status ?? (targetUser.isActive ? 'ACTIVE' : 'INACTIVE'),
              newValue: status,
              details: `User account status changed to ${status}.`,
            },
          ],
          { session }
        );
      }

      if (
        typeof apiAccessEnabled === 'boolean' &&
        apiAccessEnabled !== targetUser.apiAccessEnabled &&
        userSet.apiAccessEnabled === undefined
      ) {
        userSet.apiAccessEnabled = apiAccessEnabled;
        await AdminAuditLogModel.create(
          [
            {
              adminId,
              adminName,
              targetUserId,
              targetUserName: targetUser.fullName,
              action: 'TOGGLE_API_ACCESS',
              resourceType: 'USER',
              resourceId: String(targetUserId),
              previousValue: String(targetUser.apiAccessEnabled),
              newValue: String(apiAccessEnabled),
              details: `Claude API access ${apiAccessEnabled ? 'enabled' : 'disabled'}.`,
            },
          ],
          { session }
        );
      }

      if (typeof adminNotes === 'string' && adminNotes !== targetUser.adminNotes) {
        userSet.adminNotes = adminNotes;
        await AdminAuditLogModel.create(
          [
            {
              adminId,
              adminName,
              targetUserId,
              targetUserName: targetUser.fullName,
              action: 'UPDATE_ADMIN_NOTES',
              resourceType: 'USER',
              resourceId: String(targetUserId),
              previousValue: targetUser.adminNotes || '(empty)',
              newValue: adminNotes || '(empty)',
              details: 'Administrator internal notes updated.',
            },
          ],
          { session }
        );
      }

      if (role && Object.values(ROLES).includes(role) && role !== targetUser.role) {
        userSet.role = role;
        bumpTokenVersion = true;
        await AdminAuditLogModel.create(
          [
            {
              adminId,
              adminName,
              targetUserId,
              targetUserName: targetUser.fullName,
              action: 'UPDATE_USER_ROLE',
              resourceType: 'USER',
              resourceId: String(targetUserId),
              previousValue: targetUser.role,
              newValue: role,
              details: `User role updated from ${targetUser.role} to ${role}.`,
            },
          ],
          { session }
        );
      }

      if (Object.keys(userSet).length > 0) {
        const updateDoc = { $set: userSet };
        if (bumpTokenVersion) {
          updateDoc.$inc = { tokenVersion: 1 };
        }
        await UserModel.updateOne({ _id: targetUserId }, updateDoc, { session });
      }
    });
  } finally {
    await session.endSession();
  }

  return getUserProfileForAdmin(targetUserId, deps);
}

export async function resetUserUsageByAdmin(
  { adminId, adminName, targetUserId, reason = 'Current period usage counter reset by administrator.' },
  deps = {}
) {
  const {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    TokenAllocationHistoryModel = TokenAllocationHistory,
    TokenUsageTransactionModel = TokenUsageTransaction,
    AdminAuditLogModel = AdminAuditLog,
    mongooseInstance = mongoose,
  } = deps;

  await sweepExpiredReservations(deps);

  const inFlight = await TokenUsageTransactionModel.countDocuments({
    userId: targetUserId,
    status: TRANSACTION_STATUSES.RESERVED,
    expiresAt: { $gt: new Date() },
  });
  if (inFlight > 0) {
    throw new AppError('Cannot reset user usage while a Claude request is in flight for this user.', {
      statusCode: 409,
      code: ERROR_CODES.RESERVATIONS_IN_FLIGHT,
    });
  }

  const session = await mongooseInstance.startSession();
  try {
    await session.withTransaction(async () => {
      const targetUser = await UserModel.findById(targetUserId).session(session).lean();
      if (!targetUser) {
        throw new AppError('User not found', { statusCode: 404, code: ERROR_CODES.NOT_FOUND });
      }
      const alloc = await TokenAllocationModel.findOne({ userId: targetUserId })
        .session(session)
        .lean();

      const prevUsed = alloc?.usedTokens ?? 0;
      const prevCost = toUsdNumber(alloc?.usedCostUsd);
      const now = new Date();

      await TokenAllocationModel.findOneAndUpdate(
        { userId: targetUserId },
        {
          $set: {
            usedTokens: 0,
            usedInputTokens: 0,
            usedOutputTokens: 0,
            usedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
            lastResetAt: now,
            updatedById: adminId,
          },
        },
        { session }
      );

      await TokenAllocationHistoryModel.create(
        [
          {
            targetUserId,
            performedById: adminId,
            scope: ALLOCATION_SCOPES.USER,
            action: ALLOCATION_ACTIONS.RESET_USAGE,
            previousAllocatedTokens: alloc?.allocatedTokens ?? 0,
            newAllocatedTokens: alloc?.allocatedTokens ?? 0,
            previousUsedTokens: prevUsed,
            newUsedTokens: 0,
            deltaTokens: -prevUsed,
            reason,
          },
        ],
        { session }
      );

      await AdminAuditLogModel.create(
        [
          {
            adminId,
            adminName,
            targetUserId,
            targetUserName: targetUser.fullName,
            action: 'RESET_MONTHLY_USAGE',
            resourceType: 'TOKEN_ALLOCATION',
            resourceId: String(targetUserId),
            previousValue: `${prevUsed.toLocaleString()} tokens ($${prevCost.toFixed(2)})`,
            newValue: '0 tokens ($0.00) · lifetime preserved',
            details: reason,
          },
        ],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  return getUserProfileForAdmin(targetUserId, deps);
}

export async function bulkManageLimits(
  { adminId, adminName, userIds, operation, amount = 0, reason = '' },
  deps = {}
) {
  const {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    TokenAllocationHistoryModel = TokenAllocationHistory,
    TokenUsageTransactionModel = TokenUsageTransaction,
    AdminAuditLogModel = AdminAuditLog,
    mongooseInstance = mongoose,
  } = deps;

  if (operation === 'reset_usage') {
    await sweepExpiredReservations(deps);
    const inFlight = await TokenUsageTransactionModel.countDocuments({
      userId: { $in: userIds },
      status: TRANSACTION_STATUSES.RESERVED,
      expiresAt: { $gt: new Date() },
    });
    if (inFlight > 0) {
      throw new AppError('Cannot bulk-reset usage while Claude requests are in flight.', {
        statusCode: 409,
        code: ERROR_CODES.RESERVATIONS_IN_FLIGHT,
      });
    }
  }

  const sanitizedAmount = Math.max(0, Math.round(amount));
  const session = await mongooseInstance.startSession();
  try {
    await session.withTransaction(async () => {
      const users = await UserModel.find({ _id: { $in: userIds } }).session(session).lean();
      const allocs = await TokenAllocationModel.find({ userId: { $in: userIds } })
        .session(session)
        .lean();
      const allocMap = new Map(allocs.map((a) => [String(a.userId), a]));
      const now = new Date();

      for (const user of users) {
        const uid = user._id;
        const alloc = allocMap.get(String(uid));
        const prevAlloc = alloc?.allocatedTokens ?? 0;
        const prevUsed = alloc?.usedTokens ?? 0;

        if (operation === 'reset_usage') {
          await TokenAllocationModel.updateOne(
            { userId: uid },
            {
              $set: {
                usedTokens: 0,
                usedInputTokens: 0,
                usedOutputTokens: 0,
                usedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
                lastResetAt: now,
                updatedById: adminId,
              },
            },
            { session }
          );

          await TokenAllocationHistoryModel.create(
            [
              {
                targetUserId: uid,
                performedById: adminId,
                scope: ALLOCATION_SCOPES.USER,
                action: ALLOCATION_ACTIONS.RESET_USAGE,
                previousAllocatedTokens: prevAlloc,
                newAllocatedTokens: prevAlloc,
                previousUsedTokens: prevUsed,
                newUsedTokens: 0,
                deltaTokens: -prevUsed,
                reason: reason || 'Bulk usage reset by administrator',
              },
            ],
            { session }
          );

          await AdminAuditLogModel.create(
            [
              {
                adminId,
                adminName,
                targetUserId: uid,
                targetUserName: user.fullName,
                action: 'BULK_RESET_USAGE',
                resourceType: 'TOKEN_ALLOCATION',
                resourceId: String(uid),
                previousValue: String(prevUsed),
                newValue: '0',
                details: reason || 'Bulk current-period usage reset.',
              },
            ],
            { session }
          );
        } else {
          let nextLimit = prevAlloc;
          if (operation === 'assign') nextLimit = sanitizedAmount;
          if (operation === 'increase') nextLimit = prevAlloc + sanitizedAmount;
          if (operation === 'decrease') nextLimit = Math.max(0, prevAlloc - sanitizedAmount);

          await TokenAllocationModel.findOneAndUpdate(
            { userId: uid },
            {
              $set: {
                allocatedTokens: nextLimit,
                updatedById: adminId,
              },
            },
            { session, upsert: true }
          );

          const actionMap = {
            assign: ALLOCATION_ACTIONS.ASSIGN,
            increase: ALLOCATION_ACTIONS.INCREASE,
            decrease: ALLOCATION_ACTIONS.DECREASE,
          };

          await TokenAllocationHistoryModel.create(
            [
              {
                targetUserId: uid,
                performedById: adminId,
                scope: ALLOCATION_SCOPES.USER,
                action: actionMap[operation],
                previousAllocatedTokens: prevAlloc,
                newAllocatedTokens: nextLimit,
                previousUsedTokens: prevUsed,
                newUsedTokens: prevUsed,
                deltaTokens: nextLimit - prevAlloc,
                reason: reason || `Bulk ${operation} by administrator`,
              },
            ],
            { session }
          );

          await AdminAuditLogModel.create(
            [
              {
                adminId,
                adminName,
                targetUserId: uid,
                targetUserName: user.fullName,
                action: `BULK_${operation.toUpperCase()}`,
                resourceType: 'TOKEN_ALLOCATION',
                resourceId: String(uid),
                previousValue: String(prevAlloc),
                newValue: String(nextLimit),
                details: reason || `Bulk ${operation} applied.`,
              },
            ],
            { session }
          );
        }
      }
    });
  } finally {
    await session.endSession();
  }

  return listEnrichedUsers(deps);
}

export async function rolloverBillingPeriod(
  {
    adminId,
    adminName,
    nextBillingPeriod,
    reason = 'Scheduled billing period rollover',
    resetUserUsage = true,
    confirmResetCurrentPeriod = false,
  },
  deps = {}
) {
  const {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    GlobalBudgetModel = GlobalBudget,
    TokenUsageTransactionModel = TokenUsageTransaction,
    TokenAllocationHistoryModel = TokenAllocationHistory,
    BillingCycleSnapshotModel = BillingCycleSnapshot,
    AdminAuditLogModel = AdminAuditLog,
    NotificationModel = Notification,
    mongooseInstance = mongoose,
  } = deps;

  await sweepExpiredReservations(deps);

  const activeReservations = await TokenUsageTransactionModel.countDocuments({
    status: TRANSACTION_STATUSES.RESERVED,
    expiresAt: { $gt: new Date() },
  });
  if (activeReservations > 0) {
    throw new AppError(
      'Cannot roll over the billing period while Claude requests are in flight. Please retry in a moment.',
      {
        statusCode: 409,
        code: ERROR_CODES.RESERVATIONS_IN_FLIGHT,
      }
    );
  }

  const trimmedPeriod = String(nextBillingPeriod || '').trim();
  if (!trimmedPeriod) {
    throw new AppError('nextBillingPeriod is required', {
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    });
  }

  let snapshotDoc;
  let updatedBudgetDoc;

  const session = await mongooseInstance.startSession();
  try {
    await session.withTransaction(async () => {
      const budget = await GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).session(session).lean();
      if (!budget) {
        throw new AppError('Global platform budget is not initialized', {
          statusCode: 503,
          code: ERROR_CODES.INTERNAL_ERROR,
        });
      }

      if (trimmedPeriod === budget.billingPeriod && !confirmResetCurrentPeriod) {
        throw new AppError(
          `Billing period "${trimmedPeriod}" is already active. Provide a new billing period or confirm resetting the current cycle.`,
          {
            statusCode: 400,
            code: ERROR_CODES.VALIDATION_ERROR,
          }
        );
      }

      const now = new Date();
      const userCount = await UserModel.countDocuments({}).session(session);

      const [createdSnapshot] = await BillingCycleSnapshotModel.create(
        [
          {
            billingPeriod: budget.billingPeriod,
            periodStartedAt: budget.periodStartedAt ?? budget.createdAt ?? now,
            periodEndedAt: now,
            monthlyBudgetUsd: budget.monthlyBudgetUsd,
            totalBudgetTokens: budget.totalBudgetTokens,
            consumedTokens: budget.consumedTokens,
            inputTokens: budget.inputTokens,
            outputTokens: budget.outputTokens,
            totalCostUsd: budget.totalCostUsd,
            userCount,
            performedById: adminId,
            snapshotType: 'ROLLOVER',
            reason,
          },
        ],
        { session }
      );
      snapshotDoc = createdSnapshot.toObject();

      updatedBudgetDoc = await GlobalBudgetModel.findOneAndUpdate(
        { _id: GLOBAL_BUDGET_ID },
        {
          $set: {
            consumedTokens: 0,
            inputTokens: 0,
            outputTokens: 0,
            totalCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
            billingPeriod: trimmedPeriod,
            periodStartedAt: now,
            lastResetAt: now,
            updatedById: adminId,
          },
        },
        { session, returnDocument: 'after' }
      ).lean();

      if (resetUserUsage) {
        await TokenAllocationModel.updateMany(
          {},
          {
            $set: {
              usedTokens: 0,
              usedInputTokens: 0,
              usedOutputTokens: 0,
              usedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
              billingPeriod: trimmedPeriod,
              lastResetAt: now,
              updatedById: adminId,
            },
          },
          { session }
        );
      } else {
        await TokenAllocationModel.updateMany(
          {},
          { $set: { billingPeriod: trimmedPeriod, updatedById: adminId } },
          { session }
        );
      }

      await TokenAllocationHistoryModel.create(
        [
          {
            targetUserId: null,
            performedById: adminId,
            scope: ALLOCATION_SCOPES.GLOBAL,
            action: ALLOCATION_ACTIONS.BILLING_ROLLOVER,
            previousAllocatedTokens: budget.totalBudgetTokens,
            newAllocatedTokens: budget.totalBudgetTokens,
            previousUsedTokens: budget.consumedTokens,
            newUsedTokens: 0,
            deltaTokens: -budget.consumedTokens,
            reason: `${budget.billingPeriod} -> ${trimmedPeriod}: ${reason}`,
          },
        ],
        { session }
      );

      await AdminAuditLogModel.create(
        [
          {
            adminId,
            adminName,
            action: 'BILLING_PERIOD_ROLLOVER',
            resourceType: 'GLOBAL_BUDGET',
            resourceId: GLOBAL_BUDGET_ID,
            previousValue: `${budget.billingPeriod} ($${toUsdNumber(budget.totalCostUsd).toFixed(2)} / ${budget.consumedTokens.toLocaleString()} tok)`,
            newValue: `${trimmedPeriod} ($0.00 / 0 tok)`,
            details: reason,
          },
        ],
        { session }
      );

      await NotificationModel.create(
        [
          {
            type: 'billing_rollover',
            severity: NOTIFICATION_SEVERITIES.INFO,
            title: `Billing Period Rolled Over to ${trimmedPeriod}`,
            message: `Archived ${budget.billingPeriod} ($${toUsdNumber(budget.totalCostUsd).toFixed(2)}, ${budget.consumedTokens.toLocaleString()} tokens) and started clean period ${trimmedPeriod}.`,
            billingPeriod: trimmedPeriod,
          },
        ],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  return {
    budget: serializeGlobalBudget(updatedBudgetDoc),
    snapshot: serializeBillingSnapshot(snapshotDoc),
  };
}

export async function updatePlatformBudget(
  {
    adminId,
    adminName,
    monthlyBudgetUsd,
    totalBudgetTokens,
    defaultUserAllowance,
    maxIndividualAllowance,
    globalApiEnabled,
    alertThresholds,
    billingPeriod,
    rolloverConfirmed = false,
  },
  deps = {}
) {
  const {
    GlobalBudgetModel = GlobalBudget,
    TokenAllocationHistoryModel = TokenAllocationHistory,
    AdminAuditLogModel = AdminAuditLog,
    mongooseInstance = mongoose,
  } = deps;

  const existing = await GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).lean();
  if (!existing) {
    throw new AppError('Global platform budget is not initialized', {
      statusCode: 503,
      code: ERROR_CODES.INTERNAL_ERROR,
    });
  }

  if (
    typeof billingPeriod === 'string' &&
    billingPeriod.trim() &&
    billingPeriod.trim() !== existing.billingPeriod
  ) {
    if (!rolloverConfirmed) {
      throw new AppError(
        'Changing billingPeriod directly is blocked to avoid mixing spend across cycles. Use the billing-period rollover flow or pass rolloverConfirmed: true.',
        {
          statusCode: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        }
      );
    }

    await rolloverBillingPeriod(
      {
        adminId,
        adminName,
        nextBillingPeriod: billingPeriod.trim(),
        reason: 'Billing period rollover triggered from platform settings',
        resetUserUsage: true,
      },
      deps
    );
  }

  let updatedBudget;
  const session = await mongooseInstance.startSession();
  try {
    await session.withTransaction(async () => {
      const prev = await GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).session(session).lean();
      const prevMonthlyUsd = toUsdNumber(prev.monthlyBudgetUsd);
      const prevTokens = prev.totalBudgetTokens;

      const nextMonthlyUsd =
        typeof monthlyBudgetUsd === 'number'
          ? Math.max(1, Number(monthlyBudgetUsd.toFixed(2)))
          : prevMonthlyUsd;
      const nextTokens =
        typeof totalBudgetTokens === 'number'
          ? Math.max(0, Math.round(totalBudgetTokens))
          : prevTokens;
      const nextDefaultUser =
        typeof defaultUserAllowance === 'number'
          ? Math.max(0, Math.round(defaultUserAllowance))
          : prev.defaultUserAllowance;
      const nextMaxIndiv =
        typeof maxIndividualAllowance === 'number'
          ? Math.max(1_000, Math.round(maxIndividualAllowance))
          : prev.maxIndividualAllowance;
      const nextGlobalApi =
        typeof globalApiEnabled === 'boolean' ? globalApiEnabled : prev.globalApiEnabled;
      const nextThresholds = Array.isArray(alertThresholds)
        ? [...new Set(alertThresholds)].sort((a, b) => a - b)
        : prev.alertThresholds;

      updatedBudget = await GlobalBudgetModel.findOneAndUpdate(
        { _id: GLOBAL_BUDGET_ID },
        {
          $set: {
            monthlyBudgetUsd: mongoose.Types.Decimal128.fromString(nextMonthlyUsd.toFixed(6)),
            totalBudgetTokens: nextTokens,
            defaultUserAllowance: nextDefaultUser,
            maxIndividualAllowance: nextMaxIndiv,
            globalApiEnabled: nextGlobalApi,
            alertThresholds: nextThresholds,
            updatedById: adminId,
          },
        },
        { session, returnDocument: 'after' }
      ).lean();

      if (nextTokens !== prevTokens) {
        await TokenAllocationHistoryModel.create(
          [
            {
              targetUserId: null,
              performedById: adminId,
              scope: ALLOCATION_SCOPES.GLOBAL,
              action: ALLOCATION_ACTIONS.GLOBAL_BUDGET_UPDATE,
              previousAllocatedTokens: prevTokens,
              newAllocatedTokens: nextTokens,
              previousUsedTokens: prev.consumedTokens,
              newUsedTokens: prev.consumedTokens,
              deltaTokens: nextTokens - prevTokens,
              reason: 'Global token pool updated by administrator',
            },
          ],
          { session }
        );
      }

      await AdminAuditLogModel.create(
        [
          {
            adminId,
            adminName,
            action: 'UPDATE_PLATFORM_CONFIG',
            resourceType: 'GLOBAL_BUDGET',
            resourceId: GLOBAL_BUDGET_ID,
            previousValue: `$${prevMonthlyUsd.toFixed(2)} / ${prevTokens.toLocaleString()} tok / API=${prev.globalApiEnabled}`,
            newValue: `$${nextMonthlyUsd.toFixed(2)} / ${nextTokens.toLocaleString()} tok / API=${nextGlobalApi}`,
            details: 'Global budget & capacity governance updated.',
          },
        ],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  return serializeGlobalBudget(updatedBudget);
}

export async function inspectUserConversations(
  targetUserId,
  { q = '', sort = 'newest' } = {},
  { ConversationModel = Conversation, MessageModel = Message } = {}
) {
  const sortDir = sort === 'oldest' ? 1 : -1;
  const convs = await ConversationModel.find({ userId: targetUserId })
    .sort({ lastMessageAt: sortDir, updatedAt: sortDir })
    .lean();

  const convIds = convs.map((c) => c._id);
  const messages =
    convIds.length > 0
      ? await MessageModel.find({ conversationId: { $in: convIds } })
          .sort({ createdAt: 1 })
          .lean()
      : [];

  const msgMap = new Map();
  for (const m of messages) {
    const cid = String(m.conversationId);
    if (!msgMap.has(cid)) msgMap.set(cid, []);
    msgMap.get(cid).push(m);
  }

  const normalizedQ = q.trim().toLowerCase();
  const filtered = normalizedQ
    ? convs.filter((c) => {
        if (c.title.toLowerCase().includes(normalizedQ)) return true;
        const msgs = msgMap.get(String(c._id)) || [];
        return msgs.some((m) => m.content.toLowerCase().includes(normalizedQ));
      })
    : convs;

  return filtered.map((c) => {
    const msgs = msgMap.get(String(c._id)) || [];
    const last = msgs[msgs.length - 1];
    return {
      id: String(c._id),
      userId: String(c.userId),
      title: c.title,
      model: c.model,
      deletedByUser: Boolean(c.deletedByUserAt),
      createdAt: c.createdAt,
      updatedAt: c.lastMessageAt || c.updatedAt,
      messageCount: msgs.length || toTokenNumber(c.messageCount),
      totalTokens: toTokenNumber(c.totalTokens),
      totalCostUsd: toUsdNumber(c.totalCostUsd),
      lastPreview: last?.content || '',
    };
  });
}

export async function inspectConversationDetail(
  conversationId,
  { ConversationModel = Conversation, MessageModel = Message, UserModel = User } = {}
) {
  const conv = await ConversationModel.findById(conversationId).lean();
  if (!conv) {
    throw new AppError('Conversation not found', {
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });
  }

  const [owner, messages] = await Promise.all([
    UserModel.findById(conv.userId).select('fullName email').lean(),
    MessageModel.find({ conversationId: conv._id }).sort({ createdAt: 1 }).lean(),
  ]);

  const totalTokens = messages.reduce(
    (sum, m) => sum + toTokenNumber(m.inputTokens) + toTokenNumber(m.outputTokens),
    0
  );

  return {
    conversation: {
      id: String(conv._id),
      userId: String(conv.userId),
      userName: owner?.fullName || 'Removed User',
      userEmail: owner?.email || '(removed)',
      title: conv.title,
      model: conv.model,
      createdAt: conv.createdAt,
      updatedAt: conv.lastMessageAt || conv.updatedAt,
      totalTokens,
    },
    messages: messages.map(serializeMessage),
  };
}

export async function listNotifications({ NotificationModel = Notification } = {}) {
  const rows = await NotificationModel.find({ dismissed: false })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return rows.map(serializeNotification);
}

export async function updateNotification(
  id,
  { isRead, dismissed },
  { NotificationModel = Notification } = {}
) {
  const updates = {};
  if (typeof isRead === 'boolean') updates.isRead = isRead;
  if (typeof dismissed === 'boolean') updates.dismissed = dismissed;

  const updated = await NotificationModel.findByIdAndUpdate(
    id,
    { $set: updates },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new AppError('Notification not found', {
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });
  }

  return serializeNotification(updated);
}

export async function markAllNotificationsRead({ NotificationModel = Notification } = {}) {
  const res = await NotificationModel.updateMany(
    { dismissed: false, isRead: false },
    { $set: { isRead: true } }
  );
  return { modifiedCount: res.modifiedCount ?? 0 };
}

export async function listAuditLog({ AdminAuditLogModel = AdminAuditLog } = {}) {
  const rows = await AdminAuditLogModel.find({})
    .sort({ createdAt: -1 })
    .limit(100)
    .populate('adminId', 'fullName')
    .populate('targetUserId', 'fullName')
    .lean();
  return rows.map(serializeAuditLog);
}

export async function resetPlatformData(
  { adminId, adminName, confirmation },
  deps = {}
) {
  const {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    GlobalBudgetModel = GlobalBudget,
    ConversationModel = Conversation,
    MessageModel = Message,
    NotificationModel = Notification,
    AdminAuditLogModel = AdminAuditLog,
    TokenUsageTransactionModel = TokenUsageTransaction,
    BillingCycleSnapshotModel = BillingCycleSnapshot,
    mongooseInstance = mongoose,
  } = deps;

  if (confirmation !== 'RESET_PLATFORM_DATA') {
    throw new AppError('Confirmation string "RESET_PLATFORM_DATA" is required', {
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    });
  }

  await sweepExpiredReservations(deps);

  const inFlight = await TokenUsageTransactionModel.countDocuments({
    status: TRANSACTION_STATUSES.RESERVED,
    expiresAt: { $gt: new Date() },
  });
  if (inFlight > 0) {
    throw new AppError('Cannot reset platform data while Claude requests are in flight.', {
      statusCode: 409,
      code: ERROR_CODES.RESERVATIONS_IN_FLIGHT,
    });
  }

  const session = await mongooseInstance.startSession();
  try {
    await session.withTransaction(async () => {
      const budget = await GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).session(session).lean();
      const now = new Date();

      if (budget && (budget.consumedTokens > 0 || toUsdNumber(budget.totalCostUsd) > 0)) {
        const userCount = await UserModel.countDocuments({}).session(session);
        await BillingCycleSnapshotModel.create(
          [
            {
              billingPeriod: budget.billingPeriod,
              periodStartedAt: budget.periodStartedAt ?? budget.createdAt ?? now,
              periodEndedAt: now,
              monthlyBudgetUsd: budget.monthlyBudgetUsd,
              totalBudgetTokens: budget.totalBudgetTokens,
              consumedTokens: budget.consumedTokens,
              inputTokens: budget.inputTokens,
              outputTokens: budget.outputTokens,
              totalCostUsd: budget.totalCostUsd,
              userCount,
              performedById: adminId,
              snapshotType: 'PLATFORM_RESET',
              reason: 'Platform non-admin data reset triggered by administrator',
            },
          ],
          { session }
        );
      }

      // Preserve billed Anthropic financial ledger records by archiving instead of deleting them
      await TokenUsageTransactionModel.updateMany(
        { archivedAt: null },
        { $set: { archivedAt: now } },
        { session }
      );

      const nonAdmins = await UserModel.find({
        _id: { $ne: adminId },
        role: { $ne: ROLES.ADMIN },
      })
        .select('_id')
        .session(session)
        .lean();
      const nonAdminIds = nonAdmins.map((u) => u._id);

      await MessageModel.deleteMany({}, { session });
      await ConversationModel.deleteMany({}, { session });
      await NotificationModel.deleteMany({}, { session });
      await AdminAuditLogModel.deleteMany({}, { session });

      if (nonAdminIds.length > 0) {
        await TokenAllocationModel.deleteMany({ userId: { $in: nonAdminIds } }, { session });
        await UserModel.deleteMany({ _id: { $in: nonAdminIds } }, { session });
      }

      await TokenAllocationModel.updateMany(
        {},
        {
          $set: {
            usedTokens: 0,
            usedInputTokens: 0,
            usedOutputTokens: 0,
            usedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
            lastResetAt: now,
            updatedById: adminId,
          },
        },
        { session }
      );

      await GlobalBudgetModel.updateOne(
        { _id: GLOBAL_BUDGET_ID },
        {
          $set: {
            consumedTokens: 0,
            inputTokens: 0,
            outputTokens: 0,
            totalCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
            periodStartedAt: now,
            lastResetAt: now,
            updatedById: adminId,
          },
        },
        { session }
      );

      await AdminAuditLogModel.create(
        [
          {
            adminId,
            adminName,
            action: 'PLATFORM_DATA_RESET',
            resourceType: 'SYSTEM',
            resourceId: GLOBAL_BUDGET_ID,
            previousValue: `${nonAdminIds.length} non-admin account(s)`,
            newValue: 'Clean period state (billed ledger archived)',
            details:
              'Cleared non-admin users, conversations, messages, and notifications; archived billed usage ledger.',
          },
        ],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  return { ok: true };
}
