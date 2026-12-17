import React, { useState } from 'react';
import { BellRing, CheckCircle2, Cpu, DollarSign, ShieldAlert } from 'lucide-react';
import { PlatformBudgetCard } from '../../../components/admin/PlatformBudget/PlatformBudgetCard';
import { StatCard } from '../../../components/admin/StatCard/StatCard';
import { UsageGraph } from '../../../components/admin/UsageGraph/UsageGraph';
import { adminService } from '../../../services/adminService';
import type {
  AdminUserRecord,
  PlatformOverviewResponse,
  UsageRangeFilter,
} from '../../../types';
import { formatTokenCount, formatUSD } from '../../../utils/tokenCalculations';

interface TokenAnalyticsPageProps {
  overview: PlatformOverviewResponse | null;
  users: AdminUserRecord[];
  range: UsageRangeFilter;
  onRangeChange: (r: UsageRangeFilter) => void;
  onRefresh: () => Promise<void>;
  onSelectUser: (id: string) => void;
}

const BUDGET_THRESHOLDS = [50, 75, 90, 100];

export const TokenAnalyticsPage: React.FC<TokenAnalyticsPageProps> = ({
  overview,
  users,
  range,
  onRangeChange,
  onRefresh,
  onSelectUser,
}) => {
  const [savingThreshold, setSavingThreshold] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!overview) {
    return (
      <div className="p-6 text-xs font-mono-num text-[#A6B0BB]">
        LOADING CLAUDE API ANALYTICS...
      </div>
    );
  }

  const { budget, modelBreakdown, timeSeries } = overview;

  const toggleBudgetThreshold = async (threshold: number) => {
    setSavingThreshold(true);
    const current = new Set(budget.alertThresholds);
    if (current.has(threshold)) current.delete(threshold);
    else current.add(threshold);

    const next = Array.from(current).sort((a, b) => a - b);
    await adminService.updatePlatformBudget({ alertThresholds: next });
    await onRefresh();
    setSavingThreshold(false);
    setFeedback(`Updated budget alert thresholds: ${next.join('%, ')}%`);
    setTimeout(() => setFeedback(null), 2400);
  };

  const sortedBySpend = [...users].sort((a, b) => b.totalCostUSD - a.totalCostUSD);

  return (
    <div className="space-y-5">
      {/* Budget KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard
          label="Monthly Budget"
          value={formatUSD(budget.monthlyBudgetUSD)}
          sublabel="INTERNAL APP CAP"
          icon={<DollarSign className="w-3.5 h-3.5" />}
        />
        <StatCard
          label="Actual Expenditure"
          value={formatUSD(budget.actualSpendUSD)}
          sublabel={`${budget.percentageConsumed}% CONSUMED`}
          tone="orange"
        />
        <StatCard
          label="Remaining Budget"
          value={formatUSD(budget.remainingBudgetUSD)}
          sublabel="UNTIL HARD BLOCK"
          tone={budget.percentageConsumed >= 90 ? 'critical' : 'mint'}
        />
        <StatCard
          label="Input Token Cost"
          value={`$${budget.inputCostUSD.toFixed(2)}`}
          sublabel="MODEL-WEIGHTED"
        />
        <StatCard
          label="Output Token Cost"
          value={`$${budget.outputCostUSD.toFixed(2)}`}
          sublabel="MODEL-WEIGHTED"
        />
      </div>

      {/* Budget Card + Alert Threshold Config */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7">
          <PlatformBudgetCard budget={budget} />
        </div>

        <div className="xl:col-span-5 rounded bg-[#1C2732] border border-[#344252] p-4 sm:p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#FF8A45]" />
                <h2 className="font-display font-semibold text-sm text-[#F4F0E8]">
                  CLAUDE BUDGET THRESHOLD ALERTS
                </h2>
              </div>
              {budget.percentageConsumed >= 100 && (
                <span className="text-[10px] font-mono-num px-2 py-0.5 rounded bg-[#FF5F63]/15 text-[#FF5F63] border border-[#FF5F63]/40">
                  REQUESTS BLOCKED
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-[#A6B0BB] leading-relaxed">
              Configure automated expenditure alerts. At 90% a prominent warning is raised;
              at 100% the backend blocks new Claude API requests until budget is raised.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {BUDGET_THRESHOLDS.map((t) => {
              const enabled = budget.alertThresholds.includes(t);
              const reached = budget.percentageConsumed >= t;
              return (
                <button
                  key={t}
                  type="button"
                  disabled={savingThreshold}
                  onClick={() => void toggleBudgetThreshold(t)}
                  className={`flex items-center justify-between px-3 py-2.5 rounded border text-left transition-colors ${
                    enabled
                      ? reached
                        ? 'bg-[#253240] border-[#FFC46B]/60'
                        : 'bg-[#151E27] border-[#344252] hover:border-[#FF8A45]/50'
                      : 'bg-[#111820] border-[#344252]/50 opacity-55'
                  }`}
                >
                  <div>
                    <div
                      className={`font-mono-num text-xs font-semibold ${
                        t >= 90 ? 'text-[#FF5F63]' : t >= 75 ? 'text-[#FFC46B]' : 'text-[#FF8A45]'
                      }`}
                    >
                      {t}% BUDGET
                    </div>
                    <div className="text-[10px] font-mono-num text-[#A6B0BB]">
                      {reached && enabled ? 'REACHED' : enabled ? 'ARMED' : 'DISABLED'}
                    </div>
                  </div>
                  <span
                    className={`w-8 h-4 rounded-full p-0.5 flex items-center transition-colors ${
                      enabled ? 'bg-[#FF8A45] justify-end' : 'bg-[#344252] justify-start'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-[#111820]" />
                  </span>
                </button>
              );
            })}
          </div>

          {feedback ? (
            <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-[#5DD6C0]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{feedback}</span>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-[11px] font-mono-num text-[#728090]">
              <ShieldAlert className="w-3.5 h-3.5 text-[#FF8A45] shrink-0 mt-0.5" />
              <span>
                Pricing is computed per model (Sonnet 4, 3.7 Sonnet, Opus 4, 3.5 Haiku)
                including prompt-cache usage when present.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Expenditure & Token Graph */}
      <UsageGraph
        data={timeSeries}
        range={range}
        onRangeChange={onRangeChange}
        height={250}
      />

      {/* Model-Wise Expenditure + Per-User Spend Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 rounded bg-[#1C2732] border border-[#344252] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#344252] flex items-center justify-between">
            <h2 className="font-display font-semibold text-xs uppercase tracking-wider text-[#F4F0E8] flex items-center gap-2">
              <Cpu className="w-3.5 h-3.5 text-[#FF8A45]" />
              MODEL-WISE CLAUDE EXPENDITURE
            </h2>
            <span className="text-[10px] font-mono-num text-[#728090]">PER-MODEL PRICING</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#151E27] text-[10px] font-mono-num uppercase text-[#A6B0BB]">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">Claude Model</th>
                  <th className="px-3.5 py-2.5 font-medium">Input Tok</th>
                  <th className="px-3.5 py-2.5 font-medium">Output Tok</th>
                  <th className="px-3.5 py-2.5 font-medium">In Cost</th>
                  <th className="px-3.5 py-2.5 font-medium">Out Cost</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Total USD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#344252]/70">
                {modelBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-xs font-mono-num text-[#728090]">
                      No Claude API usage recorded yet.
                    </td>
                  </tr>
                ) : (
                  modelBreakdown.map((m) => (
                    <tr key={m.modelId} className="hover:bg-[#253240]/50">
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-[#F4F0E8]">{m.label}</div>
                        <div className="text-[10px] font-mono-num text-[#728090]">{m.modelId}</div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-num text-[#A6B0BB]">
                        {formatTokenCount(m.inputTokens)}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-num text-[#A6B0BB]">
                        {formatTokenCount(m.outputTokens)}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-num text-[#F4F0E8]">
                        ${m.inputCostUSD.toFixed(2)}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-num text-[#F4F0E8]">
                        ${m.outputCostUSD.toFixed(2)}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-num font-semibold text-[#FF8A45] text-right">
                        ${m.totalCostUSD.toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 rounded bg-[#1C2732] border border-[#344252] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#344252] flex items-center justify-between">
            <h2 className="font-display font-semibold text-xs uppercase tracking-wider text-[#F4F0E8]">
              PER-USER API EXPENDITURE
            </h2>
            <span className="text-[10px] font-mono-num text-[#728090]">TOP SEATS</span>
          </div>
          <div className="divide-y divide-[#344252]/70 max-h-[320px] overflow-y-auto">
            {sortedBySpend.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => onSelectUser(u.id)}
                className="w-full text-left px-4 py-2.5 hover:bg-[#253240]/60 flex items-center justify-between gap-2 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#F4F0E8] truncate">{u.name}</div>
                  <div className="text-[10.5px] font-mono-num text-[#728090]">
                    {formatTokenCount(u.totalTokens)} TOK
                  </div>
                </div>
                <div className="font-mono-num text-xs font-semibold text-[#5DD6C0] shrink-0">
                  {formatUSD(u.totalCostUSD)}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
