import type {
  AdminAuditEntry,
  AdminNotification,
  PlatformOverviewResponse,
  UsageRangeFilter,
} from '../types';
import { apiRequest } from './apiClient';

export const adminService = {
  getOverview(range: UsageRangeFilter): Promise<PlatformOverviewResponse> {
    return apiRequest<PlatformOverviewResponse>(`/api/admin/overview?range=${range}`);
  },

  updatePlatformBudget(payload: {
    monthlyBudgetUSD?: number;
    tokenAllocation?: number;
    defaultUserAllowance?: number;
    maxIndividualAllowance?: number;
    globalApiEnabled?: boolean;
    alertThresholds?: number[];
    billingPeriod?: string;
  }): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>('/api/admin/platform-budget', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getNotifications(): Promise<{ notifications: AdminNotification[] }> {
    return apiRequest<{ notifications: AdminNotification[] }>('/api/admin/notifications');
  },

  markNotificationRead(id: string): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(`/api/admin/notifications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isRead: true }),
    });
  },

  dismissNotification(id: string): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(`/api/admin/notifications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ dismissed: true }),
    });
  },

  markAllNotificationsRead(): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>('/api/admin/notifications/mark-all-read', {
      method: 'POST',
    });
  },

  getAuditLog(): Promise<{ auditLog: AdminAuditEntry[] }> {
    return apiRequest<{ auditLog: AdminAuditEntry[] }>('/api/admin/audit-log');
  },

  resetPlatformData(): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>('/api/admin/reset-platform-data', {
      method: 'POST',
    });
  },
};
