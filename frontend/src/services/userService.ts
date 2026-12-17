import type { AdminAuditEntry, AdminUserRecord, UserStatus } from '../types';
import { apiRequest } from './apiClient';

export const userService = {
  listUsers(): Promise<{ users: AdminUserRecord[] }> {
    return apiRequest<{ users: AdminUserRecord[] }>('/api/admin/users');
  },

  createUser(payload: {
    name: string;
    email: string;
    password: string;
    role?: 'admin' | 'user';
    tokenLimit?: number;
  }): Promise<{ user: AdminUserRecord }> {
    return apiRequest<{ user: AdminUserRecord }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getUserProfile(userId: string): Promise<{ user: AdminUserRecord; auditLog: AdminAuditEntry[] }> {
    return apiRequest<{ user: AdminUserRecord; auditLog: AdminAuditEntry[] }>(
      `/api/admin/users/${userId}`
    );
  },

  updateUser(
    userId: string,
    payload: {
      tokenLimit?: number;
      status?: UserStatus;
      apiAccessEnabled?: boolean;
      adminNotes?: string;
    }
  ): Promise<{ user: AdminUserRecord; auditLog: AdminAuditEntry[] }> {
    return apiRequest<{ user: AdminUserRecord; auditLog: AdminAuditEntry[] }>(
      `/api/admin/users/${userId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  resetMonthlyUsage(
    userId: string
  ): Promise<{ user: AdminUserRecord; auditLog: AdminAuditEntry[] }> {
    return apiRequest<{ user: AdminUserRecord; auditLog: AdminAuditEntry[] }>(
      `/api/admin/users/${userId}/reset-usage`,
      {
        method: 'POST',
      }
    );
  },
};
