import type { AdminUserRecord } from '../types';
import { apiRequest } from './apiClient';

export const usageService = {
  bulkUpdateLimits(payload: {
    userIds: string[];
    operation: 'assign' | 'increase' | 'decrease' | 'reset_usage';
    amount?: number;
    reason?: string;
  }): Promise<{ users: AdminUserRecord[] }> {
    return apiRequest<{ users: AdminUserRecord[] }>('/api/admin/limits/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
