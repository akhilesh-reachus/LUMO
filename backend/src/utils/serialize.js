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
    allocatedTokens > 0 ? Number(((usedTokens / allocatedTokens) * 100).toFixed(2)) : 0;

  return {
    allocatedTokens,
    usedTokens,
    reservedTokens,
    remainingTokens,
    usagePercentage,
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
  const serialized = {
    id: idValue ? String(idValue) : null,
    email: user.email,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };

  if (user.tokenAllocation !== undefined) {
    serialized.allocation = serializeAllocation(user.tokenAllocation);
  }

  return serialized;
}
