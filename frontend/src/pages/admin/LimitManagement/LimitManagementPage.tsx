import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarSync, CheckCircle2, Globe, Sliders } from 'lucide-react';
import { ConfirmationDialog } from '../../../components/admin/ConfirmationDialog/ConfirmationDialog';
import { TokenProgressBar } from '../../../components/admin/TokenProgressBar/TokenProgressBar';
import { adminService } from '../../../services/adminService';
import { usageService } from '../../../services/usageService';
import type { AdminUserRecord, PlatformOverviewResponse } from '../../../types';
import { formatTokenCount, formatUSD } from '../../../utils/tokenCalculations';

interface LimitManagementPageProps {
  overview: PlatformOverviewResponse | null;
  users: AdminUserRecord[];
  onRefresh: () => Promise<void>;
}

const BULK_PRESETS = [
  { label: '10K', value: 10_000 },
  { label: '25K', value: 25_000 },
  { label: '50K', value: 50_000 },
  { label: '100K', value: 100_000 },
];

function computeNextMonthPeriod(current: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(current || '');
  if (!match) return new Date().toISOString().slice(0, 7);
  let year = Number(match[1]);
  let month = Number(match[2]) + 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export const LimitManagementPage: React.FC<LimitManagementPageProps> = ({
  overview,
  users,
  onRefresh,
}) => {
  const budget = overview?.budget;

  const [platformPool, setPlatformPool] = useState<number>(
    budget?.totalBudgetTokens ?? 10_000_000
  );
  const [defaultAllowance, setDefaultAllowance] = useState<number>(
    budget?.defaultUserAllowance ?? 100_000
  );
  const [maxIndivAllowance, setMaxIndivAllowance] = useState<number>(
    budget?.maxIndividualAllowance ?? 250_000
  );
  const [globalApiEnabled, setGlobalApiEnabled] = useState<boolean>(
    budget?.globalApiEnabled ?? true
  );

  const [rolloverOpen, setRolloverOpen] = useState(false);
  const [nextBillingPeriod, setNextBillingPeriod] = useState<string>(
    computeNextMonthPeriod(budget?.billingPeriod || '')
  );
  const [rolloverReason, setRolloverReason] = useState('Monthly billing period rollover');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sliderAmount, setSliderAmount] = useState<number>(50_000);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [capacityWarningModal, setCapacityWarningModal] = useState<{
    projectedTotal: number;
    pendingOp: 'assign' | 'increase';
  } | null>(null);

  useEffect(() => {
    if (!budget) return;
    setPlatformPool(budget.totalBudgetTokens);
    setDefaultAllowance(budget.defaultUserAllowance);
    setMaxIndivAllowance(budget.maxIndividualAllowance);
    setGlobalApiEnabled(budget.globalApiEnabled);
    setNextBillingPeriod(computeNextMonthPeriod(budget.billingPeriod));
  }, [budget]);

  const combinedAllocations = useMemo(
    () => users.reduce((sum, u) => sum + (u.allocation?.allocatedTokens ?? 0), 0),
    [users]
  );

  const isOverAllocated = combinedAllocations > platformPool;
  const isCustomSlider = !BULK_PRESETS.some((p) => p.value === sliderAmount);
  const sliderPct =
    maxIndivAllowance > 0 ? Math.min(100, (sliderAmount / maxIndivAllowance) * 100) : 0;

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 2600);
  };

  const handleSaveGlobalSettings = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await adminService.updatePlatformBudget({
        totalBudgetTokens: platformPool,
        defaultUserAllowance: defaultAllowance,
        maxIndividualAllowance: maxIndivAllowance,
        globalApiEnabled,
      });
      await onRefresh();
      showToast('Global platform capacity & access policy saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save global settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRollover = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await adminService.rolloverBillingPeriod({
        nextBillingPeriod: nextBillingPeriod.trim(),
        reason: rolloverReason.trim() || 'Scheduled billing period rollover',
        resetUserUsage: true,
      });
      setRolloverOpen(false);
      await onRefresh();
      showToast(`Rolled over billing period to ${nextBillingPeriod.trim()}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to roll over billing period.');
    } finally {
      setSaving(false);
    }
  };

  const executeBulk = async (
    operation: 'assign' | 'increase' | 'decrease' | 'reset_usage',
    bypassCapacityCheck = false
  ) => {
    if (selectedIds.length === 0) return;

    if (!bypassCapacityCheck && (operation === 'assign' || operation === 'increase')) {
      const projected = users.reduce((sum, u) => {
        const currentLimit = u.allocation?.allocatedTokens ?? 0;
        if (!selectedIds.includes(u.id)) return sum + currentLimit;
        return sum + (operation === 'assign' ? sliderAmount : currentLimit + sliderAmount);
      }, 0);

      if (projected > platformPool) {
        setCapacityWarningModal({ projectedTotal: projected, pendingOp: operation });
        return;
      }
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await usageService.bulkUpdateLimits({
        userIds: selectedIds,
        operation,
        amount: sliderAmount,
      });
      await onRefresh();
      showToast(`Applied ${operation.replace('_', ' ')} to ${selectedIds.length} user(s).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk operation failed.');
    } finally {
      setSaving(false);
    }
  };

  const toggleAll = () => {
    if (selectedIds.length === users.length) setSelectedIds([]);
    else setSelectedIds(users.map((u) => u.id));
  };

  return (
    <div className="space-y-5">
      <div
        className={`rounded border p-4 flex flex-wrap items-start justify-between gap-3 ${
          isOverAllocated
            ? 'bg-[#FFC46B]/10 border-[#FFC46B]/50'
            : 'bg-[#1C2732] border-[#344252]'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              isOverAllocated ? 'text-[#FFC46B]' : 'text-[#5DD6C0]'
            }`}
          />
          <div className="text-xs">
            <div className="font-semibold text-[#F4F0E8]">
              {isOverAllocated
                ? 'CAPACITY OVER-ALLOCATION WARNING'
                : 'CAPACITY GOVERNANCE ALIGNED'}
            </div>
            <p className="text-[#A6B0BB] mt-0.5">
              Combined user limits ({formatTokenCount(combinedAllocations)} tok) vs Platform
              Token Pool ({formatTokenCount(platformPool)} tok) vs Actual Claude Spend (
              {formatUSD(budget?.actualSpendUsd ?? 0)} / {formatUSD(budget?.monthlyBudgetUsd ?? 0)}
              ).
            </p>
          </div>
        </div>
        {statusMessage && (
          <span className="inline-flex items-center gap-1.5 text-xs font-mono-num text-[#5DD6C0]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {statusMessage}
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded border border-[#FF5F63]/50 bg-[#FF5F63]/10 text-xs text-[#F4F0E8]">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6 rounded bg-[#1C2732] border border-[#344252] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#344252] pb-3">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#FF8A45]" />
              <h2 className="font-display font-semibold text-sm text-[#F4F0E8]">
                GLOBAL PLATFORM SETTINGS
              </h2>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={globalApiEnabled}
              onClick={() => setGlobalApiEnabled((v) => !v)}
              className={`inline-flex items-center gap-2 px-2.5 py-1 rounded border text-[10.5px] font-mono-num ${
                globalApiEnabled
                  ? 'border-[#5DD6C0]/45 bg-[#5DD6C0]/10 text-[#5DD6C0]'
                  : 'border-[#FF5F63]/45 bg-[#FF5F63]/10 text-[#FF5F63]'
              }`}
            >
              <span>{globalApiEnabled ? 'GLOBAL API: ON' : 'GLOBAL API: PAUSED'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                Total Platform Token Pool
              </label>
              <input
                type="number"
                min={0}
                step={50_000}
                value={platformPool}
                onChange={(e) => setPlatformPool(Math.max(0, Number(e.target.value)))}
                className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                Default User Allowance
              </label>
              <input
                type="number"
                min={0}
                step={5_000}
                value={defaultAllowance}
                onChange={(e) => setDefaultAllowance(Math.max(0, Number(e.target.value)))}
                className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                Max Individual Allowance
              </label>
              <input
                type="number"
                min={1_000}
                step={10_000}
                value={maxIndivAllowance}
                onChange={(e) => setMaxIndivAllowance(Math.max(1_000, Number(e.target.value)))}
                className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                Active Billing Period
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 rounded bg-[#111820] border border-[#344252] px-3 py-2 text-xs font-mono-num text-[#FF8A45]">
                  {budget?.billingPeriod || '—'}
                </div>
                <button
                  type="button"
                  onClick={() => setRolloverOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded border border-[#5DD6C0]/50 bg-[#5DD6C0]/10 text-[10.5px] font-mono-num text-[#5DD6C0] hover:bg-[#5DD6C0]/20"
                >
                  <CalendarSync className="w-3.5 h-3.5" />
                  ROLLOVER
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveGlobalSettings()}
            className="w-full py-2 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs hover:bg-[#ff9c63] disabled:opacity-50 transition-colors"
          >
            {saving ? 'SAVING...' : 'Save Global Policy'}
          </button>
        </div>

        <div className="xl:col-span-6 rounded bg-[#1C2732] border border-[#344252] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#344252] pb-3">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#FF8A45]" />
              <h2 className="font-display font-semibold text-sm text-[#F4F0E8]">
                BULK USER ALLOCATION SLIDER
              </h2>
            </div>
            <span className="text-[10.5px] font-mono-num px-2 py-0.5 rounded bg-[#111820] border border-[#344252] text-[#5DD6C0]">
              {selectedIds.length} SELECTED
            </span>
          </div>

          <div className="flex items-baseline justify-between bg-[#111820] border border-[#344252] rounded px-3 py-2">
            <div>
              <div className="text-[9.5px] font-mono-num text-[#728090]">SLIDER AMOUNT</div>
              <div className="font-mono-num text-xl font-semibold text-[#FF8A45]">
                {formatTokenCount(sliderAmount)}
              </div>
            </div>
            <div className="text-right text-[10.5px] font-mono-num text-[#A6B0BB]">
              {maxIndivAllowance > 0
                ? `${((sliderAmount / maxIndivAllowance) * 100).toFixed(1)}% OF MAX`
                : '0%'}
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={maxIndivAllowance}
            step={5000}
            value={sliderAmount}
            onChange={(e) => setSliderAmount(Number(e.target.value))}
            aria-label="Bulk token allocation slider"
            style={{
              background: `linear-gradient(to right, #FF8A45 0%, #FF8A45 ${sliderPct}%, #344252 ${sliderPct}%, #344252 100%)`,
            }}
            className="obsidian-slider"
          />

          <div className="grid grid-cols-5 gap-1.5">
            {BULK_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setSliderAmount(p.value)}
                className={`py-1.5 rounded text-[10.5px] font-mono-num border ${
                  sliderAmount === p.value
                    ? 'bg-[#FF8A45]/15 border-[#FF8A45] text-[#FF8A45] font-semibold'
                    : 'bg-[#111820] border-[#344252] text-[#A6B0BB]'
                }`}
              >
                {p.label}
              </button>
            ))}
            <span
              className={`py-1.5 rounded text-[10.5px] font-mono-num border text-center ${
                isCustomSlider
                  ? 'bg-[#FF8A45]/15 border-[#FF8A45] text-[#FF8A45] font-semibold'
                  : 'bg-[#111820] border-[#344252]/60 text-[#728090]'
              }`}
            >
              Custom
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            <button
              type="button"
              disabled={selectedIds.length === 0 || saving}
              onClick={() => void executeBulk('assign')}
              className="py-2 px-2.5 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs disabled:opacity-40"
            >
              Assign Limit
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || saving}
              onClick={() => void executeBulk('increase')}
              className="py-2 px-2.5 rounded border border-[#344252] bg-[#151E27] hover:border-[#5DD6C0] text-xs font-mono-num text-[#F4F0E8] disabled:opacity-40"
            >
              + Increase
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || saving}
              onClick={() => void executeBulk('decrease')}
              className="py-2 px-2.5 rounded border border-[#344252] bg-[#151E27] hover:border-[#FFC46B] text-xs font-mono-num text-[#F4F0E8] disabled:opacity-40"
            >
              - Decrease
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || saving}
              onClick={() => void executeBulk('reset_usage')}
              className="py-2 px-2.5 rounded border border-[#344252] bg-[#151E27] hover:border-[#FF5F63] text-xs font-mono-num text-[#FFC46B] disabled:opacity-40"
            >
              Reset Usage
            </button>
          </div>
        </div>
      </div>

      <div className="rounded bg-[#1C2732] border border-[#344252] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#344252] flex items-center justify-between">
          <h2 className="font-display font-semibold text-xs uppercase tracking-wider text-[#F4F0E8]">
            INDIVIDUAL USER ALLOCATION MATRIX
          </h2>
          <span className="text-[10.5px] font-mono-num text-[#A6B0BB]">
            COMBINED: {formatTokenCount(combinedAllocations)} / {formatTokenCount(platformPool)} TOK
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[780px]">
            <thead className="bg-[#151E27] text-[10px] font-mono-num uppercase text-[#A6B0BB]">
              <tr>
                <th className="px-3.5 py-2.5 w-9">
                  <input
                    type="checkbox"
                    checked={users.length > 0 && selectedIds.length === users.length}
                    onChange={toggleAll}
                    aria-label="Select all users"
                    className="accent-[#FF8A45]"
                  />
                </th>
                <th className="px-3.5 py-2.5 font-medium">User</th>
                <th className="px-3.5 py-2.5 font-medium">Assigned Limit</th>
                <th className="px-3.5 py-2.5 font-medium">Used / Remaining</th>
                <th className="px-3.5 py-2.5 font-medium">API Cost</th>
                <th className="px-3.5 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#344252]/70">
              {users.map((u) => {
                const limit = u.allocation?.allocatedTokens ?? 0;
                const used = u.allocation?.usedTokens ?? 0;
                const cost = u.allocation?.usedCostUsd ?? 0;
                return (
                  <tr key={u.id} className="hover:bg-[#253240]/50">
                    <td className="px-3.5 py-2.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(u.id)}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]
                          )
                        }
                        aria-label={`Select ${u.fullName}`}
                        className="accent-[#FF8A45]"
                      />
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium text-[#F4F0E8]">{u.fullName}</div>
                      <div className="text-[10.5px] font-mono-num text-[#728090]">{u.email}</div>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono-num font-semibold text-[#F4F0E8]">
                      {formatTokenCount(limit)}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <TokenProgressBar usedTokens={used} allocatedTokens={limit} compact />
                    </td>
                    <td className="px-3.5 py-2.5 font-mono-num text-[#5DD6C0]">
                      {formatUSD(cost)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono-num uppercase text-[10.5px] text-[#A6B0BB]">
                      {u.status}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {rolloverOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="w-full max-w-md rounded bg-[#1C2732] border border-[#344252] p-5 space-y-4 shadow-2xl">
            <div className="border-b border-[#344252] pb-3">
              <div className="text-[10px] font-mono-num uppercase text-[#5DD6C0]">
                BILLING CYCLE ARCHIVE &amp; RESET
              </div>
              <h3 className="font-display font-semibold text-sm text-[#F4F0E8] mt-0.5">
                Roll Over Billing Period
              </h3>
            </div>
            <p className="text-xs text-[#A6B0BB] leading-relaxed">
              Archives the current period ({budget?.billingPeriod}:{' '}
              {formatUSD(budget?.actualSpendUsd ?? 0)},{' '}
              {formatTokenCount(budget?.consumedTokens ?? 0)} tokens) into a historical snapshot
              and resets current-period counters to zero for the new period while preserving
              lifetime totals.
            </p>
            <form onSubmit={handleRollover} className="space-y-3">
              <div>
                <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                  Next Billing Period (YYYY-MM)
                </label>
                <input
                  type="text"
                  required
                  value={nextBillingPeriod}
                  onChange={(e) => setNextBillingPeriod(e.target.value)}
                  placeholder="2027-01"
                  className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                  Audit Reason
                </label>
                <input
                  type="text"
                  value={rolloverReason}
                  onChange={(e) => setRolloverReason(e.target.value)}
                  className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] focus:outline-none"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRolloverOpen(false)}
                  className="px-3 py-1.5 rounded border border-[#344252] text-xs text-[#A6B0BB]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded bg-[#5DD6C0] text-[#111820] font-display font-semibold text-xs disabled:opacity-50"
                >
                  {saving ? 'ROLLING OVER...' : 'Archive & Start New Period'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(capacityWarningModal)}
        title="Allocation Exceeds Platform Capacity"
        description={
          capacityWarningModal
            ? `Projected combined allocations (${formatTokenCount(
                capacityWarningModal.projectedTotal
              )} tokens) exceed your configured platform token budget (${formatTokenCount(
                platformPool
              )} tokens). Proceed anyway or cancel to raise the global capacity first.`
            : ''
        }
        confirmLabel="Proceed Anyway"
        tone="warning"
        onCancel={() => setCapacityWarningModal(null)}
        onConfirm={async () => {
          if (capacityWarningModal) {
            const op = capacityWarningModal.pendingOp;
            setCapacityWarningModal(null);
            await executeBulk(op, true);
          }
        }}
      />
    </div>
  );
};
