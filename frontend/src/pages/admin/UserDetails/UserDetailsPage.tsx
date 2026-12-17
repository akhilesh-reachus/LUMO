import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Save,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { AuditLogTable } from '../../../components/admin/AuditLog/AuditLogTable';
import { ConfirmationDialog } from '../../../components/admin/ConfirmationDialog/ConfirmationDialog';
import { StatCard } from '../../../components/admin/StatCard/StatCard';
import { TokenSpeedometer } from '../../../components/admin/TokenSpeedometer/TokenSpeedometer';
import { UserAllocationSlider } from '../../../components/admin/UserAllocation/UserAllocationSlider';
import { userService } from '../../../services/userService';
import type { AdminAuditEntry, AdminUserRecord, UserStatus } from '../../../types';
import { formatConversationTimestamp, formatFullDate } from '../../../utils/dateGrouping';
import { formatTokenCount, formatUSD } from '../../../utils/tokenCalculations';

interface UserDetailsPageProps {
  userId: string;
  maxAllowance: number;
  onBack: () => void;
  onInspectChatHistory: (userId: string) => void;
  onGlobalRefresh: () => Promise<void>;
}

export const UserDetailsPage: React.FC<UserDetailsPageProps> = ({
  userId,
  maxAllowance,
  onBack,
  onInspectChatHistory,
  onGlobalRefresh,
}) => {
  const [user, setUser] = useState<AdminUserRecord | null>(null);
  const [auditLog, setAuditLog] = useState<AdminAuditEntry[]>([]);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'reset' | 'suspend' | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await userService.getUserProfile(userId);
      setUser(res.user);
      setAuditLog(res.auditLog);
      setNotes(res.user.adminNotes || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load user profile.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const applyUpdate = async (payload: Parameters<typeof userService.updateUser>[1]) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await userService.updateUser(userId, payload);
      setUser(res.user);
      setAuditLog(res.auditLog);
      await onGlobalRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update user.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetUsage = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await userService.resetMonthlyUsage(userId);
      setUser(res.user);
      setAuditLog(res.auditLog);
      await onGlobalRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reset user usage.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !user) {
    return (
      <div className="p-6 text-xs font-mono-num text-[#A6B0BB]">
        {errorMsg || 'LOADING USER PROFILE & AUDIT TRAIL...'}
      </div>
    );
  }

  const alloc = user.allocation;
  const allocatedTokens = alloc?.allocatedTokens ?? 0;
  const usedTokens = alloc?.usedTokens ?? 0;
  const inputTokens = alloc?.usedInputTokens ?? 0;
  const outputTokens = alloc?.usedOutputTokens ?? 0;
  const usedCostUsd = alloc?.usedCostUsd ?? 0;
  const billingPeriod = alloc?.billingPeriod ?? '—';
  const lifetimeUsed = alloc?.lifetimeUsedTokens ?? 0;
  const lifetimeCost = alloc?.lifetimeCostUsd ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#344252] bg-[#1C2732] hover:border-[#FF8A45] text-xs font-mono-num text-[#F4F0E8]"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#FF8A45]" />
          ALL USERS
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onInspectChatHistory(user.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#344252] bg-[#1C2732] hover:border-[#5DD6C0] text-xs font-mono-num text-[#5DD6C0]"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            INSPECT CHAT HISTORY
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void applyUpdate({ apiAccessEnabled: !user.apiAccessEnabled })
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-xs font-mono-num ${
              user.apiAccessEnabled
                ? 'border-[#344252] bg-[#1C2732] text-[#A6B0BB] hover:text-[#FFC46B]'
                : 'border-[#5DD6C0]/50 bg-[#5DD6C0]/10 text-[#5DD6C0]'
            }`}
          >
            {user.apiAccessEnabled ? (
              <>
                <ShieldOff className="w-3.5 h-3.5" />
                DISABLE API ACCESS
              </>
            ) : (
              <>
                <ShieldCheck className="w-3.5 h-3.5" />
                ENABLE API ACCESS
              </>
            )}
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => setConfirmAction('reset')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#344252] bg-[#1C2732] hover:border-[#FFC46B] text-xs font-mono-num text-[#FFC46B]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            RESET USAGE
          </button>

          {user.role !== 'ADMIN' && (
            <>
              <select
                value={user.status}
                disabled={saving}
                aria-label="User status"
                onChange={(e) => void applyUpdate({ status: e.target.value as UserStatus })}
                className="rounded border border-[#344252] bg-[#1C2732] px-2.5 py-1.5 text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
                <option value="SUSPENDED">SUSPENDED</option>
              </select>

              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmAction('suspend')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-xs font-mono-num ${
                  user.status === 'SUSPENDED'
                    ? 'border-[#5DD6C0]/50 bg-[#5DD6C0]/15 text-[#5DD6C0]'
                    : 'border-[#FF5F63]/50 bg-[#FF5F63]/15 text-[#FF5F63]'
                }`}
              >
                {user.status === 'SUSPENDED' ? (
                  <>
                    <PlayCircle className="w-3.5 h-3.5" />
                    REACTIVATE
                  </>
                ) : (
                  <>
                    <PauseCircle className="w-3.5 h-3.5" />
                    SUSPEND USER
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded border border-[#FF5F63]/50 bg-[#FF5F63]/10 text-xs text-[#F4F0E8]">
          {errorMsg}
        </div>
      )}

      <div className="rounded bg-[#1C2732] border border-[#344252] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="font-display font-bold text-lg text-[#F4F0E8]">{user.fullName}</h2>
            <span
              className={`text-[10px] font-mono-num uppercase px-2 py-0.5 rounded border ${
                user.status === 'SUSPENDED'
                  ? 'bg-[#FF5F63]/15 border-[#FF5F63]/40 text-[#FF5F63]'
                  : user.status === 'INACTIVE'
                  ? 'bg-[#FFC46B]/15 border-[#FFC46B]/40 text-[#FFC46B]'
                  : 'bg-[#5DD6C0]/15 border-[#5DD6C0]/40 text-[#5DD6C0]'
              }`}
            >
              {user.status}
            </span>
            {!user.apiAccessEnabled && (
              <span className="text-[10px] font-mono-num uppercase px-2 py-0.5 rounded border border-[#FF5F63]/40 bg-[#FF5F63]/10 text-[#FF5F63]">
                API DISABLED
              </span>
            )}
          </div>
          <div className="mt-1 text-xs font-mono-num text-[#A6B0BB]">
            {user.email} · @{user.username} · ID: {user.id}
          </div>
        </div>

        <div className="flex flex-wrap gap-5 text-xs font-mono-num">
          <div>
            <div className="text-[9.5px] text-[#728090]">REGISTERED</div>
            <div className="text-[#F4F0E8]">{formatFullDate(user.createdAt)}</div>
          </div>
          <div>
            <div className="text-[9.5px] text-[#728090]">LAST ACTIVE</div>
            <div className="text-[#F4F0E8]">
              {formatConversationTimestamp(user.lastActiveAt || user.createdAt)}
            </div>
          </div>
          <div>
            <div className="text-[9.5px] text-[#728090]">BILLING PERIOD</div>
            <div className="text-[#FF8A45]">{billingPeriod}</div>
          </div>
          <div>
            <div className="text-[9.5px] text-[#728090]">LIFETIME</div>
            <div className="text-[#5DD6C0]">
              {formatTokenCount(lifetimeUsed)} · {formatUSD(lifetimeCost)}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard label="Conversations" value={user.conversationCount} />
        <StatCard label="Messages" value={user.messageCount} />
        <StatCard label="Input Tokens" value={formatTokenCount(inputTokens)} />
        <StatCard label="Output Tokens" value={formatTokenCount(outputTokens)} />
        <StatCard label="Period Tokens" value={formatTokenCount(usedTokens)} tone="orange" />
        <StatCard label="Period Spend" value={formatUSD(usedCostUsd)} tone="mint" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6">
          <TokenSpeedometer
            usedTokens={usedTokens}
            allocatedTokens={allocatedTokens}
            title={`${user.fullName.toUpperCase()} — QUOTA GAUGE`}
            subtitle="CONFIRMED BACKEND ALLOCATION VS CONSUMPTION"
          />
        </div>

        <div className="xl:col-span-6 space-y-4">
          <UserAllocationSlider
            currentLimit={allocatedTokens}
            maxAllowance={Math.max(maxAllowance, allocatedTokens)}
            saving={saving}
            onApply={(newLimit) => applyUpdate({ allocatedTokens: newLimit })}
          />

          <div className="rounded bg-[#1C2732] border border-[#344252] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="admin-notes"
                className="font-display font-semibold text-xs uppercase tracking-wider text-[#F4F0E8]"
              >
                Internal Admin Notes
              </label>
              <button
                type="button"
                disabled={saving}
                onClick={() => void applyUpdate({ adminNotes: notes })}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#253240] border border-[#344252] hover:border-[#FF8A45] text-[10.5px] font-mono-num text-[#F4F0E8]"
              >
                <Save className="w-3 h-3 text-[#FF8A45]" />
                SAVE NOTES
              </button>
            </div>
            <textarea
              id="admin-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Record quota rationale, abuse investigations, or escalation context..."
              className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] p-2.5 text-xs text-[#F4F0E8] focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="font-display font-semibold text-xs uppercase tracking-wider text-[#A6B0BB]">
          USER ADMINISTRATIVE AUDIT LOG
        </h3>
        <AuditLogTable
          entries={auditLog}
          emptyMessage="No administrative modifications recorded for this user."
        />
      </div>

      <ConfirmationDialog
        open={confirmAction === 'reset'}
        title={`Reset Current Period Usage for ${user.fullName}?`}
        description="Resets this user's current-period token counter so they can resume chatting. Lifetime totals and billed platform Anthropic spend remain preserved in the audit ledger."
        confirmLabel="Reset Usage"
        tone="warning"
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          setConfirmAction(null);
          await handleResetUsage();
        }}
      />

      <ConfirmationDialog
        open={confirmAction === 'suspend'}
        title={
          user.status === 'SUSPENDED'
            ? `Reactivate ${user.fullName}?`
            : `Suspend ${user.fullName}?`
        }
        description={
          user.status === 'SUSPENDED'
            ? 'Restores user login and Claude API access immediately.'
            : 'Blocks this user from signing in or sending prompts immediately.'
        }
        confirmLabel={user.status === 'SUSPENDED' ? 'Reactivate' : 'Suspend User'}
        tone={user.status === 'SUSPENDED' ? 'warning' : 'critical'}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          setConfirmAction(null);
          await applyUpdate({
            status: user.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED',
          });
        }}
      />
    </div>
  );
};
