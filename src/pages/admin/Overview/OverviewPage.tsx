import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  DollarSign,
  MessageSquare,
  ShieldAlert,
  Users,
  Zap,
} from 'lucide-react';
import { PlatformBudgetCard } from '../../../components/admin/PlatformBudget/PlatformBudgetCard';
import { StatCard } from '../../../components/admin/StatCard/StatCard';
import { TokenSpeedometer } from '../../../components/admin/TokenSpeedometer/TokenSpeedometer';
import { UsageGraph } from '../../../components/admin/UsageGraph/UsageGraph';
import type {
  AdminRoute,
  AdminUserRecord,
  PlatformOverviewResponse,
  UsageRangeFilter,
} from '../../../types';
import { formatConversationTimestamp } from '../../../utils/dateGrouping';
import {
  formatCompactTokens,
  formatTokenCount,
  formatUSD,
} from '../../../utils/tokenCalculations';

interface OverviewPageProps {
  overview: PlatformOverviewResponse | null;
  range: UsageRangeFilter;
  onRangeChange: (r: UsageRangeFilter) => void;
  onSelectUser: (userId: string) => void;
  onNavigate: (route: AdminRoute) => void;
}

const ActivityUserList: React.FC<{
  title: string;
  badge: string;
  users: AdminUserRecord[];
  metricRender: (u: AdminUserRecord) => string;
  tone?: 'orange' | 'mint' | 'warning' | 'critical';
  onSelectUser: (id: string) => void;
  emptyText: string;
}> = ({
  title,
  badge,
  users,
  metricRender,
  tone = 'orange',
  onSelectUser,
  emptyText,
}) => {
  const accent =
    tone === 'critical'
      ? 'text-[#FF5F63]'
      : tone === 'warning'
      ? 'text-[#FFC46B]'
      : tone === 'mint'
      ? 'text-[#5DD6C0]'
      : 'text-[#FF8A45]';

  return (
    <div className="rounded bg-[#1C2732] border border-[#344252] p-4 flex flex-col">
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[#344252]">
        <h3 className="font-display font-semibold text-xs uppercase tracking-wider text-[#F4F0E8]">
          {title}
        </h3>
        <span className={`text-[10px] font-mono-num ${accent}`}>{badge}</span>
      </div>

      {users.length === 0 ? (
        <div className="py-6 text-center text-xs font-mono-num text-[#728090]">{emptyText}</div>
      ) : (
        <div className="space-y-1.5">
          {users.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => onSelectUser(u.id)}
              className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 rounded bg-[#151E27] border border-[#344252]/60 hover:border-[#FF8A45]/60 transition-colors group"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#F4F0E8] truncate group-hover:text-[#FF8A45] transition-colors">
                  {u.name}
                </div>
                <div className="text-[10.5px] font-mono-num text-[#728090] truncate">
                  {u.email}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className={`text-[11px] font-mono-num font-semibold ${accent}`}>
                  {metricRender(u)}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#728090] group-hover:text-[#FF8A45]" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const OverviewPage: React.FC<OverviewPageProps> = ({
  overview,
  range,
  onRangeChange,
  onSelectUser,
  onNavigate,
}) => {
  if (!overview) {
    return (
      <div className="p-6 text-xs font-mono-num text-[#A6B0BB]">
        LOADING PLATFORM TELEMETRY...
      </div>
    );
  }

  const { stats, speedometer, budget, timeSeries, activity } = overview;

  return (
    <div className="space-y-5">
      {/* Top-Level Telemetry Strip (All 11 Required Metrics) */}
      <section aria-label="Platform key metrics" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard
          label="Registered / Active"
          value={`${stats.totalUsers} / ${stats.activeUsers}`}
          sublabel="PLATFORM SEATS"
          icon={<Users className="w-3.5 h-3.5" />}
          onClick={() => onNavigate('users')}
        />
        <StatCard
          label="Threads / Messages"
          value={`${stats.totalConversations} / ${stats.totalMessages}`}
          sublabel="ISOLATED SESSIONS"
          icon={<MessageSquare className="w-3.5 h-3.5" />}
          onClick={() => onNavigate('chat-history')}
        />
        <StatCard
          label="Tokens Consumed"
          value={formatCompactTokens(stats.totalTokensConsumed)}
          sublabel={`${formatCompactTokens(stats.totalInputTokens)} IN · ${formatCompactTokens(
            stats.totalOutputTokens
          )} OUT`}
          tone="orange"
          icon={<Zap className="w-3.5 h-3.5" />}
        />
        <StatCard
          label="API Expenditure"
          value={formatUSD(budget.actualSpendUSD)}
          sublabel={`OF ${formatUSD(budget.monthlyBudgetUSD)} BUDGET`}
          tone="mint"
          icon={<DollarSign className="w-3.5 h-3.5" />}
          onClick={() => onNavigate('analytics')}
        />
        <StatCard
          label="Remaining Budget"
          value={formatUSD(budget.remainingBudgetUSD)}
          sublabel={`${(100 - budget.percentageConsumed).toFixed(1)}% AVAILABLE`}
          tone={budget.percentageConsumed >= 90 ? 'critical' : 'default'}
          icon={<Activity className="w-3.5 h-3.5" />}
        />
        <StatCard
          label="Limit Warnings"
          value={`${stats.usersApproachingLimit} / ${stats.usersExceededLimit}`}
          sublabel="APPROACHING / EXCEEDED"
          tone={stats.usersExceededLimit > 0 ? 'critical' : 'warning'}
          icon={
            stats.usersExceededLimit > 0 ? (
              <ShieldAlert className="w-3.5 h-3.5 text-[#FF5F63]" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-[#FFC46B]" />
            )
          }
          onClick={() => onNavigate('users')}
        />
      </section>

      {/* Primary Asymmetric Cluster: Signature Speedometer + $200 Budget Card */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6">
          <TokenSpeedometer
            usedTokens={speedometer.usedTokens}
            allocatedTokens={speedometer.allocatedTokens}
            title="PLATFORM TOKEN SPEEDOMETER"
            subtitle="AGGREGATE CONSUMPTION VS CONFIGURED POOL"
          />
        </div>
        <div className="xl:col-span-6 flex">
          <div className="w-full">
            <PlatformBudgetCard
              budget={budget}
              onConfigureClick={() => onNavigate('settings')}
            />
          </div>
        </div>
      </section>

      {/* Platform Usage Graph */}
      <UsageGraph
        data={timeSeries}
        range={range}
        onRangeChange={onRangeChange}
        height={245}
      />

      {/* User Activity Breakdown */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <ActivityUserList
          title="Highest Consumers"
          badge="TOKENS"
          users={activity.highestConsumers}
          metricRender={(u) => formatCompactTokens(u.totalTokens)}
          tone="orange"
          onSelectUser={onSelectUser}
          emptyText="No usage recorded."
        />
        <ActivityUserList
          title="Most Active"
          badge="RECENCY"
          users={activity.mostActive}
          metricRender={(u) => formatConversationTimestamp(u.lastActiveAt)}
          tone="mint"
          onSelectUser={onSelectUser}
          emptyText="No recent activity."
        />
        <ActivityUserList
          title="Approaching Limit"
          badge="75% - 99%"
          users={activity.approachingLimit}
          metricRender={(u) => `${u.usagePercentage}%`}
          tone="warning"
          onSelectUser={onSelectUser}
          emptyText="No users in warning tier."
        />
        <ActivityUserList
          title="Exceeded / Recent"
          badge={activity.exceedingLimit.length > 0 ? '100% CAP' : 'NEWEST'}
          users={
            activity.exceedingLimit.length > 0
              ? activity.exceedingLimit
              : activity.recentlyRegistered
          }
          metricRender={(u) =>
            activity.exceedingLimit.length > 0
              ? `${formatTokenCount(u.totalTokens)}`
              : formatConversationTimestamp(u.createdAt)
          }
          tone={activity.exceedingLimit.length > 0 ? 'critical' : 'mint'}
          onSelectUser={onSelectUser}
          emptyText="No exceeding users."
        />
      </section>
    </div>
  );
};
