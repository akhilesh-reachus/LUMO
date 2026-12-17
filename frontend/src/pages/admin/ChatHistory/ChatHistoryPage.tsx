import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MessageSquare, Search } from 'lucide-react';
import { ConversationViewer } from '../../../components/admin/ConversationViewer/ConversationViewer';
import { conversationService } from '../../../services/conversationService';
import type {
  AdminUserRecord,
  InspectedConversationSummary,
  InspectedMessage,
} from '../../../types';
import { formatConversationTimestamp, formatFullDate } from '../../../utils/dateGrouping';
import { formatTokenCount } from '../../../utils/tokenCalculations';

interface ChatHistoryPageProps {
  users: AdminUserRecord[];
  initialUserId?: string | null;
}

export const ChatHistoryPage: React.FC<ChatHistoryPageProps> = ({
  users,
  initialUserId,
}) => {
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string>(
    initialUserId || users[0]?.id || ''
  );
  const [convSearch, setConvSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);
  const pageSize = 5;

  const [conversations, setConversations] = useState<InspectedConversationSummary[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(false);

  const [openedConv, setOpenedConv] = useState<{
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
  } | null>(null);

  useEffect(() => {
    if (initialUserId) {
      setSelectedUserId(initialUserId);
    } else if (!selectedUserId && users.length > 0) {
      setSelectedUserId(users[0].id);
    }
  }, [initialUserId, selectedUserId, users]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const loadUserConversations = useCallback(async () => {
    if (!selectedUserId) return;
    setLoadingConvs(true);
    setOpenedConv(null);
    try {
      const res = await conversationService.getUserConversations(selectedUserId, {
        q: convSearch,
        sort: sortOrder,
      });
      setConversations(res.conversations);
      setPage(1);
    } finally {
      setLoadingConvs(false);
    }
  }, [selectedUserId, convSearch, sortOrder]);

  useEffect(() => {
    void loadUserConversations();
  }, [loadUserConversations]);

  const dateFilteredConversations = useMemo(() => {
    if (dateFilter === 'all') return conversations;
    const now = Date.now();
    const cutoff =
      dateFilter === 'today' ? now - 86_400_000 : now - 7 * 86_400_000;
    return conversations.filter((c) => new Date(c.updatedAt).getTime() >= cutoff);
  }, [conversations, dateFilter]);

  const totalPages = Math.max(1, Math.ceil(dateFilteredConversations.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedConversations = dateFilteredConversations.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const selectedUser = users.find((u) => u.id === selectedUserId);

  const openConversation = async (convId: string) => {
    const detail = await conversationService.getConversationDetail(convId);
    setOpenedConv(detail);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-4 rounded bg-[#1C2732] border border-[#344252] flex flex-col overflow-hidden max-h-[680px]">
        <div className="p-3 border-b border-[#344252] bg-[#151E27] space-y-2.5">
          <div className="text-[10px] font-mono-num uppercase tracking-[0.14em] text-[#FF8A45]">
            USER DIRECTORY · ISOLATED HISTORIES
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#A6B0BB] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search users..."
              aria-label="Search users for chat inspection"
              className="w-full bg-[#111820] border border-[#344252] focus:border-[#FF8A45] rounded pl-8 pr-3 py-1.5 text-xs text-[#F4F0E8] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#344252]/60">
          {filteredUsers.map((u) => {
            const active = u.id === selectedUserId;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => setSelectedUserId(u.id)}
                className={`w-full text-left px-3.5 py-3 transition-colors ${
                  active ? 'bg-[#253240] border-l-2 border-l-[#FF8A45]' : 'hover:bg-[#253240]/45'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#F4F0E8] truncate">{u.fullName}</span>
                  <span
                    className={`text-[9.5px] font-mono-num uppercase ${
                      u.status === 'SUSPENDED'
                        ? 'text-[#FF5F63]'
                        : u.status === 'INACTIVE'
                        ? 'text-[#FFC46B]'
                        : 'text-[#5DD6C0]'
                    }`}
                  >
                    {u.status}
                  </span>
                </div>
                <div className="text-[11px] font-mono-num text-[#A6B0BB] truncate mt-0.5">
                  {u.email}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono-num text-[#728090]">
                  <span>{u.conversationCount} THREADS</span>
                  <span>{formatConversationTimestamp(u.lastActiveAt || u.createdAt)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-8 space-y-3">
        {openedConv ? (
          <ConversationViewer
            conversation={openedConv.conversation}
            messages={openedConv.messages}
            onBack={() => setOpenedConv(null)}
          />
        ) : (
          <div className="rounded bg-[#1C2732] border border-[#344252] overflow-hidden">
            <div className="p-3.5 border-b border-[#344252] bg-[#151E27] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono-num uppercase text-[#FF8A45]">
                    INSPECTING USER CONVERSATIONS
                  </div>
                  <h2 className="font-display font-semibold text-sm text-[#F4F0E8]">
                    {selectedUser
                      ? `${selectedUser.fullName} (${selectedUser.email})`
                      : 'Select a user'}
                  </h2>
                </div>
                <span className="text-[10.5px] font-mono-num px-2 py-0.5 rounded bg-[#111820] border border-[#344252] text-[#A6B0BB]">
                  {dateFilteredConversations.length} CONVERSATIONS
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-[#A6B0BB] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={convSearch}
                    onChange={(e) => setConvSearch(e.target.value)}
                    placeholder="Search title or message content..."
                    aria-label="Search conversations"
                    className="w-full bg-[#111820] border border-[#344252] focus:border-[#FF8A45] rounded pl-8 pr-3 py-1.5 text-xs text-[#F4F0E8] focus:outline-none"
                  />
                </div>

                <div className="flex items-center rounded bg-[#111820] border border-[#344252] p-0.5">
                  {(['all', 'today', '7d'] as const).map((df) => (
                    <button
                      key={df}
                      type="button"
                      onClick={() => {
                        setDateFilter(df);
                        setPage(1);
                      }}
                      className={`px-2 py-1 rounded-[2px] text-[10px] font-mono-num uppercase ${
                        dateFilter === df
                          ? 'bg-[#FF8A45] text-[#111820] font-semibold'
                          : 'text-[#A6B0BB]'
                      }`}
                    >
                      {df}
                    </button>
                  ))}
                </div>

                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
                  aria-label="Sort conversations"
                  className="bg-[#111820] border border-[#344252] rounded px-2.5 py-1.5 text-[11px] font-mono-num text-[#F4F0E8]"
                >
                  <option value="newest">NEWEST FIRST</option>
                  <option value="oldest">OLDEST FIRST</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-[#344252]/70">
              {loadingConvs ? (
                <div className="p-6 text-center text-xs font-mono-num text-[#A6B0BB]">
                  LOADING USER HISTORY...
                </div>
              ) : pagedConversations.length === 0 ? (
                <div className="p-8 text-center text-xs font-mono-num text-[#728090]">
                  No conversations match this user and filter.
                </div>
              ) : (
                pagedConversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void openConversation(c.id)}
                    className="w-full text-left p-4 hover:bg-[#253240]/55 transition-colors flex flex-col gap-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display font-semibold text-sm text-[#F4F0E8] flex items-center gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-[#FF8A45]" />
                        {c.title}
                        {c.deletedByUser && (
                          <span className="text-[9.5px] font-mono-num px-1.5 py-0.5 rounded bg-[#FF5F63]/15 text-[#FF5F63]">
                            ARCHIVED BY USER
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-2 text-[10.5px] font-mono-num">
                        <span className="px-2 py-0.5 rounded bg-[#111820] border border-[#344252] text-[#5DD6C0]">
                          {formatTokenCount(c.totalTokens)} TOK
                        </span>
                        <span className="text-[#A6B0BB]">{c.messageCount} MSGS</span>
                      </div>
                    </div>

                    <p className="text-xs text-[#A6B0BB] line-clamp-1">{c.lastPreview}</p>

                    <div className="flex items-center justify-between text-[10px] font-mono-num text-[#728090] pt-0.5">
                      <span>CREATED: {formatFullDate(c.createdAt)}</span>
                      <span>UPDATED: {formatConversationTimestamp(c.updatedAt)}</span>
                    </div>
                  </button>
                ))
              )}
            </div>

            {totalPages > 1 && (
              <div className="px-4 py-2.5 bg-[#151E27] border-t border-[#344252] flex items-center justify-between text-[11px] font-mono-num text-[#A6B0BB]">
                <span>
                  PAGE {safePage} OF {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1 rounded border border-[#344252] bg-[#1C2732] disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1 rounded border border-[#344252] bg-[#1C2732] disabled:opacity-40"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
