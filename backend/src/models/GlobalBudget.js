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
