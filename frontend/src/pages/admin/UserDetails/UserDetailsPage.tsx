import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Save,
  ShieldOff,
  ShieldCheck,
} from 'lucide-react';
import { AuditLogTable } from '../../../components/admin/AuditLog/AuditLogTable';
import { ConfirmationDialog } from '../../../components/admin/ConfirmationDialog/ConfirmationDialog';
import { StatCard } from '../../../components/admin/StatCard/StatCard';
import { TokenSpeedometer } from '../../../components/admin/TokenSpeedometer/TokenSpeedometer';
import { UserAllocationSlider } from '../../../components/admin/UserAllocation/UserAllocationSlider';
import { userService } from '../../../services/userService';
import type { AdminAuditEntry, AdminUserRecord } from '../../../types';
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
  const [confirmAction, setConfirmAction] = useState<'reset' | 'suspend' | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userService.getUserProfile(userId);
      setUser(res.user);
      setAuditLog(res.auditLog);
      setNotes(res.user.adminNotes || '');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const applyUpdate = async (payload: Parameters<typeof userService.updateUser>[1]) => {
    setSaving(true);
    try {
      const res = await userService.updateUser(userId, payload);
      // Gauge & profile strictly update AFTER backend confirms
      setUser(res.user);
      setAuditLog(res.auditLog);
      await onGlobalRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleResetUsage = async () => {
    setSaving(true);
    try {
      const res = await userService.resetMonthlyUsage(userId);
      setUser(res.user);
      setAuditLog(res.auditLog);
      await onGlobalRefresh();
    } finally {
      setSaving(false);
    }
  };

  if (loading || !user) {
    return (
      <div className="p-6 text-xs font-mono-num text-[#A6B0BB]">
        LOADING USER PROFILE &amp; AUDIT TRAIL...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Bar */}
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

          {user.role !== 'admin' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmAction('suspend')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-xs font-mono-num ${
                user.status === 'suspended'
                  ? 'border-[#5DD6C0]/50 bg-[#5DD6C0]/15 text-[#5DD6C0]'
                  : 'border-[#FF5F63]/50 bg-[#FF5F63]/15 text-[#FF5F63]'
              }`}
            >
              {user.status === 'suspended' ? (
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
          )}
        </div>
      </div>

      {/* User Identity Banner & Stats */}
      <div className="rounded bg-[#1C2732] border border-[#344252] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="font-display font-bold text-lg text-[#F4F0E8]">{user.name}</h2>
            <span
              className={`text-[10px] font-mono-num uppercase px-2 py-0.5 rounded border ${
                user.status === 'suspended'
                  ? 'bg-[#FF5F63]/15 border-[#FF5F63]/40 text-[#FF5F63]'
                  : user.status === 'inactive'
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
            {user.email} · ID: {user.id}
          </div>
        </div>

        <div className="flex flex-wrap gap-5 text-xs font-mono-num">
          <div>
            <div className="text-[9.5px] text-[#728090]">REGISTERED</div>
            <div className="text-[#F4F0E8]">{formatFullDate(user.createdAt)}</div>
          </div>
          <div>
            <div className="text-[9.5px] text-[#728090]">LAST ACTIVE</div>
            <div className="text-[#F4F0E8]">{formatConversationTimestamp(user.lastActiveAt)}</div>
          </div>
          <div>
            <div className="text-[9.5px] text-[#728090]">BILLING PERIOD</div>
            <div className="text-[#FF8A45]">{user.billingPeriod}</div>
          </div>
        </div>
      </div>

      {/* Individual KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard label="Conversations" value={user.conversationCount} />
        <StatCard label="Messages" value={user.messageCount} />
        <StatCard label="Input Tokens" value={formatTokenCount(user.inputTokens)} />
        <StatCard label="Output Tokens" value={formatTokenCount(user.outputTokens)} />
        <StatCard label="Total Tokens" value={formatTokenCount(user.totalTokens)} tone="orange" />
        <StatCard label="API Spend" value={formatUSD(user.totalCostUSD)} tone="mint" />
      </div>

      {/* Individual Speedometer + Allocation Slider + Internal Notes */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6">
          <TokenSpeedometer
            usedTokens={user.totalTokens}
            allocatedTokens={user.tokenLimit}
            title={`${user.name.toUpperCase()} — QUOTA GAUGE`}
            subtitle="CONFIRMED BACKEND ALLOCATION VS CONSUMPTION"
          />
        </div>

        <div className="xl:col-span-6 space-y-4">
          <UserAllocationSlider
            currentLimit={user.tokenLimit}
            maxAllowance={maxAllowance}
            saving={saving}
            onApply={(newLimit) => applyUpdate({ tokenLimit: newLimit })}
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

      {/* User Audit Log */}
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
        title={`Reset Monthly Usage for ${user.name}?`}
        description="This resets input, output, total tokens, and tracked seat cost to zero for the current period and writes an audit record."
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
          user.status === 'suspended'
            ? `Reactivate ${user.name}?`
            : `Suspend ${user.name}?`
        }
        description={
          user.status === 'suspended'
            ? 'Restores user login and Claude API access immediately.'
            : 'Blocks this user from signing in or sending prompts immediately.'
        }
        confirmLabel={user.status === 'suspended' ? 'Reactivate' : 'Suspend User'}
        tone={user.status === 'suspended' ? 'warning' : 'critical'}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          setConfirmAction(null);
          await applyUpdate({
            status: user.status === 'suspended' ? 'active' : 'suspended',
          });
        }}
      />
    </div>
  );
};
