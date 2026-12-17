import { MESSAGE_ROLES, USER_STATUSES } from '../constants/enums.js';

/**
 * Converts numeric or MongoDB Long/Decimal values safely to JS numbers.
 */
export function toTokenNumber(value) {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'bigint') return Number(value);
  return Number(value);
}

/**
 * Converts MongoDB Decimal128 or numeric values to a 6-decimal-place USD number.
 */
export function toUsdNumber(value) {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'object' && typeof value.toString === 'function') {
    return Number(Number(value.toString()).toFixed(6));
  }
  return Number(Number(value).toFixed(6));
}

/**
 * Formats a TokenAllocation document into derived quota metrics.
 */
export function serializeAllocation(allocation) {
  if (!allocation) return null;

  const allocatedTokens = toTokenNumber(allocation.allocatedTokens);
  const usedTokens = toTokenNumber(allocation.usedTokens);
  const reservedTokens = toTokenNumber(allocation.reservedTokens);
  const remainingTokens = Math.max(0, allocatedTokens - usedTokens - reservedTokens);
  const usagePercentage =
    allocatedTokens > 0
      ? Math.min(100, Number(((usedTokens / allocatedTokens) * 100).toFixed(2)))
      : usedTokens > 0
      ? 100
      : 0;

  return {
    allocatedTokens,
    usedTokens,
    usedInputTokens: toTokenNumber(allocation.usedInputTokens),
    usedOutputTokens: toTokenNumber(allocation.usedOutputTokens),
    usedCostUsd: toUsdNumber(allocation.usedCostUsd),
    reservedTokens,
    remainingTokens,
    usagePercentage,
    billingPeriod: allocation.billingPeriod ?? new Date().toISOString().slice(0, 7),
    limitEnabled: allocation.limitEnabled ?? true,
    lifetimeUsedTokens: toTokenNumber(allocation.lifetimeUsedTokens),
    lifetimeInputTokens: toTokenNumber(allocation.lifetimeInputTokens),
    lifetimeOutputTokens: toTokenNumber(allocation.lifetimeOutputTokens),
    lifetimeCostUsd: toUsdNumber(allocation.lifetimeCostUsd),
    lastResetAt: allocation.lastResetAt ?? null,
    updatedAt: allocation.updatedAt,
  };
}

/**
 * Explicit allowlist serializer for User documents (never exposes passwordHash or tokenVersion).
 */
export function serializeUser(user) {
  if (!user) return null;

  const idValue = user.id ?? user._id;
  const resolvedStatus =
    user.status ?? (user.isActive === false ? USER_STATUSES.INACTIVE : USER_STATUSES.ACTIVE);
  const resolvedIsActive = Boolean(user.isActive !== false && resolvedStatus === USER_STATUSES.ACTIVE);

  const serialized = {
    id: idValue ? String(idValue) : null,
    email: user.email,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    status: resolvedStatus,
    isActive: resolvedIsActive,
    apiAccessEnabled: user.apiAccessEnabled ?? true,
    adminNotes: user.adminNotes ?? '',
    lastLoginAt: user.lastLoginAt ?? null,
    lastActiveAt: user.lastActiveAt ?? user.lastLoginAt ?? user.createdAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };

  if (user.tokenAllocation !== undefined) {
    serialized.allocation = serializeAllocation(user.tokenAllocation);
  }

  if (typeof user.conversationCount === 'number') {
    serialized.conversationCount = user.conversationCount;
  }
  if (typeof user.messageCount === 'number') {
    serialized.messageCount = user.messageCount;
  }

  return serialized;
}

export function serializeGlobalBudget(budget) {
  if (!budget) return null;

  const monthlyBudgetUsd = toUsdNumber(budget.monthlyBudgetUsd);
  const actualSpendUsd = toUsdNumber(budget.totalCostUsd);
  const reservedCostUsd = toUsdNumber(budget.reservedCostUsd);
  const remainingBudgetUsd = Math.max(
    0,
    Number((monthlyBudgetUsd - actualSpendUsd).toFixed(6))
  );
  const percentageConsumed =
    monthlyBudgetUsd > 0
      ? Math.min(100, Number(((actualSpendUsd / monthlyBudgetUsd) * 100).toFixed(1)))
      : 100;

  return {
    monthlyBudgetUsd,
    actualSpendUsd,
    reservedCostUsd,
    remainingBudgetUsd,
    percentageConsumed,
    totalBudgetTokens: toTokenNumber(budget.totalBudgetTokens),
    consumedTokens: toTokenNumber(budget.consumedTokens),
    inputTokens: toTokenNumber(budget.inputTokens),
    outputTokens: toTokenNumber(budget.outputTokens),
    reservedTokens: toTokenNumber(budget.reservedTokens),
    lifetimeConsumedTokens: toTokenNumber(budget.lifetimeConsumedTokens),
    lifetimeCostUsd: toUsdNumber(budget.lifetimeCostUsd),
    defaultUserAllowance: toTokenNumber(budget.defaultUserAllowance),
    maxIndividualAllowance: toTokenNumber(budget.maxIndividualAllowance),
    globalApiEnabled: budget.globalApiEnabled ?? true,
    billingPeriod: budget.billingPeriod,
    periodStartedAt: budget.periodStartedAt ?? budget.createdAt ?? null,
    alertThresholds: Array.isArray(budget.alertThresholds) ? budget.alertThresholds : [50, 75, 90, 100],
    lastResetAt: budget.lastResetAt ?? null,
    updatedAt: budget.updatedAt,
  };
}

