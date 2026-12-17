import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  PauseCircle,
  PlayCircle,
  Search,
  Sliders,
} from 'lucide-react';
import { ConfirmationDialog } from '../ConfirmationDialog/ConfirmationDialog';
import { TokenProgressBar } from '../TokenProgressBar/TokenProgressBar';
import type { AdminUserRecord, UserStatus } from '../../../types';
import { formatConversationTimestamp, formatFullDate } from '../../../utils/dateGrouping';
import { formatTokenCount, formatUSD } from '../../../utils/tokenCalculations';

interface UserTableProps {
  users: AdminUserRecord[];
  onViewUser: (userId: string) => void;
  onUpdateLimit: (userId: string, limit: number) => Promise<void>;
  onToggleSuspend: (user: AdminUserRecord) => Promise<void>;
  onBulkNavigateLimits?: (selectedIds: string[]) => void;
}

type SortField = 'tokens' | 'cost' | 'registered';

export const UserTable: React.FC<UserTableProps> = ({
  users,
  onViewUser,
  onUpdateLimit,
  onToggleSuspend,
  onBulkNavigateLimits,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | UserStatus>('all');
  const [sortBy, setSortBy] = useState<SortField>('tokens');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  const [editingLimitUser, setEditingLimitUser] = useState<AdminUserRecord | null>(null);
  const [draftLimit, setDraftLimit] = useState<number>(100000);
  const [suspendTarget, setSuspendTarget] = useState<AdminUserRecord | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter((u) => {
        if (statusFilter !== 'all' && u.status !== statusFilter) return false;
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let diff = 0;
        if (sortBy === 'tokens') {
          diff = (a.allocation?.usedTokens ?? 0) - (b.allocation?.usedTokens ?? 0);
        } else if (sortBy === 'cost') {
          diff = (a.allocation?.usedCostUsd ?? 0) - (b.allocation?.usedCostUsd ?? 0);
        } else {
          diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        }
        return sortDir === 'desc' ? -diff : diff;
      });
  }, [users, search, statusFilter, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedUsers = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const allOnPageSelected =
    pagedUsers.length > 0 && pagedUsers.every((u) => selectedIds.includes(u.id));

  const toggleSelectAll = () => {
    if (allOnPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pagedUsers.some((u) => u.id === id)));
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...pagedUsers.map((u) => u.id)]))
      );
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded bg-[#1C2732] border border-[#344252] p-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#A6B0BB] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, username, email, or ID..."
              aria-label="Search users"
              className="w-full bg-[#111820] border border-[#344252] focus:border-[#FF8A45] rounded pl-8 pr-3 py-1.5 text-xs text-[#F4F0E8] placeholder:text-[#728090] focus:outline-none"
            />
          </div>

          <div className="flex items-center rounded bg-[#111820] border border-[#344252] p-0.5">
            {(['all', 'ACTIVE', 'INACTIVE', 'SUSPENDED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFilter(st);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-[2px] text-[10.5px] font-mono-num uppercase transition-colors ${
                  statusFilter === st
                    ? 'bg-[#FF8A45] text-[#111820] font-semibold'
                    : 'text-[#A6B0BB] hover:text-[#F4F0E8]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[10.5px] font-mono-num text-[#A6B0BB] flex items-center gap-1.5">
            <span>SORT:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortField)}
              className="bg-[#111820] border border-[#344252] rounded px-2 py-1 text-[11px] text-[#F4F0E8] focus:outline-none"
            >
              <option value="tokens">Token Usage</option>
              <option value="cost">API Expenditure</option>
              <option value="registered">Registration Date</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
            className="px-2 py-1 rounded bg-[#111820] border border-[#344252] text-[10.5px] font-mono-num text-[#A6B0BB] hover:text-[#F4F0E8]"
          >
            {sortDir.toUpperCase()}
          </button>

          {selectedIds.length > 0 && onBulkNavigateLimits && (
            <button
              type="button"
              onClick={() => onBulkNavigateLimits(selectedIds)}
              className="px-2.5 py-1 rounded bg-[#5DD6C0]/15 border border-[#5DD6C0]/45 text-[10.5px] font-mono-num text-[#5DD6C0] hover:bg-[#5DD6C0]/25"
            >
              MANAGE {selectedIds.length} SELECTED
            </button>
          )}
        </div>
      </div>

      <div className="rounded bg-[#1C2732] border border-[#344252] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[1060px]">
            <thead className="bg-[#151E27] text-[10px] font-mono-num uppercase tracking-wider text-[#A6B0BB]">
              <tr>
                <th className="px-3 py-3 w-9">
                  <input
                    type="checkbox"
                    checked={allOnPageSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all users on page"
                    className="accent-[#FF8A45]"
                  />
                </th>
                <th className="px-3 py-3 font-medium">User / ID</th>
                <th className="px-3 py-3 font-medium">Registered</th>
                <th className="px-3 py-3 font-medium">Last Active</th>
                <th className="px-3 py-3 font-medium">Chats</th>
                <th className="px-3 py-3 font-medium">In / Out Tokens</th>
                <th className="px-3 py-3 font-medium">API Cost</th>
                <th className="px-3 py-3 font-medium">Token Allocation</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-3 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#344252]/70">
              {pagedUsers.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center font-mono-num text-[#728090]">
                    No users match the current filter criteria.
                  </td>
                </tr>
              ) : (
                pagedUsers.map((u) => {
                  const alloc = u.allocation;
                  const usedTokens = alloc?.usedTokens ?? 0;
                  const allocatedTokens = alloc?.allocatedTokens ?? 0;
                  const inputTokens = alloc?.usedInputTokens ?? 0;
                  const outputTokens = alloc?.usedOutputTokens ?? 0;
                  const usedCostUsd = alloc?.usedCostUsd ?? 0;

                  const statusColor =
                    u.status === 'SUSPENDED'
                      ? 'bg-[#FF5F63]/15 text-[#FF5F63] border-[#FF5F63]/40'
                      : u.status === 'INACTIVE'
                      ? 'bg-[#FFC46B]/15 text-[#FFC46B] border-[#FFC46B]/40'
                      : 'bg-[#5DD6C0]/15 text-[#5DD6C0] border-[#5DD6C0]/40';

                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-[#253240]/55 transition-colors cursor-pointer"
                      onClick={() => onViewUser(u.id)}
                    >
                      <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(u.id)}
                          onChange={() => toggleRow(u.id)}
                          aria-label={`Select ${u.fullName}`}
                          className="accent-[#FF8A45]"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-[#F4F0E8] flex items-center gap-1.5">
                          <span>{u.fullName}</span>
                          {u.role === 'ADMIN' && (
                            <span className="text-[9px] font-mono-num px-1 rounded bg-[#FF8A45]/15 text-[#FF8A45]">
                              ADMIN
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#A6B0BB]">
                          {u.email} · @{u.username}
                        </div>
                        <div className="text-[10px] font-mono-num text-[#728090]">{u.id}</div>
                      </td>
                      <td className="px-3 py-3 font-mono-num text-[11px] text-[#A6B0BB]">
                        {formatFullDate(u.createdAt)}
                      </td>
                      <td className="px-3 py-3 font-mono-num text-[11px] text-[#A6B0BB]">
                        {formatConversationTimestamp(u.lastActiveAt || u.createdAt)}
                      </td>
                      <td className="px-3 py-3 font-mono-num text-[#F4F0E8]">
                        {u.conversationCount}
                      </td>
                      <td className="px-3 py-3 font-mono-num text-[11px]">
                        <div className="text-[#F4F0E8]">{formatTokenCount(usedTokens)}</div>
                        <div className="text-[10px] text-[#728090]">
                          {formatTokenCount(inputTokens)} / {formatTokenCount(outputTokens)}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono-num font-semibold text-[#5DD6C0]">
                        {formatUSD(usedCostUsd)}
                      </td>
                      <td className="px-3 py-3">
                        <TokenProgressBar
                          usedTokens={usedTokens}
                          allocatedTokens={allocatedTokens}
                          compact
                        />
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block text-[10px] font-mono-num uppercase px-2 py-0.5 rounded border ${statusColor}`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td
                        className="px-3 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onViewUser(u.id)}
                            title="Inspect user profile"
                            aria-label={`Inspect ${u.fullName}`}
                            className="p-1.5 rounded border border-[#344252] bg-[#151E27] text-[#A6B0BB] hover:text-[#F4F0E8] hover:border-[#FF8A45]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLimitUser(u);
                              setDraftLimit(allocatedTokens);
                            }}
                            title="Edit token limit"
                            aria-label={`Edit token limit for ${u.fullName}`}
                            className="p-1.5 rounded border border-[#344252] bg-[#151E27] text-[#A6B0BB] hover:text-[#FF8A45] hover:border-[#FF8A45]"
                          >
                            <Sliders className="w-3.5 h-3.5" />
                          </button>
                          {u.role !== 'ADMIN' && (
                            <button
                              type="button"
                              onClick={() => setSuspendTarget(u)}
                              title={u.status === 'SUSPENDED' ? 'Reactivate user' : 'Suspend user'}
                              aria-label={
                                u.status === 'SUSPENDED'
                                  ? `Reactivate ${u.fullName}`
                                  : `Suspend ${u.fullName}`
                              }
                              className={`p-1.5 rounded border border-[#344252] bg-[#151E27] ${
                                u.status === 'SUSPENDED'
                                  ? 'text-[#5DD6C0] hover:border-[#5DD6C0]'
                                  : 'text-[#A6B0BB] hover:text-[#FF5F63] hover:border-[#FF5F63]'
                              }`}
                            >
                              {u.status === 'SUSPENDED' ? (
                                <PlayCircle className="w-3.5 h-3.5" />
                              ) : (
                                <PauseCircle className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-2.5 bg-[#151E27] border-t border-[#344252] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-[#A6B0BB]">
          <div className="flex items-center gap-3">
            <span>
              SHOWING {pagedUsers.length} OF {filtered.length} USERS
            </span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Rows per page"
              className="bg-[#111820] border border-[#344252] rounded px-1.5 py-0.5 text-[#F4F0E8]"
            >
              <option value={5}>5 / PAGE</option>
              <option value={6}>6 / PAGE</option>
              <option value={10}>10 / PAGE</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1 rounded border border-[#344252] bg-[#1C2732] disabled:opacity-40 hover:border-[#FF8A45]"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2">
              PAGE {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 rounded border border-[#344252] bg-[#1C2732] disabled:opacity-40 hover:border-[#FF8A45]"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {editingLimitUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
          <div className="w-full max-w-sm rounded bg-[#1C2732] border border-[#344252] p-5 space-y-4 shadow-2xl">
            <div>
              <div className="text-[10px] font-mono-num uppercase text-[#FF8A45]">
                ASSIGN TOKEN ALLOWANCE
              </div>
              <h3 className="font-display font-semibold text-sm text-[#F4F0E8] mt-0.5">
                {editingLimitUser.fullName}
              </h3>
            </div>

            <div>
              <label className="block text-[10.5px] font-mono-num text-[#A6B0BB] mb-1">
                TOKEN LIMIT ({formatTokenCount(draftLimit)})
              </label>
              <input
                type="number"
                min={0}
                max={100000000}
                step={5000}
                value={draftLimit}
                onChange={(e) => setDraftLimit(Math.max(0, Number(e.target.value)))}
                className="w-full bg-[#111820] border border-[#344252] focus:border-[#FF8A45] rounded px-3 py-2 text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingLimitUser(null)}
                className="px-3 py-1.5 rounded border border-[#344252] text-xs text-[#A6B0BB]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = editingLimitUser;
                  setEditingLimitUser(null);
                  await onUpdateLimit(target.id, draftLimit);
                }}
                className="px-3.5 py-1.5 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs"
              >
                Apply Limit
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(suspendTarget)}
        title={
          suspendTarget?.status === 'SUSPENDED'
            ? `Reactivate ${suspendTarget.fullName}?`
            : `Suspend ${suspendTarget?.fullName}?`
        }
        description={
          suspendTarget?.status === 'SUSPENDED'
            ? 'Reactivating restores API access and records an entry in the administrator audit log.'
            : 'Suspending immediately revokes active tokens and blocks this user from signing in or issuing Claude API prompts.'
        }
        confirmLabel={suspendTarget?.status === 'SUSPENDED' ? 'Reactivate' : 'Suspend User'}
        tone={suspendTarget?.status === 'SUSPENDED' ? 'warning' : 'critical'}
        onCancel={() => setSuspendTarget(null)}
        onConfirm={async () => {
          if (suspendTarget) {
            const target = suspendTarget;
            setSuspendTarget(null);
            await onToggleSuspend(target);
          }
        }}
      />
    </div>
  );
};
