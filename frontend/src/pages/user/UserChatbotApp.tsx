import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Cpu,
  KeyRound,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Search,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ChangePasswordModal } from '../../components/auth/ChangePasswordModal';
import { CodeBlock } from '../../components/Message/CodeBlock';
import { useAuth } from '../../context/AuthContext';
import { claudeService } from '../../services/claudeService';
import type { UserChatBootstrap, UserConversation } from '../../types';
import {
  DATE_GROUP_ORDER,
  formatConversationTimestamp,
  formatMessageTime,
  groupConversationsByDate,
} from '../../utils/dateGrouping';
import { formatTokenCount } from '../../utils/tokenCalculations';

interface UserChatbotAppProps {
  onBackToAdmin?: () => void;
}

export const UserChatbotApp: React.FC<UserChatbotAppProps> = ({ onBackToAdmin }) => {
  const { user, logout } = useAuth();
  const [bootstrap, setBootstrap] = useState<UserChatBootstrap | null>(null);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>('claude-sonnet-4-20250514');
  const [search, setSearch] = useState('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);

  const loadChat = useCallback(async () => {
    try {
      const data = await claudeService.bootstrapChat();
      setBootstrap(data);
      if (data.models.length > 0 && !data.models.some((m) => m.id === selectedModel)) {
        setSelectedModel(data.defaultModel || data.models[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load workspace data.');
    }
  }, [selectedModel]);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConvId, bootstrap?.conversations, sending]);

  const conversations = bootstrap?.conversations ?? [];
  const activeConv: UserConversation | null = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? null,
    [conversations, activeConvId]
  );

  const filteredConvs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, search]);

  const groupedConvs = useMemo(() => groupConversationsByDate(filteredConvs), [filteredConvs]);

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || sending) return;
    setErrorMsg(null);
    if (!promptOverride) setInput('');
    setSending(true);

    try {
      const res = await claudeService.sendPrompt({
        conversationId: activeConvId,
        prompt: text,
        model: selectedModel,
      });
      await loadChat();
      setActiveConvId(res.conversationId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send prompt.');
    } finally {
      setSending(false);
    }
  };

  const quota = bootstrap?.quota;
  const claudeConfigured = bootstrap ? bootstrap.claudeConfigured : true;
  const quotaBlocked =
    !claudeConfigured ||
    !quota?.apiAccessEnabled ||
    !quota?.limitEnabled ||
    !quota?.globalApiEnabled ||
    quota?.platformBudgetExhausted ||
    quota?.platformTokenPoolExhausted ||
    (quota?.remainingTokens ?? 0) <= 0;

  let blockReason: string | null = null;
  if (bootstrap && !claudeConfigured) {
    blockReason =
      'Configuration error: ANTHROPIC_API_KEY is not configured on the backend. Set ANTHROPIC_API_KEY in backend/.env to enable Claude chat.';
  } else if (quota && !quota.apiAccessEnabled) {
    blockReason = 'API access has been disabled for your account by an administrator.';
  } else if (quota && !quota.globalApiEnabled) {
    blockReason = 'Platform API access is temporarily paused by an administrator.';
  } else if (quota?.platformBudgetExhausted) {
    blockReason =
      'Platform monthly Claude API budget cap has been reached. An administrator must raise or roll over the budget.';
  } else if (quota?.platformTokenPoolExhausted) {
    blockReason = 'Platform global token pool has been exhausted. Contact an administrator.';
  } else if (quota && (!quota.limitEnabled || quota.remainingTokens <= 0)) {
    blockReason = 'Your token allocation is exhausted. Contact an administrator to raise your limit.';
  }

  const sidebarContent = (
    <div className="flex flex-col h-full w-[272px] bg-[#151E27] border-r border-[#344252]">
      <div className="h-14 px-4 border-b border-[#344252] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" stroke="#FF8A45" strokeWidth="1.7" />
            <circle cx="12" cy="12" r="2.2" fill="#FF8A45" />
          </svg>
          <div>
            <div className="font-display font-bold text-sm tracking-[0.14em] text-[#F4F0E8]">
              LUMO
            </div>
            <div className="text-[9.5px] font-mono-num text-[#5DD6C0]">CLAUDE WORKSPACE</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 text-[#A6B0BB]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            setActiveConvId(null);
            setErrorMsg(null);
            setMobileMenuOpen(false);
          }}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs hover:bg-[#ff9c63]"
        >
          <Plus className="w-4 h-4" />
          NEW CHAT
        </button>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#A6B0BB] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="w-full bg-[#111820] border border-[#344252] focus:border-[#FF8A45] rounded pl-8 pr-2.5 py-1.5 text-xs text-[#F4F0E8] focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-4">
        {DATE_GROUP_ORDER.map((group) => {
          const items = groupedConvs[group];
          if (items.length === 0) return null;
          return (
            <div key={group}>
              <div className="px-2 mb-1 text-[10px] font-mono-num uppercase tracking-wider text-[#728090]">
                {group}
              </div>
              <div className="space-y-0.5">
                {items.map((c) => (
                  <div
                    key={c.id}
                    className={`group rounded border px-2.5 py-2 transition-colors ${
                      c.id === activeConvId
                        ? 'bg-[#253240] border-[#FF8A45]/50'
                        : 'border-transparent hover:bg-[#1C2732]'
                    }`}
                  >
                    {renamingId === c.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={async (e) => {
                            if (e.key === 'Enter') {
                              await claudeService.updateConversation(c.id, { title: renameDraft });
                              setRenamingId(null);
                              await loadChat();
                            }
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          autoFocus
                          className="w-full bg-[#111820] border border-[#FF8A45] rounded px-1.5 py-0.5 text-xs text-[#F4F0E8]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await claudeService.updateConversation(c.id, { title: renameDraft });
                            setRenamingId(null);
                            await loadChat();
                          }}
                          className="text-[#5DD6C0]"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConvId(c.id);
                            setMobileMenuOpen(false);
                          }}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="text-xs font-medium text-[#F4F0E8] truncate">
                            {c.title}
                          </div>
                          <div className="text-[10px] font-mono-num text-[#728090]">
                            {formatConversationTimestamp(c.updatedAt)}
                          </div>
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={async () => {
                              await claudeService.updateConversation(c.id, { starred: !c.starred });
                              await loadChat();
                            }}
                            className={c.starred ? 'text-[#FF8A45] p-1' : 'text-[#728090] p-1'}
                          >
                            <Star className="w-3 h-3" fill={c.starred ? 'currentColor' : 'none'} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(c.id);
                              setRenameDraft(c.title);
                            }}
                            className="p-1 text-[#728090] hover:text-[#F4F0E8] hidden group-hover:inline"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await claudeService.deleteConversation(c.id);
                              if (activeConvId === c.id) setActiveConvId(null);
                              await loadChat();
                            }}
                            className="p-1 text-[#728090] hover:text-[#FF5F63] hidden group-hover:inline"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="p-3 border-t border-[#344252] bg-[#111820]/70 space-y-2.5">
        {quota && (
          <div className="rounded bg-[#1C2732] border border-[#344252] p-2.5 space-y-1.5">
            <div className="flex justify-between text-[10px] font-mono-num">
              <span className="text-[#A6B0BB]">TOKEN QUOTA</span>
              <span
                className={
                  quota.usagePercentage >= 90
                    ? 'text-[#FF5F63]'
                    : quota.usagePercentage >= 75
                    ? 'text-[#FFC46B]'
                    : 'text-[#5DD6C0]'
                }
              >
                {quota.usagePercentage}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-sm bg-[#111820] overflow-hidden">
              <div
                className={`h-full ${
                  quota.usagePercentage >= 90
                    ? 'bg-[#FF5F63]'
                    : quota.usagePercentage >= 75
                    ? 'bg-[#FFC46B]'
                    : 'bg-[#FF8A45]'
                }`}
                style={{ width: `${Math.min(100, quota.usagePercentage)}%` }}
              />
            </div>
            <div className="text-[10px] font-mono-num text-[#A6B0BB]">
              {formatTokenCount(quota.remainingTokens)} / {formatTokenCount(quota.allocatedTokens)}{' '}
              REM
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#F4F0E8] truncate">{user?.fullName}</div>
            <div className="text-[10px] font-mono-num text-[#728090] truncate">{user?.email}</div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              title="Change password"
              aria-label="Change password"
              className="p-1.5 rounded border border-[#344252] bg-[#1C2732] text-[#A6B0BB] hover:text-[#FF8A45]"
            >
              <KeyRound className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded border border-[#344252] bg-[#1C2732] text-[#A6B0BB] hover:text-[#FF5F63]"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#111820] text-[#F4F0E8]">
      <aside className="hidden lg:block shrink-0 h-full">{sidebarContent}</aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 bg-black/70" />
          <aside className="relative z-10 h-full">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col h-full">
        <header className="h-14 shrink-0 border-b border-[#344252] bg-[#151E27]/75 px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded border border-[#344252] bg-[#1C2732] text-[#A6B0BB]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="font-display font-semibold text-sm text-[#F4F0E8] truncate">
              {activeConv ? activeConv.title : 'New Claude Session'}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#1C2732] border border-[#344252] rounded px-2.5 py-1">
              <Cpu className="w-3.5 h-3.5 text-[#FF8A45]" />
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                aria-label="Select Claude model"
                className="bg-transparent text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
              >
                {(bootstrap?.models ?? []).map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#1C2732]">
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {onBackToAdmin && user?.role === 'ADMIN' && (
              <button
                type="button"
                onClick={onBackToAdmin}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#FF8A45]/50 bg-[#FF8A45]/10 text-[11px] font-mono-num text-[#FF8A45] hover:bg-[#FF8A45]/20"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                ADMIN CONSOLE
              </button>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
          {!activeConv ? (
            <div className="max-w-3xl mx-auto py-8 space-y-6">
              <div>
                <div className="text-[10.5px] font-mono-num uppercase tracking-[0.16em] text-[#FF8A45]">
                  ANTHROPIC CLAUDE WORKSPACE ·{' '}
                  {claudeConfigured ? 'ANTHROPIC API READY' : 'API KEY MISSING'}
                </div>
                <h2 className="mt-2 font-display font-bold text-3xl sm:text-4xl tracking-tight text-[#F4F0E8]">
                  THINK. BUILD. <span className="text-[#FF8A45]">EXPLORE.</span>
                </h2>
                <p className="mt-2 text-xs text-[#A6B0BB]">
                  Server-metered Claude inference. Token budgets and platform limits are
                  enforced transactionally by the MongoDB backend.
                </p>
              </div>

              {bootstrap && !claudeConfigured && (
                <div className="rounded bg-[#FF5F63]/10 border border-[#FF5F63]/50 p-4 flex items-start gap-2.5 text-xs text-[#F4F0E8]">
                  <AlertTriangle className="w-4 h-4 text-[#FF5F63] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Backend Anthropic Configuration Required</div>
                    <p className="mt-1 text-[#A6B0BB]">
                      No live <code className="text-[#FF8A45]">ANTHROPIC_API_KEY</code> is
                      configured on the Express backend. Simulated fallback responses are disabled.
                    </p>
                  </div>
                </div>
              )}

              <div className="rounded bg-[#1C2732] border border-[#344252] p-5 text-xs text-[#A6B0BB]">
                Enter a prompt below to start a new conversation.
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-4">
              {activeConv.messages.map((m) => {
                const isUser = m.role === 'USER';
                return (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`rounded border p-4 ${
                      isUser
                        ? 'bg-[#151E27] border-[#344252] ml-0 sm:ml-8'
                        : 'bg-[#1C2732] border-[#344252] mr-0 sm:mr-4'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[#344252]/70 text-[10.5px] font-mono-num">
                      <span className={isUser ? 'text-[#5DD6C0]' : 'text-[#FF8A45]'}>
                        {isUser ? user?.fullName.toUpperCase() : m.model}
                      </span>
                      <div className="flex items-center gap-2 text-[#728090]">
                        <span>
                          {formatTokenCount(isUser ? m.inputTokens : m.outputTokens)}{' '}
                          {isUser ? 'IN' : 'OUT'}
                        </span>
                        <span>{formatMessageTime(m.createdAt)}</span>
                      </div>
                    </div>

                    {isUser ? (
                      <div className="text-xs sm:text-[13.5px] text-[#F4F0E8] whitespace-pre-wrap">
                        {m.content}
                      </div>
                    ) : (
                      <div className="text-xs sm:text-[13.5px] leading-relaxed text-[#F4F0E8] space-y-2.5">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            code({ className, children }) {
                              const match = /language-(\w+)/.exec(className || '');
                              const raw = String(children).replace(/\n$/, '');
                              if (match || raw.includes('\n')) {
                                return <CodeBlock language={match?.[1]} value={raw} />;
                              }
                              return (
                                <code className="px-1.5 py-0.5 rounded bg-[#111820] border border-[#344252] font-mono-num text-[12px] text-[#FF8A45]">
                                  {children}
                                </code>
                              );
                            },
                          }}
                        >
                          {m.content}
                        </ReactMarkdown>
                      </div>
                    )}

                    <div className="mt-3 pt-2 border-t border-[#344252]/50 flex items-center justify-between text-[10.5px] font-mono-num">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(m.content);
                          setCopiedId(m.id);
                          setTimeout(() => setCopiedId(null), 1500);
                        }}
                        className="inline-flex items-center gap-1 text-[#A6B0BB] hover:text-[#F4F0E8]"
                      >
                        <Copy className="w-3 h-3" />
                        {copiedId === m.id ? 'COPIED' : 'COPY'}
                      </button>

                      {!isUser && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await claudeService.setFeedback(
                                m.id,
                                m.feedback === 'up' ? null : 'up'
                              );
                              await loadChat();
                            }}
                            className={m.feedback === 'up' ? 'text-[#5DD6C0]' : 'text-[#728090]'}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await claudeService.setFeedback(
                                m.id,
                                m.feedback === 'down' ? null : 'down'
                              );
                              await loadChat();
                            }}
                            className={m.feedback === 'down' ? 'text-[#FF5F63]' : 'text-[#728090]'}
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}

              {sending && (
                <div className="rounded border border-[#FF8A45]/40 bg-[#1C2732] p-3 text-xs font-mono-num text-[#FF8A45]">
                  DISPATCHING CLAUDE REQUEST…
                </div>
              )}
              <div ref={endRef} />
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-[#344252] bg-[#151E27]/85 px-4 sm:px-6 py-3">
          <div className="max-w-3xl mx-auto space-y-2">
            {(errorMsg || blockReason) && (
              <div className="px-3 py-2 rounded bg-[#FF5F63]/12 border border-[#FF5F63]/45 text-xs text-[#F4F0E8]">
                {errorMsg || blockReason}
              </div>
            )}

            <div className="flex items-end gap-2 rounded border border-[#344252] focus-within:border-[#FF8A45] bg-[#111820] p-2">
              <textarea
                rows={1}
                value={input}
                disabled={sending || quotaBlocked}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="Ask Claude... (Enter to send, Shift+Enter for newline)"
                className="flex-1 bg-transparent px-2 py-1 text-xs sm:text-[13.5px] text-[#F4F0E8] placeholder:text-[#728090] resize-none focus:outline-none max-h-36"
              />
              <button
                type="button"
                disabled={sending || quotaBlocked || !input.trim()}
                onClick={() => void handleSend()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs disabled:opacity-40"
              >
                <span>{sending ? 'WAIT' : 'SEND'}</span>
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
      />
    </div>
  );
};
