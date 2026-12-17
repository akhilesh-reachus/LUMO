import mongoose from 'mongoose';

const { Schema } = mongoose;

export const GLOBAL_BUDGET_ID = 'GLOBAL_BUDGET';

const globalBudgetSchema = new Schema(
  {
    _id: {
      type: String,
      default: GLOBAL_BUDGET_ID,
      enum: [GLOBAL_BUDGET_ID],
    },
    monthlyBudgetUsd: {
      type: Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('200.000000'),
      required: true,
    },
    totalBudgetTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    consumedTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    inputTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    outputTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    reservedTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    totalCostUsd: {
      type: Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0.000000'),
      required: true,
    },
    reservedCostUsd: {
      type: Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0.000000'),
      required: true,
    },
    lifetimeConsumedTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    lifetimeCostUsd: {
      type: Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0.000000'),
      required: true,
    },
    defaultUserAllowance: {
      type: Number,
      default: 100_000,
      min: 0,
      required: true,
    },
    maxIndividualAllowance: {
      type: Number,
      default: 250_000,
      min: 1_000,
      required: true,
    },
    globalApiEnabled: {
      type: Boolean,
      default: true,
      required: true,
    },
    billingPeriod: {
      type: String,
      default: () => new Date().toISOString().slice(0, 7),
      maxlength: 32,
      required: true,
    },
    periodStartedAt: {
      type: Date,
      default: () => new Date(),
      required: true,
    },
    alertThresholds: {
      type: [Number],
      default: () => [50, 75, 90, 100],
    },
    lastResetAt: {
      type: Date,
      default: null,
    },
    updatedById: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    collection: 'global_budgets',
    timestamps: true,
  }
);

export const GlobalBudget =
  mongoose.models.GlobalBudget || mongoose.model('GlobalBudget', globalBudgetSchema);
