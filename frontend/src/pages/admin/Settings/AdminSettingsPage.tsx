import React, { useEffect, useState } from 'react';
import { CheckCircle2, DollarSign, KeyRound, ShieldCheck, Trash2 } from 'lucide-react';
import { AuditLogTable } from '../../../components/admin/AuditLog/AuditLogTable';
import { ConfirmationDialog } from '../../../components/admin/ConfirmationDialog/ConfirmationDialog';
import { adminService } from '../../../services/adminService';
import type { AdminAuditEntry, PlatformOverviewResponse } from '../../../types';

interface AdminSettingsPageProps {
  overview: PlatformOverviewResponse | null;
  onRefresh: () => Promise<void>;
}

export const AdminSettingsPage: React.FC<AdminSettingsPageProps> = ({
  overview,
  onRefresh,
}) => {
  const [monthlyBudgetUSD, setMonthlyBudgetUSD] = useState<number>(
    overview?.budget.monthlyBudgetUSD ?? 200
  );
  const [auditLog, setAuditLog] = useState<AdminAuditEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    if (overview?.budget.monthlyBudgetUSD) {
      setMonthlyBudgetUSD(overview.budget.monthlyBudgetUSD);
    }
  }, [overview?.budget.monthlyBudgetUSD]);

  useEffect(() => {
    void adminService.getAuditLog().then((res) => setAuditLog(res.auditLog));
  }, [overview]);

  const saveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminService.updatePlatformBudget({ monthlyBudgetUSD });
      await onRefresh();
      const res = await adminService.getAuditLog();
      setAuditLog(res.auditLog);
      setSavedMsg(`Monthly platform budget updated to $${monthlyBudgetUSD.toFixed(2)} USD.`);
      setTimeout(() => setSavedMsg(null), 2600);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Configurable Monthly Claude Budget */}
      <form
        onSubmit={saveBudget}
        className="rounded bg-[#1C2732] border border-[#344252] p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#344252] pb-3">
          <div>
            <h2 className="font-display font-semibold text-sm text-[#F4F0E8] flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-[#FF8A45]" />
              CLAUDE API MONTHLY BUDGET CAP (USD)
            </h2>
            <p className="text-xs text-[#A6B0BB] mt-1">
              Configures the internal application spending cap enforced atomically by the
              backend before dispatching Anthropic Messages API requests.
            </p>
          </div>
          <span className="text-[10px] font-mono-num px-2 py-1 rounded bg-[#111820] border border-[#344252] text-[#A6B0BB]">
            INITIAL: $200.00
          </span>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-56">
            <label
              htmlFor="monthly-budget-usd"
              className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1.5"
            >
              Monthly Budget (USD)
            </label>
            <input
              id="monthly-budget-usd"
              type="number"
              min={10}
              max={50000}
              step={10}
              value={monthlyBudgetUSD}
              onChange={(e) => setMonthlyBudgetUSD(Math.max(1, Number(e.target.value)))}
              className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-sm font-mono-num text-[#F4F0E8] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs hover:bg-[#ff9c63] disabled:opacity-50"
          >
            {saving ? 'SAVING...' : 'Update Budget Cap'}
          </button>

          {savedMsg && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono-num text-[#5DD6C0]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {savedMsg}
            </span>
          )}
        </div>
      </form>

      {/* Security & Anthropic Key Posture */}
      <div className="rounded bg-[#1C2732] border border-[#344252] p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-[#344252] pb-3">
          <h2 className="font-display font-semibold text-sm text-[#F4F0E8] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#5DD6C0]" />
            BACKEND SECURITY &amp; ANTHROPIC INTEGRATION
          </h2>
          <span
            className={`text-[10.5px] font-mono-num px-2 py-0.5 rounded border ${
              overview?.claudeMode === 'live'
                ? 'bg-[#5DD6C0]/15 border-[#5DD6C0]/45 text-[#5DD6C0]'
                : 'bg-[#FFC46B]/15 border-[#FFC46B]/45 text-[#FFC46B]'
            }`}
          >
            {overview?.claudeMode === 'live' ? 'LIVE API KEY ACTIVE' : 'DEVELOPMENT MOCK MODE'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[#A6B0BB]">
          <div className="p-3 rounded bg-[#111820] border border-[#344252]/70 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#5DD6C0] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[#F4F0E8]">Server-Side Key Isolation</div>
              <p className="mt-0.5 text-[11px]">
                Anthropic credentials (`ANTHROPIC_API_KEY`) are read exclusively by the
                Node.js backend (`server/claudeClient.ts`) and never shipped to browser bundles.
              </p>
            </div>
          </div>
          <div className="p-3 rounded bg-[#111820] border border-[#344252]/70 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#FF8A45] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[#F4F0E8]">Atomic SQLite Ledger</div>
              <p className="mt-0.5 text-[11px]">
                Token usage, USD cost, and budget validation execute inside serialized{' '}
                <code className="text-[#5DD6C0]">BEGIN IMMEDIATE</code> transactions to prevent
                concurrent overspend.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Platform Audit Log */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-semibold text-xs uppercase tracking-wider text-[#A6B0BB]">
            PLATFORM ADMINISTRATIVE AUDIT LOG
          </h2>
          <span className="text-[10.5px] font-mono-num text-[#728090]">
            {auditLog.length} EVENTS
          </span>
        </div>
        <AuditLogTable entries={auditLog} />
      </div>

      {/* Clear All Non-Admin Data */}
      <div className="rounded bg-[#1C2732] border border-[#FF5F63]/40 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-semibold text-sm text-[#F4F0E8]">
            Clear Platform Data
          </h2>
          <p className="text-xs text-[#A6B0BB] mt-0.5">
            Removes all standard user accounts, conversations, messages, alerts, and audit
            logs while preserving your administrator login and resetting spend to $0.00.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => setConfirmClearOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#FF5F63]/60 bg-[#FF5F63]/12 text-xs font-mono-num text-[#FF5F63] hover:bg-[#FF5F63]/20 disabled:opacity-50"
        >
          <Trash2 className="w-3.5 h-3.5" />
          CLEAR ALL DATA
        </button>
      </div>

      <ConfirmationDialog
        open={confirmClearOpen}
        title="Clear All Platform Data?"
        description="This permanently deletes all non-admin users, conversations, messages, notifications, and audit logs, and resets token usage and spend to 0."
        confirmLabel="Clear All Data"
        tone="critical"
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={async () => {
          setConfirmClearOpen(false);
          setSaving(true);
          try {
            await adminService.resetPlatformData();
            await onRefresh();
            setAuditLog([]);
            setSavedMsg('All non-admin data cleared.');
            setTimeout(() => setSavedMsg(null), 2600);
          } finally {
            setSaving(false);
          }
        }}
      />
    </div>
  );
};
