import React from 'react';
import { calculateGaugeMetrics, formatCompactTokens } from '../../../utils/tokenCalculations';

interface TokenProgressBarProps {
  usedTokens: number;
  allocatedTokens: number;
  compact?: boolean;
}

export const TokenProgressBar: React.FC<TokenProgressBarProps> = ({
  usedTokens,
  allocatedTokens,
  compact = false,
}) => {
  const metrics = calculateGaugeMetrics(usedTokens, allocatedTokens);

  const barColor =
    metrics.severity === 'critical'
      ? 'bg-[#FF5F63]'
      : metrics.severity === 'warning'
      ? 'bg-[#FFC46B]'
      : 'bg-[#FF8A45]';

  const textColor =
    metrics.severity === 'critical'
      ? 'text-[#FF5F63]'
      : metrics.severity === 'warning'
      ? 'text-[#FFC46B]'
      : 'text-[#F4F0E8]';

  return (
    <div className={compact ? 'min-w-[140px]' : 'w-full'}>
      <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono-num mb-1">
        <span className={textColor}>
          {formatCompactTokens(metrics.usedTokens)} / {formatCompactTokens(metrics.allocatedTokens)}
        </span>
        <span className={textColor}>{metrics.usagePercentage}%</span>
      </div>
      <div className="h-1.5 w-full rounded-sm bg-[#111820] border border-[#344252] overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${barColor}`}
          style={{ width: `${Math.min(100, metrics.usagePercentage)}%` }}
        />
      </div>
      <div className="mt-1 text-[10px] font-mono-num text-[#728090]">
        {formatCompactTokens(metrics.remainingTokens)} REM
      </div>
    </div>
  );
};
