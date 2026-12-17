import React, { useEffect, useState } from 'react';
import { CheckCircle2, DollarSign, KeyRound, ShieldCheck, Trash2 } from 'lucide-react';
import { AuditLogTable } from '../../../components/admin/AuditLog/AuditLogTable';
import { ConfirmationDialog } from '../../../components/admin/ConfirmationDialog/ConfirmationDialog';
import { adminService } from '../../../services/adminService';
import type { AdminAuditEntry, PlatformOverviewResponse } from '../../../types';
import { formatFullDate } from '../../../utils/dateGrouping';
import { formatTokenCount, formatUSD } from '../../../utils/tokenCalculations';

interface AdminSettingsPageProps {
  overview: PlatformOverviewResponse | null;
  onRefresh: () => Promise<void>;
}

export const AdminSettingsPage: React.FC<AdminSettingsPageProps> = ({
  overview,
  onRefresh,
}) => {
  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState<number>(
    overview?.budget.monthlyBudgetUsd ?? 200
  );
  const [auditLog, setAuditLog] = useState<AdminAuditEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    if (overview?.budget.monthlyBudgetUsd !== undefined) {
      setMonthlyBudgetUsd(overview.budget.monthlyBudgetUsd);
    }
  }, [overview?.budget.monthlyBudgetUsd]);

  useEffect(() => {
    void adminService.getAuditLog().then((res) => setAuditLog(res.auditLog)).catch(() => {});
  }, [overview]);

  const saveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await adminService.updatePlatformBudget({ monthlyBudgetUsd });
      await onRefresh();
      const res = await adminService.getAuditLog();
      setAuditLog(res.auditLog);
      setSavedMsg(`Monthly platform budget updated to $${monthlyBudgetUsd.toFixed(2)} USD.`);
      setTimeout(() => setSavedMsg(null), 2600);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update budget cap.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {errorMsg && (
        <div className="p-3 rounded border border-[#FF5F63]/50 bg-[#FF5F63]/10 text-xs text-[#F4F0E8]">
          {errorMsg}
        </div>
      )}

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
              Configures the internal application spending cap enforced inside MongoDB ACID
              reservations before dispatching Anthropic Messages API requests.
            </p>
          </div>
          <span className="text-[10px] font-mono-num px-2 py-1 rounded bg-[#111820] border border-[#344252] text-[#A6B0BB]">
            PERIOD: {overview?.budget.billingPeriod || '—'}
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
              min={1}
              max={1000000}
              step={10}
              value={monthlyBudgetUsd}
              onChange={(e) => setMonthlyBudgetUsd(Math.max(1, Number(e.target.value)))}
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

      <div className="rounded bg-[#1C2732] border border-[#344252] p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-[#344252] pb-3">
          <h2 className="font-display font-semibold text-sm text-[#F4F0E8] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#5DD6C0]" />
            BACKEND SECURITY &amp; ANTHROPIC INTEGRATION
          </h2>
          <span
            className={`text-[10.5px] font-mono-num px-2 py-0.5 rounded border ${
              overview?.claudeConfigured
                ? 'bg-[#5DD6C0]/15 border-[#5DD6C0]/45 text-[#5DD6C0]'
                : 'bg-[#FF5F63]/15 border-[#FF5F63]/45 text-[#FF5F63]'
            }`}
          >
            {overview?.claudeConfigured ? 'ANTHROPIC KEY CONFIGURED' : 'API KEY NOT CONFIGURED'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[#A6B0BB]">
          <div className="p-3 rounded bg-[#111820] border border-[#344252]/70 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#5DD6C0] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[#F4F0E8]">Server-Side Key Isolation</div>
              <p className="mt-0.5 text-[11px]">
                Anthropic credentials (<code className="text-[#FF8A45]">ANTHROPIC_API_KEY</code>)
                are read exclusively by the Express backend (
                <code className="text-[#5DD6C0]">backend/src/services/claude.service.js</code>) and
                never exposed to browser bundles.
              </p>
            </div>
          </div>
          <div className="p-3 rounded bg-[#111820] border border-[#344252]/70 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#FF8A45] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[#F4F0E8]">Atomic MongoDB Ledger</div>
              <p className="mt-0.5 text-[11px]">
                Token allocations, USD spending caps, and usage settlements execute inside
                multi-document <code className="text-[#5DD6C0]">MongoDB ACID transactions</code>{' '}
                using pre-flight capacity reservation.
              </p>
            </div>
          </div>
        </div>
      </div>

      {overview && overview.recentBillingCycles.length > 0 && (
        <div className="space-y-2.5">
          <h2 className="font-display font-semibold text-xs uppercase tracking-wider text-[#A6B0BB]">
            ARCHIVED BILLING PERIOD SNAPSHOTS
          </h2>
          <div className="rounded bg-[#1C2732] border border-[#344252] overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#151E27] text-[10px] font-mono-num uppercase text-[#A6B0BB]">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">Period</th>
                  <th className="px-3.5 py-2.5 font-medium">Type</th>
                  <th className="px-3.5 py-2.5 font-medium">Tokens</th>
                  <th className="px-3.5 py-2.5 font-medium">Spend / Cap</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Closed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#344252]/70">
                {overview.recentBillingCycles.map((snap) => (
                  <tr key={snap.id}>
                    <td className="px-3.5 py-2.5 font-mono-num text-[#FF8A45]">
                      {snap.billingPeriod}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono-num text-[#A6B0BB]">
                      {snap.snapshotType}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono-num text-[#F4F0E8]">
                      {formatTokenCount(snap.consumedTokens)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono-num text-[#5DD6C0]">
                      {formatUSD(snap.totalCostUsd)} / {formatUSD(snap.monthlyBudgetUsd)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono-num text-[#728090] text-right">
                      {formatFullDate(snap.periodEndedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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

      <div className="rounded bg-[#1C2732] border border-[#FF5F63]/40 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-semibold text-sm text-[#F4F0E8]">
            Clear Platform Data
          </h2>
          <p className="text-xs text-[#A6B0BB] mt-0.5">
            Removes all non-admin user accounts, conversations, messages, and notifications while
            preserving administrator logins and archiving billed usage records.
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
        description="This permanently deletes all non-admin users, conversations, messages, and notifications, archives billed usage transactions, and resets current-period counters to zero."
        confirmLabel="Clear All Data"
        tone="critical"
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={async () => {
          setConfirmClearOpen(false);
          setSaving(true);
          setErrorMsg(null);
          try {
            await adminService.resetPlatformData();
            await onRefresh();
            const res = await adminService.getAuditLog();
            setAuditLog(res.auditLog);
            setSavedMsg('All non-admin data cleared.');
            setTimeout(() => setSavedMsg(null), 2600);
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Unable to clear platform data.');
          } finally {
            setSaving(false);
          }
        }}
      />
    </div>
  );
};