export function serializeMessage(msg) {
  if (!msg) return null;
  const roleMap = {
    [MESSAGE_ROLES.USER]: 'USER',
    [MESSAGE_ROLES.ASSISTANT]: 'ASSISTANT',
    [MESSAGE_ROLES.SYSTEM]: 'SYSTEM',
  };
  return {
    id: String(msg._id ?? msg.id),
    conversationId: msg.conversationId ? String(msg.conversationId) : null,
    role: roleMap[msg.role] ?? msg.role,
    content: msg.content,
    model: msg.model ?? null,
    inputTokens: toTokenNumber(msg.inputTokens),
    outputTokens: toTokenNumber(msg.outputTokens),
    cacheCreationTokens: toTokenNumber(msg.cacheCreationTokens),
    cacheReadTokens: toTokenNumber(msg.cacheReadTokens),
    totalTokens: toTokenNumber(msg.totalTokens),
    costUsd: toUsdNumber(msg.estimatedCostUsd),
    feedback: msg.feedback ?? null,
    status: msg.status,
    requestId: msg.requestId ?? null,
    createdAt: msg.createdAt,
  };
}

export function serializeConversation(conv, messages = undefined) {
  if (!conv) return null;
  const base = {
    id: String(conv._id ?? conv.id),
    userId: String(conv.userId),
    title: conv.title,
    model: conv.model,
    starred: Boolean(conv.starred),
    isArchived: Boolean(conv.isArchived),
    totalInputTokens: toTokenNumber(conv.totalInputTokens),
    totalOutputTokens: toTokenNumber(conv.totalOutputTokens),
    totalTokens: toTokenNumber(conv.totalTokens),
    totalCostUsd: toUsdNumber(conv.totalCostUsd),
    messageCount: toTokenNumber(conv.messageCount),
    lastMessageAt: conv.lastMessageAt ?? conv.updatedAt,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
  };

  if (messages !== undefined) {
    base.messages = messages.map(serializeMessage);
  }

  return base;
}

export function serializeNotification(notif) {
  if (!notif) return null;
  return {
    id: String(notif._id ?? notif.id),
    type: notif.type,
    severity: notif.severity,
    title: notif.title,
    message: notif.message,
    userId: notif.userId ? String(notif.userId) : null,
    billingPeriod: notif.billingPeriod ?? null,
    isRead: Boolean(notif.isRead),
    dismissed: Boolean(notif.dismissed),
    createdAt: notif.createdAt,
  };
}

export function serializeAuditLog(entry) {
  if (!entry) return null;
  const adminUser =
    entry.adminId && typeof entry.adminId === 'object' && entry.adminId.fullName
      ? entry.adminId
      : null;
  const targetUser =
    entry.targetUserId && typeof entry.targetUserId === 'object' && entry.targetUserId.fullName
      ? entry.targetUserId
      : null;

  return {
    id: String(entry._id ?? entry.id),
    adminId: adminUser ? String(adminUser._id) : entry.adminId ? String(entry.adminId) : null,
    adminName: entry.adminName || adminUser?.fullName || 'Administrator',
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId ?? null,
    targetUserId: targetUser
      ? String(targetUser._id)
      : entry.targetUserId
      ? String(entry.targetUserId)
      : null,
    targetUserName: entry.targetUserName ?? targetUser?.fullName ?? null,
    previousValue: entry.previousValue ?? '',
    newValue: entry.newValue ?? '',
    details: entry.details ?? '',
    metadata: entry.metadata ?? {},
    createdAt: entry.createdAt,
  };
}

export function serializeBillingSnapshot(snap) {
  if (!snap) return null;
  return {
    id: String(snap._id ?? snap.id),
    billingPeriod: snap.billingPeriod,
    periodStartedAt: snap.periodStartedAt,
    periodEndedAt: snap.periodEndedAt,
    monthlyBudgetUsd: toUsdNumber(snap.monthlyBudgetUsd),
    totalBudgetTokens: toTokenNumber(snap.totalBudgetTokens),
    consumedTokens: toTokenNumber(snap.consumedTokens),
    inputTokens: toTokenNumber(snap.inputTokens),
    outputTokens: toTokenNumber(snap.outputTokens),
    totalCostUsd: toUsdNumber(snap.totalCostUsd),
    userCount: toTokenNumber(snap.userCount),
    snapshotType: snap.snapshotType,
    reason: snap.reason ?? '',
    createdAt: snap.createdAt,
  };
}
