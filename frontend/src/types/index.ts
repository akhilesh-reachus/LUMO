export type UserRole = 'ADMIN' | 'MEMBER';
export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';

export interface TokenAllocationInfo {
  allocatedTokens: number;
  usedTokens: number;
  usedInputTokens: number;
  usedOutputTokens: number;
  usedCostUsd: number;
  reservedTokens: number;
  remainingTokens: number;
  usagePercentage: number;
  billingPeriod: string;
  limitEnabled: boolean;
  lifetimeUsedTokens: number;
  lifetimeInputTokens: number;
  lifetimeOutputTokens: number;
  lifetimeCostUsd: number;
  lastResetAt: string | null;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  isActive: boolean;
  apiAccessEnabled: boolean;
  adminNotes: string;
  lastLoginAt: string | null;
  lastActiveAt: string | null;
  createdAt: string;
  updatedAt: string;
  allocation?: TokenAllocationInfo | null;
}

export interface ClaudeModelInfo {
  id: string;
  label: string;
  tier: 'FLAGSHIP' | 'REASONING' | 'LOW-LATENCY';
  contextWindow: number;
  maxOutputTokens: number;
  inputPerMillionUSD: number;
  outputPerMillionUSD: number;
  cacheWritePerMillionUSD: number;
  cacheReadPerMillionUSD: number;
}

export interface AdminUserRecord extends AuthUser {
  allocation: TokenAllocationInfo | null;
  conversationCount: number;
  messageCount: number;
}

export interface AdminAuditEntry {
  id: string;
  adminId: string | null;
  adminName: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  targetUserId: string | null;
  targetUserName: string | null;
  previousValue: string;
  newValue: string;
  details: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface PlatformBudgetInfo {
  monthlyBudgetUsd: number;
  actualSpendUsd: number;
  reservedCostUsd: number;
  remainingBudgetUsd: number;
  percentageConsumed: number;
  billingPeriod: string;
  periodStartedAt: string | null;
  totalBudgetTokens: number;
  consumedTokens: number;
  inputTokens: number;
  outputTokens: number;
  reservedTokens: number;
  lifetimeConsumedTokens: number;
  lifetimeCostUsd: number;
  defaultUserAllowance: number;
  maxIndividualAllowance: number;
  globalApiEnabled: boolean;
  alertThresholds: number[];
  inputCostUsd: number;
  outputCostUsd: number;
  overAllocatedCapacity: boolean;
  combinedUserAllocations: number;
  lastResetAt: string | null;
  updatedAt: string;
}

export interface BillingCycleSnapshot {
  id: string;
  billingPeriod: string;
  periodStartedAt: string;
  periodEndedAt: string;
  monthlyBudgetUsd: number;
  totalBudgetTokens: number;
  consumedTokens: number;
  inputTokens: number;
  outputTokens: number;
  totalCostUsd: number;
  userCount: number;
  snapshotType: 'ROLLOVER' | 'PLATFORM_RESET';
  reason: string;
  createdAt: string;
}

export interface PlatformOverviewResponse {
  claudeConfigured: boolean;
  stats: {
    totalUsers: number;
    activeUsers: number;
    totalConversations: number;
    totalMessages: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalTokensConsumed: number;
    combinedUserAllocations: number;
    usersApproachingLimit: number;
    usersExceededLimit: number;
  };
  speedometer: {
    usedTokens: number;
    allocatedTokens: number;
    remainingTokens: number;
    usagePercentage: number;
  };
  budget: PlatformBudgetInfo;
  timeSeries: Array<{
    label: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    costUsd: number;
    remainingBudgetUsd: number;
  }>;
  modelBreakdown: Array<{
    modelId: string;
    label: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    inputCostUsd: number;
    outputCostUsd: number;
    totalCostUsd: number;
    messageCount: number;
  }>;
  recentBillingCycles: BillingCycleSnapshot[];
  activity: {
    mostActive: AdminUserRecord[];
    highestConsumers: AdminUserRecord[];
    recentlyRegistered: AdminUserRecord[];
    approachingLimit: AdminUserRecord[];
    exceedingLimit: AdminUserRecord[];
  };
}

export interface AdminNotification {
  id: string;
  type: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  userId: string | null;
  billingPeriod: string | null;
  isRead: boolean;
  dismissed: boolean;
  createdAt: string;
}

export interface InspectedConversationSummary {
  id: string;
  userId: string;
  title: string;
  model: string;
  deletedByUser?: boolean;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  totalTokens: number;
  totalCostUsd: number;
  lastPreview: string;
}

export interface InspectedMessage {
  id: string;
  conversationId: string | null;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  costUsd: number;
  model: string | null;
  feedback: 'up' | 'down' | null;
  status: string;
  requestId: string | null;
  createdAt: string;
}

export type AdminRoute =
  | 'overview'
  | 'users'
  | 'user-details'
  | 'analytics'
  | 'chat-history'
  | 'limits'
  | 'notifications'
  | 'settings';

export type UsageRangeFilter = 'today' | '7d' | '30d' | 'cycle';

export interface UserChatMessage {
  id: string;
  conversationId: string | null;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens?: number;
  cacheReadTokens?: number;
  totalTokens: number;
  model: string | null;
  costUsd: number;
  feedback: 'up' | 'down' | null;
  status?: string;
  requestId?: string | null;
  createdAt: string;
}

export interface UserConversation {
  id: string;
  userId: string;
  title: string;
  starred: boolean;
  isArchived: boolean;
  model: string;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalCostUsd: number;
  messageCount: number;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  messages: UserChatMessage[];
}

export interface UserChatQuota {
  allocatedTokens: number;
  usedTokens: number;
  reservedTokens: number;
  remainingTokens: number;
  usedInputTokens: number;
  usedOutputTokens: number;
  usedCostUsd: number;
  usagePercentage: number;
  billingPeriod: string;
  limitEnabled: boolean;
  apiAccessEnabled: boolean;
  globalApiEnabled: boolean;
  platformBudgetExhausted: boolean;
  platformTokenPoolExhausted: boolean;
}

export interface UserChatBootstrap {
  models: ClaudeModelInfo[];
  defaultModel: string;
  claudeConfigured: boolean;
  quota: UserChatQuota;
  conversations: UserConversation[];
}
