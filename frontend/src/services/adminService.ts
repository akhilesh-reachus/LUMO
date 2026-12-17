import type {
  AdminAuditEntry,
  AdminNotification,
  BillingCycleSnapshot,
  PlatformBudgetInfo,
  PlatformOverviewResponse,
  UsageRangeFilter,
} from '../types';
import { apiRequest } from './apiClient';

export const adminService = {
  getOverview(range: UsageRangeFilter): Promise<PlatformOverviewResponse> {
    return apiRequest<PlatformOverviewResponse>(`/api/admin/overview?range=${range}`);
  },

  updatePlatformBudget(payload: {
    monthlyBudgetUsd?: number;
    totalBudgetTokens?: number;
    defaultUserAllowance?: number;
    maxIndividualAllowance?: number;
    globalApiEnabled?: boolean;
    alertThresholds?: number[];
    billingPeriod?: string;
    rolloverConfirmed?: boolean;
  }): Promise<{ budget: PlatformBudgetInfo }> {
    return apiRequest<{ budget: PlatformBudgetInfo }>('/api/admin/platform-budget', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  rolloverBillingPeriod(payload: {
    nextBillingPeriod: string;
    reason?: string;
    resetUserUsage?: boolean;
    confirmResetCurrentPeriod?: boolean;
  }): Promise<{ budget: PlatformBudgetInfo; snapshot: BillingCycleSnapshot }> {
    return apiRequest<{ budget: PlatformBudgetInfo; snapshot: BillingCycleSnapshot }>(
      '/api/admin/billing-period/rollover',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  getNotifications(): Promise<{ notifications: AdminNotification[] }> {
    return apiRequest<{ notifications: AdminNotification[] }>('/api/admin/notifications');
  },

  markNotificationRead(id: string): Promise<{ notification: AdminNotification }> {
    return apiRequest<{ notification: AdminNotification }>(`/api/admin/notifications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isRead: true }),
    });
  },

  dismissNotification(id: string): Promise<{ notification: AdminNotification }> {
    return apiRequest<{ notification: AdminNotification }>(`/api/admin/notifications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ dismissed: true }),
    });
  },

  markAllNotificationsRead(): Promise<{ modifiedCount: number }> {
    return apiRequest<{ modifiedCount: number }>('/api/admin/notifications/mark-all-read', {
      method: 'POST',
    });
  },

  getAuditLog(): Promise<{ auditLog: AdminAuditEntry[] }> {
    return apiRequest<{ auditLog: AdminAuditEntry[] }>('/api/admin/audit-log');
  },

  resetPlatformData(): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>('/api/admin/reset-platform-data', {
      method: 'POST',
      body: JSON.stringify({ confirmation: 'RESET_PLATFORM_DATA' }),
    });
  },
};
