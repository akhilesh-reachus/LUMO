export function formatTokenCount(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString('en-US');
}

export function formatCompactTokens(value: number): string {
  const safe = Math.max(0, Math.round(value));
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(2)}M`;
  if (safe >= 1_000) return `${(safe / 1_000).toFixed(safe % 1000 === 0 ? 0 : 1)}K`;
  return String(safe);
}

export function formatUSD(value: number): string {
  return `$${Math.max(0, value).toFixed(2)}`;
}

export interface GaugeMetrics {
  usedTokens: number;
  allocatedTokens: number;
  remainingTokens: number;
  usagePercentage: number;
  severity: 'normal' | 'warning' | 'critical';
}

export function calculateGaugeMetrics(usedTokens: number, allocatedTokens: number): GaugeMetrics {
  const safeUsed = Math.max(0, Math.round(usedTokens));
  const safeAllocated = Math.max(0, Math.round(allocatedTokens));
  const remainingTokens = Math.max(safeAllocated - safeUsed, 0);

  let usagePercentage = 0;
  if (safeAllocated > 0) {
    usagePercentage = Math.min(100, Number(((safeUsed / safeAllocated) * 100).toFixed(1)));
  } else if (safeUsed > 0) {
    usagePercentage = 100;
  }

  let severity: 'normal' | 'warning' | 'critical' = 'normal';
  if (usagePercentage >= 90 || (safeAllocated === 0 && safeUsed > 0)) {
    severity = 'critical';
  } else if (usagePercentage >= 75) {
    severity = 'warning';
  }

  return {
    usedTokens: safeUsed,
    allocatedTokens: safeAllocated,
    remainingTokens,
    usagePercentage,
    severity,
  };
}
