import type {
  UserChatBootstrap,
  UserChatMessage,
  UserChatQuota,
  UserConversation,
} from '../types';
import { apiRequest } from './apiClient';

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const claudeService = {
  bootstrapChat(): Promise<UserChatBootstrap> {
    return apiRequest<UserChatBootstrap>('/api/chat/bootstrap');
  },

  listConversations(params: { q?: string; includeMessages?: boolean } = {}): Promise<{
    conversations: UserConversation[];
  }> {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.includeMessages !== undefined) {
      sp.set('includeMessages', String(params.includeMessages));
    }
    const qs = sp.toString();
    return apiRequest(`/api/chat/conversations${qs ? `?${qs}` : ''}`);
  },

  sendPrompt(payload: {
    conversationId: string | null;
    prompt: string;
    model: string;
    idempotencyKey?: string;
  }): Promise<{
    conversationId: string;
    createdNewConv: boolean;
    idempotentReplay: boolean;
    requestId: string | null;
    userMessage: UserChatMessage;
    assistantMessage: UserChatMessage;
    quota: UserChatQuota;
  }> {
    const key = payload.idempotencyKey || createIdempotencyKey();
    return apiRequest('/api/chat/send', {
      method: 'POST',
      headers: {
        'Idempotency-Key': key,
      },
      body: JSON.stringify({
        conversationId: payload.conversationId,
        prompt: payload.prompt,
        model: payload.model,
        idempotencyKey: key,
      }),
    });
  },

  updateConversation(
    id: string,
    payload: { title?: string; starred?: boolean; isArchived?: boolean }
  ): Promise<{ conversation: UserConversation }> {
    return apiRequest(`/api/chat/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteConversation(id: string): Promise<{ deleted: boolean; id: string }> {
    return apiRequest(`/api/chat/conversations/${id}`, {
      method: 'DELETE',
    });
  },

  setFeedback(
    id: string,
    feedback: 'up' | 'down' | null
  ): Promise<{ messageId: string; feedback: 'up' | 'down' | null }> {
    return apiRequest(`/api/chat/messages/${id}/feedback`, {
      method: 'PATCH',
      body: JSON.stringify({ feedback }),
    });
  },
};
