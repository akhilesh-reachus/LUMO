import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Globe, Sliders } from 'lucide-react';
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

export const LimitManagementPage: React.FC<LimitManagementPageProps> = ({
  overview,
  users,
  onRefresh,
}) => {
  const budget = overview?.budget;

  const [platformPool, setPlatformPool] = useState<number>(budget?.tokenAllocation ?? 1_000_000);
  const [defaultAllowance, setDefaultAllowance] = useState<number>(
    budget?.defaultUserAllowance ?? 100_000
  );
  const [maxIndivAllowance, setMaxIndivAllowance] = useState<number>(
    budget?.maxIndividualAllowance ?? 250_000
  );
  const [billingPeriod, setBillingPeriod] = useState<string>(budget?.billingPeriod ?? '2026-12');
  const [globalApiEnabled, setGlobalApiEnabled] = useState<boolean>(
    budget?.globalApiEnabled ?? true
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sliderAmount, setSliderAmount] = useState<number>(50_000);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [capacityWarningModal, setCapacityWarningModal] = useState<{
    projectedTotal: number;
    pendingOp: 'assign' | 'increase';
  } | null>(null);

  const combinedAllocations = useMemo(
    () => users.reduce((sum, u) => sum + u.tokenLimit, 0),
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
    try {
      await adminService.updatePlatformBudget({
        tokenAllocation: platformPool,
        defaultUserAllowance: defaultAllowance,
        maxIndividualAllowance: maxIndivAllowance,
        billingPeriod,
        globalApiEnabled,
      });
      await onRefresh();
      showToast('Global platform capacity & access policy saved.');
    } finally {
      setSaving(false);
    }
  };

  const executeBulk = async (
    operation: 'assign' | 'increase' | 'decrease' | 'reset_usage',
    bypassCapacityCheck = false
  ) => {
    if (selectedIds.length === 0) return;

    // Guard against silently exceeding configured platform capacity
    if (!bypassCapacityCheck && (operation === 'assign' || operation === 'increase')) {
      const projected = users.reduce((sum, u) => {
        if (!selectedIds.includes(u.id)) return sum + u.tokenLimit;
        return sum + (operation === 'assign' ? sliderAmount : u.tokenLimit + sliderAmount);
      }, 0);

      if (projected > platformPool) {
        setCapacityWarningModal({ projectedTotal: projected, pendingOp: operation });
        return;
      }
    }

    setSaving(true);
    try {
      await usageService.bulkUpdateLimits({
        userIds: selectedIds,
        operation,
        amount: sliderAmount,
      });
      await onRefresh();
      showToast(`Applied ${operation.replace('_', ' ')} to ${selectedIds.length} user(s).`);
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
      {/* Capacity Distinction & Over-Allocation Alert */}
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
              {formatUSD(budget?.actualSpendUSD ?? 0)} / {formatUSD(budget?.monthlyBudgetUSD ?? 200)}).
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

      {/* Global Platform Settings + Bulk Slider */}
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
                Total Platform Token Budget
              </label>
              <input
                type="number"
                min={50_000}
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
                min={10_000}
                step={10_000}
                value={maxIndivAllowance}
                onChange={(e) => setMaxIndivAllowance(Math.max(10_000, Number(e.target.value)))}
                className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                Monthly Usage Period
              </label>
              <input
                type="text"
                value={billingPeriod}
                onChange={(e) => setBillingPeriod(e.target.value)}
                className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
              />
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

        {/* Bulk Allocation Slider */}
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

      {/* Individual Allocation Table */}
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
              {users.map((u) => (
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
                      aria-label={`Select ${u.name}`}
                      className="accent-[#FF8A45]"
                    />
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="font-medium text-[#F4F0E8]">{u.name}</div>
                    <div className="text-[10.5px] font-mono-num text-[#728090]">{u.email}</div>
                  </td>
                  <td className="px-3.5 py-2.5 font-mono-num font-semibold text-[#F4F0E8]">
                    {formatTokenCount(u.tokenLimit)}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <TokenProgressBar
                      usedTokens={u.totalTokens}
                      allocatedTokens={u.tokenLimit}
                      compact
                    />
                  </td>
                  <td className="px-3.5 py-2.5 font-mono-num text-[#5DD6C0]">
                    {formatUSD(u.totalCostUSD)}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono-num uppercase text-[10.5px] text-[#A6B0BB]">
                    {u.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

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
