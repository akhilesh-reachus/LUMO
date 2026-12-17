import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useAnimatedNumber } from '../../../hooks/useAnimatedNumber';
import { calculateGaugeMetrics, formatTokenCount } from '../../../utils/tokenCalculations';

interface TokenSpeedometerProps {
  usedTokens: number;
  allocatedTokens: number;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

export const TokenSpeedometer: React.FC<TokenSpeedometerProps> = ({
  usedTokens,
  allocatedTokens,
  title = 'PLATFORM TOKEN SPEEDOMETER',
  subtitle = 'REAL-TIME CONSUMPTION VS CAPACITY',
  compact = false,
}) => {
  const [hovered, setHovered] = useState(false);

  const metrics = useMemo(
    () => calculateGaugeMetrics(usedTokens, allocatedTokens),
    [usedTokens, allocatedTokens]
  );

  const animatedUsed = useAnimatedNumber(metrics.usedTokens);
  const animatedAllocated = useAnimatedNumber(metrics.allocatedTokens);
  const animatedRemaining = useAnimatedNumber(metrics.remainingTokens);
  const animatedPctTenths = useAnimatedNumber(Math.round(metrics.usagePercentage * 10));

  const accentColor =
    metrics.severity === 'critical'
      ? '#FF5F63'
      : metrics.severity === 'warning'
      ? '#FFC46B'
      : '#FF8A45';

  const statusLabel =
    metrics.severity === 'critical'
      ? 'CRITICAL LOAD'
      : metrics.severity === 'warning'
      ? 'ELEVATED LOAD'
      : 'NOMINAL';

  // Semicircle geometry: center (180, 178), radius 128
  const cx = 180;
  const cy = 178;
  const r = 128;
  const arcLength = Math.PI * r; // ~402.12
  const clampedFraction = Math.min(1, Math.max(0, metrics.usagePercentage / 100));
  const dashOffset = arcLength * (1 - clampedFraction);
  const needleRotationDeg = -90 + clampedFraction * 180;

  // Build 21 instrument ticks (0% to 100% in 5% increments)
  const ticks = useMemo(() => {
    const items: Array<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      major: boolean;
      label?: string;
      lx?: number;
      ly?: number;
    }> = [];
    for (let i = 0; i <= 20; i++) {
      const pct = i * 5;
      const angleRad = Math.PI - (pct / 100) * Math.PI;
      const major = pct % 25 === 0;
      const outerR = r - 12;
      const innerR = major ? r - 24 : r - 18;
      const x1 = cx + outerR * Math.cos(angleRad);
      const y1 = cy - outerR * Math.sin(angleRad);
      const x2 = cx + innerR * Math.cos(angleRad);
      const y2 = cy - innerR * Math.sin(angleRad);

      let lx: number | undefined;
      let ly: number | undefined;
      if (major) {
        const labelR = r - 36;
        lx = cx + labelR * Math.cos(angleRad);
        ly = cy - labelR * Math.sin(angleRad);
      }

      items.push({
        x1,
        y1,
        x2,
        y2,
        major,
        label: major ? `${pct}` : undefined,
        lx,
        ly,
      });
    }
    return items;
  }, []);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="relative rounded bg-[#1C2732] border border-[#344252] p-4 sm:p-5 flex flex-col justify-between"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#A6B0BB]">
            {subtitle}
          </div>
          <h2 className="font-display font-semibold text-sm text-[#F4F0E8] mt-0.5">
            {title}
          </h2>
        </div>
        <span
          className="text-[10px] font-mono-num px-2 py-0.5 rounded border"
          style={{
            color: accentColor,
            borderColor: `${accentColor}55`,
            backgroundColor: `${accentColor}16`,
          }}
        >
          {statusLabel}
        </span>
      </div>

      {/* Semicircular Instrument Gauge */}
      <div className={`relative mx-auto w-full ${compact ? 'max-w-[300px]' : 'max-w-[360px]'} mt-2`}>
        <svg
          viewBox="0 0 360 218"
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label={`Token consumption gauge at ${metrics.usagePercentage}%`}
        >
          <defs>
            <filter id="obsidian-gauge-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle ambient radial backing */}
          <path
            d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
            fill="none"
            stroke="#111820"
            strokeWidth="22"
            strokeLinecap="round"
          />

