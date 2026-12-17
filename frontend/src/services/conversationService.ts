import type { InspectedConversationSummary, InspectedMessage } from '../types';
import { apiRequest } from './apiClient';

export const conversationService = {
  getUserConversations(
    userId: string,
    params: { q?: string; sort?: 'newest' | 'oldest' } = {}
  ): Promise<{ conversations: InspectedConversationSummary[] }> {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.sort) sp.set('sort', params.sort);
    const qs = sp.toString();
    return apiRequest<{ conversations: InspectedConversationSummary[] }>(
      `/api/admin/users/${userId}/conversations${qs ? `?${qs}` : ''}`
    );
  },

  getConversationDetail(conversationId: string): Promise<{
    conversation: {
      id: string;
      userId: string;
      userName: string;
      userEmail: string;
      title: string;
      model: string;
      createdAt: string;
      updatedAt: string;
      totalTokens: number;
    };
    messages: InspectedMessage[];
  }> {
    return apiRequest(`/api/admin/conversations/${conversationId}`);
  },
};
