import { NOTIFICATION_SEVERITIES } from '../constants/enums.js';
import { GLOBAL_BUDGET_ID, GlobalBudget } from '../models/GlobalBudget.js';
import { Notification } from '../models/Notification.js';
import { TokenAllocation } from '../models/TokenAllocation.js';
import { User } from '../models/User.js';
import { toUsdNumber } from '../utils/serialize.js';

export async function createNotificationIfNotRecent(
  {
    type,
    severity = NOTIFICATION_SEVERITIES.INFO,
    title,
    message,
    userId = null,
    billingPeriod = null,
    dedupeWindowMs = 300_000,
  },
  { NotificationModel = Notification } = {}
) {
  const cutoff = new Date(Date.now() - dedupeWindowMs);
  const query = {
    type,
    userId: userId || null,
    dismissed: false,
    createdAt: { $gt: cutoff },
  };
  if (billingPeriod) {
    query.billingPeriod = billingPeriod;
  }

  const existing = await NotificationModel.findOne(query).lean();
  if (existing) return null;

  return NotificationModel.create({
    type,
    severity,
    title,
    message,
    userId: userId || null,
    billingPeriod: billingPeriod || null,
  });
}

/**
 * Evaluates user and platform budget alert thresholds after usage settlement.
 */
export async function evaluateUsageThresholds(
  userId,
  {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    GlobalBudgetModel = GlobalBudget,
    NotificationModel = Notification,
  } = {}
) {
  const [user, alloc, budget] = await Promise.all([
    UserModel.findById(userId).select('fullName email').lean(),
    TokenAllocationModel.findOne({ userId }).lean(),
    GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).lean(),
  ]);

  const billingPeriod = budget?.billingPeriod ?? alloc?.billingPeriod ?? null;

  if (user && alloc && alloc.allocatedTokens > 0) {
    const pct = (alloc.usedTokens / alloc.allocatedTokens) * 100;
    const thresholds = [...(alloc.warningThresholds || [50, 75, 90, 100])].sort((a, b) => b - a);
    const crossed = thresholds.find((t) => pct >= t);
    if (crossed !== undefined) {
      await createNotificationIfNotRecent(
        {
          type: `user_${crossed}`,
          severity:
            crossed >= 90
              ? NOTIFICATION_SEVERITIES.CRITICAL
              : crossed >= 75
              ? NOTIFICATION_SEVERITIES.WARNING
              : NOTIFICATION_SEVERITIES.INFO,
          title:
            crossed >= 100
              ? 'User Reached 100% Token Limit'
              : `User Crossed ${crossed}% Token Threshold`,
          message: `${user.fullName} (${user.email}) has used ${alloc.usedTokens.toLocaleString()} / ${alloc.allocatedTokens.toLocaleString()} tokens (${pct.toFixed(1)}%).`,
          userId,
          billingPeriod,
        },
        { NotificationModel }
      );
    }
  }

  if (budget) {
    const monthlyBudgetUsd = toUsdNumber(budget.monthlyBudgetUsd);
    const actualSpendUsd = toUsdNumber(budget.totalCostUsd);
    if (monthlyBudgetUsd > 0) {
      const budgetPct = (actualSpendUsd / monthlyBudgetUsd) * 100;
      const bThresholds = [...(budget.alertThresholds || [50, 75, 90, 100])].sort((a, b) => b - a);
      const crossedBudget = bThresholds.find((t) => budgetPct >= t);
      if (crossedBudget !== undefined) {
        await createNotificationIfNotRecent(
          {
            type: crossedBudget >= 100 ? 'budget_exhausted' : `budget_${crossedBudget}`,
            severity:
              crossedBudget >= 90
                ? NOTIFICATION_SEVERITIES.CRITICAL
                : crossedBudget >= 75
                ? NOTIFICATION_SEVERITIES.WARNING
                : NOTIFICATION_SEVERITIES.INFO,
            title:
              crossedBudget >= 100
                ? 'Platform Claude API Budget Exhausted'
                : `Platform Budget Reached ${crossedBudget}%`,
            message: `Actual Claude expenditure is $${actualSpendUsd.toFixed(2)} of $${monthlyBudgetUsd.toFixed(2)} (${budgetPct.toFixed(1)}%).`,
            billingPeriod,
          },
          { NotificationModel }
        );
      }
    }
  }
}
