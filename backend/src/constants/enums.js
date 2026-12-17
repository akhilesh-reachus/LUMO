export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  MEMBER: 'MEMBER',
});

export const USER_STATUSES = Object.freeze({
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  SUSPENDED: 'SUSPENDED',
});

export const MESSAGE_ROLES = Object.freeze({
  USER: 'USER',
  ASSISTANT: 'ASSISTANT',
  SYSTEM: 'SYSTEM',
});

export const MESSAGE_STATUSES = Object.freeze({
  PENDING: 'PENDING',
  STREAMING: 'STREAMING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  ABORTED: 'ABORTED',
});

export const MESSAGE_FEEDBACK = Object.freeze({
  UP: 'up',
  DOWN: 'down',
});

export const TRANSACTION_STATUSES = Object.freeze({
  RESERVED: 'RESERVED',
  SETTLED: 'SETTLED',
  PARTIAL: 'PARTIAL',
  RELEASED: 'RELEASED',
  EXPIRED: 'EXPIRED',
});

export const ALLOCATION_SCOPES = Object.freeze({
  USER: 'USER',
  GLOBAL: 'GLOBAL',
});

export const ALLOCATION_ACTIONS = Object.freeze({
  INITIAL_SEED: 'INITIAL_SEED',
  ASSIGN: 'ASSIGN',
  INCREASE: 'INCREASE',
  DECREASE: 'DECREASE',
  RESET_USAGE: 'RESET_USAGE',
  GLOBAL_BUDGET_UPDATE: 'GLOBAL_BUDGET_UPDATE',
  BILLING_ROLLOVER: 'BILLING_ROLLOVER',
  PLATFORM_RESET: 'PLATFORM_RESET',
});

export const NOTIFICATION_SEVERITIES = Object.freeze({
  INFO: 'info',
  WARNING: 'warning',
  CRITICAL: 'critical',
});
