import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PlatformOverviewResponse, UsageRangeFilter } from '../../../types';
import { formatCompactTokens, formatTokenCount } from '../../../utils/tokenCalculations';

interface UsageGraphProps {
  data: PlatformOverviewResponse['timeSeries'];
  range: UsageRangeFilter;
  onRangeChange: (range: UsageRangeFilter) => void;
  height?: number;
}

const RANGES: { id: UsageRangeFilter; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7d' },
  { id: '30d', label: 'Last 30d' },
  { id: 'cycle', label: 'Cycle' },
];

export const UsageGraph: React.FC<UsageGraphProps> = ({
  data,
  range,
  onRangeChange,
  height = 240,
}) => {
  const [mode, setMode] = useState<'tokens' | 'cost'>('tokens');

  return (
    <div className="rounded bg-[#1C2732] border border-[#344252] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <div className="text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#A6B0BB]">
            PLATFORM TELEMETRY STREAM
          </div>
          <h2 className="font-display font-semibold text-sm text-[#F4F0E8] mt-0.5">
            {mode === 'tokens'
              ? 'INPUT VS OUTPUT TOKEN CONSUMPTION'
              : 'CLAUDE API EXPENDITURE & REMAINING BUDGET'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded bg-[#111820] border border-[#344252] p-0.5">
            <button
              type="button"
              onClick={() => setMode('tokens')}
              className={`px-2.5 py-1 rounded-[2px] text-[10.5px] font-mono-num transition-colors ${
                mode === 'tokens'
                  ? 'bg-[#FF8A45] text-[#111820] font-semibold'
                  : 'text-[#A6B0BB] hover:text-[#F4F0E8]'
              }`}
            >
              TOKENS
            </button>
            <button
              type="button"
              onClick={() => setMode('cost')}
              className={`px-2.5 py-1 rounded-[2px] text-[10.5px] font-mono-num transition-colors ${
                mode === 'cost'
                  ? 'bg-[#5DD6C0] text-[#111820] font-semibold'
                  : 'text-[#A6B0BB] hover:text-[#F4F0E8]'
              }`}
            >
              USD SPEND
            </button>
          </div>

          <div className="flex items-center rounded bg-[#111820] border border-[#344252] p-0.5">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onRangeChange(r.id)}
                className={`px-2 py-1 rounded-[2px] text-[10.5px] font-mono-num transition-colors ${
                  range === r.id
                    ? 'bg-[#253240] text-[#F4F0E8] font-semibold'
                    : 'text-[#A6B0BB] hover:text-[#F4F0E8]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          {mode === 'tokens' ? (
            <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="mgOrangeGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#FF8A45" stopOpacity={0.5} />
                  <stop offset="95%" stopColor="#FF8A45" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="mgMintGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#5DD6C0" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#5DD6C0" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#344252" strokeOpacity={0.4} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#A6B0BB', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                axisLine={{ stroke: '#344252' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v: number) => formatCompactTokens(v)}
                tick={{ fill: '#A6B0BB', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#111820',
                  borderColor: '#344252',
                  borderRadius: '4px',
                  fontSize: '11px',
                  fontFamily: 'JetBrains Mono',
                }}
                formatter={(value: number, name: string) => [
                  formatTokenCount(value),
                  name === 'inputTokens' ? 'Input Tokens' : 'Output Tokens',
                ]}
              />
              <Area
                type="monotone"
                dataKey="inputTokens"
                stackId="1"
                stroke="#FF8A45"
                strokeWidth={2}
                fill="url(#mgOrangeGrad)"
                animationDuration={450}
              />
              <Area
                type="monotone"
                dataKey="outputTokens"
                stackId="1"
                stroke="#5DD6C0"
                strokeWidth={2}
                fill="url(#mgMintGrad)"
                animationDuration={450}
              />
            </AreaChart>
          ) : (
            <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="#344252" strokeOpacity={0.4} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#A6B0BB', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                axisLine={{ stroke: '#344252' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v: number) => `$${v}`}
                tick={{ fill: '#A6B0BB', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#111820',
                  borderColor: '#344252',
                  borderRadius: '4px',
                  fontSize: '11px',
                  fontFamily: 'JetBrains Mono',
                }}
                formatter={(value: number, name: string) => [
                  `$${Number(value).toFixed(2)}`,
                  name === 'costUSD' ? 'API Expenditure' : 'Remaining Budget',
                ]}
              />
              <Bar dataKey="costUSD" fill="#FF8A45" radius={[2, 2, 0, 0]} animationDuration={450} />
              <Bar
                dataKey="remainingBudgetUSD"
                fill="#344252"
                radius={[2, 2, 0, 0]}
                animationDuration={450}
              />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Legend */}
      <div className="mt-3 pt-2.5 border-t border-[#344252] flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono-num">
        {mode === 'tokens' ? (
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-[#F4F0E8]">
              <span className="w-2.5 h-2 rounded-[1px] bg-[#FF8A45]" />
              Input Tokens
            </span>
            <span className="flex items-center gap-1.5 text-[#5DD6C0]">
              <span className="w-2.5 h-2 rounded-[1px] bg-[#5DD6C0]" />
              Output Tokens
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-[#FF8A45]">
              <span className="w-2.5 h-2 rounded-[1px] bg-[#FF8A45]" />
              Daily API Cost (USD)
            </span>
            <span className="flex items-center gap-1.5 text-[#A6B0BB]">
              <span className="w-2.5 h-2 rounded-[1px] bg-[#344252]" />
              Remaining Budget (USD)
            </span>
          </div>
        )}
        <span className="text-[#728090]">RANGE: {range.toUpperCase()}</span>
      </div>
    </div>
  );
};
