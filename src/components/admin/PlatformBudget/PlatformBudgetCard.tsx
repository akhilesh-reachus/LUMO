import React from 'react';
import { AlertTriangle, DollarSign, ShieldAlert } from 'lucide-react';
import type { PlatformBudgetInfo } from '../../../types';
import { formatUSD } from '../../../utils/tokenCalculations';

interface PlatformBudgetCardProps {
  budget: PlatformBudgetInfo;
  onConfigureClick?: () => void;
}

export const PlatformBudgetCard: React.FC<PlatformBudgetCardProps> = ({
  budget,
  onConfigureClick,
}) => {
  const pct = budget.percentageConsumed;
  const severity = pct >= 90 ? 'critical' : pct >= 75 ? 'warning' : 'normal';

  const barColor =
    severity === 'critical'
      ? 'bg-[#FF5F63]'
      : severity === 'warning'
      ? 'bg-[#FFC46B]'
      : 'bg-[#5DD6C0]';

  const accentText =
    severity === 'critical'
      ? 'text-[#FF5F63]'
      : severity === 'warning'
      ? 'text-[#FFC46B]'
      : 'text-[#5DD6C0]';

  return (
    <div className="rounded bg-[#1C2732] border border-[#344252] p-4 sm:p-5 flex flex-col justify-between space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#A6B0BB]">
            ANTHROPIC CLAUDE API CAP · {budget.billingPeriod}
          </div>
          <h2 className="font-display font-semibold text-sm text-[#F4F0E8] mt-0.5 flex items-center gap-1.5">
            <DollarSign className="w-4 h-4 text-[#FF8A45]" />
            PLATFORM MONTHLY BUDGET
          </h2>
        </div>

        {onConfigureClick && (
          <button
            type="button"
            onClick={onConfigureClick}
            className="px-2.5 py-1 rounded border border-[#344252] bg-[#151E27] hover:border-[#FF8A45]/60 text-[10.5px] font-mono-num text-[#F4F0E8] transition-colors"
          >
            CONFIGURE
          </button>
        )}
      </div>

      {/* Primary Budget Readout */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="bg-[#151E27] border border-[#344252]/70 rounded p-3">
          <div className="text-[9.5px] font-mono-num text-[#A6B0BB]">MONTHLY CAP</div>
          <div className="mt-1 font-mono-num text-lg sm:text-xl font-semibold text-[#F4F0E8]">
            {formatUSD(budget.monthlyBudgetUSD)}
          </div>
        </div>
        <div className="bg-[#151E27] border border-[#344252]/70 rounded p-3">
          <div className="text-[9.5px] font-mono-num text-[#A6B0BB]">ACTUAL SPEND</div>
          <div className="mt-1 font-mono-num text-lg sm:text-xl font-semibold text-[#FF8A45]">
            {formatUSD(budget.actualSpendUSD)}
          </div>
        </div>
        <div className="bg-[#151E27] border border-[#344252]/70 rounded p-3">
          <div className="text-[9.5px] font-mono-num text-[#A6B0BB]">REMAINING</div>
          <div className={`mt-1 font-mono-num text-lg sm:text-xl font-semibold ${accentText}`}>
            {formatUSD(budget.remainingBudgetUSD)}
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div>
        <div className="flex items-center justify-between text-[11px] font-mono-num mb-1.5">
          <span className="text-[#A6B0BB]">BUDGET CONSUMPTION</span>
          <span className={accentText}>{pct.toFixed(1)}% CONSUMED</span>
        </div>
        <div className="relative h-2.5 w-full rounded-sm bg-[#111820] border border-[#344252] overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${barColor}`}
            style={{ width: `${Math.min(100, pct)}%` }}
          />
          {[50, 75, 90].map((mark) => (
            <span
              key={mark}
              aria-hidden="true"
              style={{ left: `${mark}%` }}
              className="absolute top-0 bottom-0 w-px bg-[#F4F0E8]/20"
            />
          ))}
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] font-mono-num">
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#111820] border border-[#344252]/60">
            <span className="text-[#728090]">INPUT COST</span>
            <span className="text-[#F4F0E8]">${budget.inputCostUSD.toFixed(2)}</span>
          </div>
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#111820] border border-[#344252]/60">
            <span className="text-[#728090]">OUTPUT COST</span>
            <span className="text-[#F4F0E8]">${budget.outputCostUSD.toFixed(2)}</span>
          </div>
        </div>
      </div>

      {/* 90% Warning / 100% Block Notice */}
      {pct >= 100 ? (
        <div className="flex items-start gap-2 p-2.5 rounded bg-[#FF5F63]/12 border border-[#FF5F63]/45 text-[11px] text-[#F4F0E8]">
          <ShieldAlert className="w-4 h-4 text-[#FF5F63] shrink-0 mt-0.5" />
          <span>
            <strong>100% Budget Exhausted:</strong> Backend is blocking new Claude API requests
            until budget cap is raised.
          </span>
        </div>
      ) : pct >= 90 ? (
        <div className="flex items-start gap-2 p-2.5 rounded bg-[#FFC46B]/12 border border-[#FFC46B]/45 text-[11px] text-[#F4F0E8]">
          <AlertTriangle className="w-4 h-4 text-[#FFC46B] shrink-0 mt-0.5" />
          <span>
            <strong>90%+ Budget Threshold:</strong> Platform expenditure is nearing the monthly
            internal ceiling.
          </span>
        </div>
      ) : (
        <div className="text-[10.5px] font-mono-num text-[#728090]">
          Internal application spending limit; distinct from Anthropic account-level billing.
        </div>
      )}
    </div>
  );
};
