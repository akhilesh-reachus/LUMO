import type { UserChatBootstrap, UserChatMessage } from '../types';
import { apiRequest } from './apiClient';

export const claudeService = {
  bootstrapChat(): Promise<UserChatBootstrap> {
    return apiRequest<UserChatBootstrap>('/api/chat/bootstrap');
  },

  sendPrompt(payload: {
    conversationId: string | null;
    prompt: string;
    model: string;
  }): Promise<{
    conversationId: string;
    createdNewConv: boolean;
    userMessage: UserChatMessage;
    assistantMessage: UserChatMessage;
  }> {
    return apiRequest('/api/chat/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateConversation(
    id: string,
    payload: { title?: string; starred?: boolean }
  ): Promise<{ ok: boolean }> {
    return apiRequest(`/api/chat/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteConversation(id: string): Promise<{ ok: boolean }> {
    return apiRequest(`/api/chat/conversations/${id}`, {
      method: 'DELETE',
    });
  },

  setFeedback(id: string, feedback: 'up' | 'down' | null): Promise<{ ok: boolean }> {
    return apiRequest(`/api/chat/messages/${id}/feedback`, {
      method: 'PATCH',
      body: JSON.stringify({ feedback }),
    });
  },
};
