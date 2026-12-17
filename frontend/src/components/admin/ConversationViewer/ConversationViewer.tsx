import React from 'react';
import { ArrowLeft, Bot, Shield, User } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { InspectedMessage } from '../../../types';
import { formatConversationTimestamp, formatMessageTime } from '../../../utils/dateGrouping';
import { formatTokenCount } from '../../../utils/tokenCalculations';

interface ConversationViewerProps {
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
  onBack: () => void;
}

export const ConversationViewer: React.FC<ConversationViewerProps> = ({
  conversation,
  messages,
  onBack,
}) => {
  return (
    <div className="rounded bg-[#1C2732] border border-[#344252] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#344252] bg-[#151E27] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#344252] bg-[#111820] hover:border-[#FF8A45] text-[11px] font-mono-num text-[#F4F0E8]"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#FF8A45]" />
            LIST
          </button>
          <div className="min-w-0">
            <h3 className="font-display font-semibold text-sm text-[#F4F0E8] truncate">
              {conversation.title}
            </h3>
            <div className="text-[10.5px] font-mono-num text-[#A6B0BB] truncate">
              {conversation.userName} ({conversation.userEmail}) · {conversation.model}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[10.5px] font-mono-num">
          <span className="px-2 py-1 rounded bg-[#111820] border border-[#344252] text-[#FF8A45]">
            {formatTokenCount(conversation.totalTokens)} TOTAL TOKENS
          </span>
          <span className="text-[#728090]">
            {formatConversationTimestamp(conversation.updatedAt)}
          </span>
        </div>
      </div>

      {/* Messages */}
      <div className="p-4 space-y-3 max-h-[560px] overflow-y-auto bg-[#111820]/60">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const isSystem = msg.role === 'system';

          return (
            <div
              key={msg.id}
              className={`rounded border p-3.5 ${
                isSystem
                  ? 'bg-[#FFC46B]/10 border-[#FFC46B]/40'
                  : isUser
                  ? 'bg-[#151E27] border-[#344252]'
                  : 'bg-[#1C2732] border-[#344252]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[#344252]/60 text-[10.5px] font-mono-num">
                <div className="flex items-center gap-2">
                  {isSystem ? (
                    <Shield className="w-3.5 h-3.5 text-[#FFC46B]" />
                  ) : isUser ? (
                    <User className="w-3.5 h-3.5 text-[#5DD6C0]" />
                  ) : (
                    <Bot className="w-3.5 h-3.5 text-[#FF8A45]" />
                  )}
                  <span className="font-semibold text-[#F4F0E8] uppercase">
                    {isSystem ? 'SYSTEM' : isUser ? conversation.userName : `CLAUDE (${msg.model})`}
                  </span>
                  {msg.isMock && (
                    <span className="px-1.5 py-0.5 rounded bg-[#111820] text-[#728090] text-[9.5px]">
                      MOCK
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5 text-[#A6B0BB]">
                  {isUser ? (
                    <span>{formatTokenCount(msg.inputTokens)} IN</span>
                  ) : (
                    <>
                      <span>{formatTokenCount(msg.outputTokens)} OUT</span>
                      <span className="text-[#5DD6C0]">${msg.costUSD.toFixed(4)}</span>
                    </>
                  )}
                  <span className="text-[#728090]">{formatMessageTime(msg.createdAt)}</span>
                </div>
              </div>

              <div className="text-xs leading-relaxed text-[#F4F0E8] space-y-2 break-words">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
