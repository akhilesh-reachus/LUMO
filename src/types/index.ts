export type UserRole = 'admin' | 'user';
export type UserStatus = 'active' | 'inactive' | 'suspended';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  apiAccessEnabled: boolean;
}

export interface ClaudeModelInfo {
  id: string;
  label: string;
  tier: 'FLAGSHIP' | 'REASONING' | 'LOW-LATENCY';
  contextWindow: number;
  inputPerMillionUSD: number;
  outputPerMillionUSD: number;
  cacheWritePerMillionUSD: number;
  cacheReadPerMillionUSD: number;
}

export interface AdminUserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  apiAccessEnabled: boolean;
  adminNotes: string;
  createdAt: string;
  lastActiveAt: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  totalCostUSD: number;
  billingPeriod: string;
  tokenLimit: number;
  remainingTokens: number;
  usagePercentage: number;
  limitEnabled: boolean;
  conversationCount: number;
  messageCount: number;
}

export interface AdminAuditEntry {
  id: string;
  admin_id: string;
  admin_name: string;
  action: string;
  target_user_id: string | null;
  target_user_name: string | null;
  previous_value: string;
  new_value: string;
  details: string;
  timestamp: string;
}

export interface PlatformBudgetInfo {
  monthlyBudgetUSD: number;
  actualSpendUSD: number;
  remainingBudgetUSD: number;
  percentageConsumed: number;
  billingPeriod: string;
  tokenAllocation: number;
  defaultUserAllowance: number;
  maxIndividualAllowance: number;
  globalApiEnabled: boolean;
  alertThresholds: number[];
  inputCostUSD: number;
  outputCostUSD: number;
  overAllocatedCapacity: boolean;
  combinedUserAllocations: number;
}

export interface PlatformOverviewResponse {
  claudeMode: 'live' | 'mock';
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
    costUSD: number;
    remainingBudgetUSD: number;
  }>;
  modelBreakdown: Array<{
    modelId: string;
    label: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    inputCostUSD: number;
    outputCostUSD: number;
    totalCostUSD: number;
    messageCount: number;
  }>;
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
  isRead: boolean;
  dismissed: boolean;
  createdAt: string;
}

export interface InspectedConversationSummary {
  id: string;
  userId: string;
  title: string;
  model: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  totalTokens: number;
  totalCostUSD: number;
  lastPreview: string;
}

export interface InspectedMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  inputTokens: number;
  outputTokens: number;
  costUSD: number;
  model: string;
  isMock: boolean;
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

// Normal user chatbot types
export interface UserChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
  costUSD?: number;
  feedback?: 'up' | 'down' | null;
  isMock?: boolean;
  createdAt: string;
}

export interface UserConversation {
  id: string;
  title: string;
  starred: boolean;
  model: string;
  createdAt: string;
  updatedAt: string;
  messages: UserChatMessage[];
}

export interface UserChatBootstrap {
  models: ClaudeModelInfo[];
  claudeMode: 'live' | 'mock';
  quota: {
    tokenLimit: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    remainingTokens: number;
    usagePercentage: number;
    isEnabled: boolean;
    globalApiEnabled: boolean;
    platformBudgetExhausted: boolean;
  };
  conversations: UserConversation[];
}