          {/* Base Track */}
          <path
            d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
            fill="none"
            stroke="#253240"
            strokeWidth="14"
            strokeLinecap="round"
          />

          {/* Animated Progress Arc */}
          <motion.path
            d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
            fill="none"
            stroke={accentColor}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            initial={{ strokeDashoffset: arcLength }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
            filter="url(#obsidian-gauge-glow)"
          />

          {/* Instrument Ticks & Labels */}
          {ticks.map((t, idx) => (
            <g key={idx}>
              <line
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={t.major ? '#A6B0BB' : '#344252'}
                strokeWidth={t.major ? 1.6 : 1}
              />
              {t.label && t.lx !== undefined && t.ly !== undefined && (
                <text
                  x={t.lx}
                  y={t.ly + 3}
                  textAnchor="middle"
                  fill="#728090"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {t.label}
                </text>
              )}
            </g>
          ))}

          {/* Animated Needle */}
          <motion.g
            initial={{ rotate: -90 }}
            animate={{ rotate: needleRotationDeg }}
            transition={{ type: 'spring', stiffness: 90, damping: 16 }}
            style={{ originX: `${cx}px`, originY: `${cy}px` }}
          >
            <polygon
              points={`${cx - 3.5},${cy} ${cx},${cy - (r - 22)} ${cx + 3.5},${cy}`}
              fill={accentColor}
            />
            <circle cx={cx} cy={cy} r="9" fill="#111820" stroke={accentColor} strokeWidth="2.5" />
            <circle cx={cx} cy={cy} r="3" fill="#F4F0E8" />
          </motion.g>

          {/* Center Numeric Readout */}
          <text
            x={cx}
            y={cy - 44}
            textAnchor="middle"
            fill="#A6B0BB"
            fontSize="10"
            letterSpacing="2"
            fontFamily="JetBrains Mono, monospace"
          >
            TOKENS USED
          </text>
          <text
            x={cx}
            y={cy - 16}
            textAnchor="middle"
            fill="#F4F0E8"
            fontSize="30"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {(animatedPctTenths / 10).toFixed(1)}%
          </text>
        </svg>

        {/* Exact Hover Tooltip */}
        {hovered && (
          <div className="absolute top-2 right-2 z-20 rounded bg-[#111820]/95 border border-[#344252] px-3 py-2 shadow-xl text-[11px] font-mono-num space-y-1 pointer-events-none">
            <div className="text-[#A6B0BB] uppercase text-[9.5px] tracking-wider">
              EXACT TELEMETRY
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#A6B0BB]">Consumed:</span>
              <span className="text-[#F4F0E8] font-semibold">{formatTokenCount(metrics.usedTokens)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#A6B0BB]">Allocated:</span>
              <span className="text-[#F4F0E8]">{formatTokenCount(metrics.allocatedTokens)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#A6B0BB]">Remaining:</span>
              <span style={{ color: accentColor }}>{formatTokenCount(metrics.remainingTokens)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Metric Triplet */}
      <div className="mt-3 pt-3 border-t border-[#344252] grid grid-cols-3 gap-2 font-mono-num">
        <div className="bg-[#151E27] border border-[#344252]/70 rounded px-2.5 py-2">
          <div className="text-[9.5px] text-[#A6B0BB]">CONSUMED</div>
          <div className="text-xs sm:text-sm font-semibold text-[#F4F0E8] mt-0.5 truncate">
            {formatTokenCount(animatedUsed)}
          </div>
        </div>
        <div className="bg-[#151E27] border border-[#344252]/70 rounded px-2.5 py-2">
          <div className="text-[9.5px] text-[#A6B0BB]">ALLOCATED</div>
          <div className="text-xs sm:text-sm font-semibold text-[#F4F0E8] mt-0.5 truncate">
            {formatTokenCount(animatedAllocated)}
          </div>
        </div>
        <div className="bg-[#151E27] border border-[#344252]/70 rounded px-2.5 py-2">
          <div className="text-[9.5px] text-[#A6B0BB]">REMAINING</div>
          <div
            className="text-xs sm:text-sm font-semibold mt-0.5 truncate"
            style={{ color: accentColor }}
          >
            {formatTokenCount(animatedRemaining)}
          </div>
        </div>
      </div>
    </div>
  );
};
