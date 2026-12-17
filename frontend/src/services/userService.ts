import type { AdminUserRecord, UserRole, UserStatus } from '../types';
import type { AdminAuditEntry } from '../types';
import { apiRequest } from './apiClient';

export const userService = {
  listUsers(): Promise<{ users: AdminUserRecord[] }> {
    return apiRequest<{ users: AdminUserRecord[] }>('/api/admin/users');
  },

  createUser(payload: {
    fullName: string;
    email: string;
    username?: string;
    password: string;
    role?: UserRole;
    allocatedTokens?: number;
    apiAccessEnabled?: boolean;
    adminNotes?: string;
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
      allocatedTokens?: number;
      status?: UserStatus;
      apiAccessEnabled?: boolean;
      adminNotes?: string;
      role?: UserRole;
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
    userId: string,
    reason?: string
  ): Promise<{ user: AdminUserRecord; auditLog: AdminAuditEntry[] }> {
    return apiRequest<{ user: AdminUserRecord; auditLog: AdminAuditEntry[] }>(
      `/api/admin/users/${userId}/reset-usage`,
      {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
      }
    );
  },
};
