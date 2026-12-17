import mongoose from 'mongoose';

const { Schema } = mongoose;

const billingCycleSnapshotSchema = new Schema(
  {
    billingPeriod: {
      type: String,
      required: true,
      maxlength: 32,
    },
    periodStartedAt: {
      type: Date,
      required: true,
    },
    periodEndedAt: {
      type: Date,
      required: true,
    },
    monthlyBudgetUsd: {
      type: Schema.Types.Decimal128,
      required: true,
    },
    totalBudgetTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    consumedTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    inputTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    outputTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    totalCostUsd: {
      type: Schema.Types.Decimal128,
      required: true,
    },
    userCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    performedById: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    snapshotType: {
      type: String,
      enum: ['ROLLOVER', 'PLATFORM_RESET'],
      default: 'ROLLOVER',
      required: true,
    },
    reason: {
      type: String,
      default: '',
      maxlength: 500,
    },
  },
  {
    collection: 'billing_cycle_snapshots',
    timestamps: true,
  }
);

billingCycleSnapshotSchema.index({ createdAt: -1 });
billingCycleSnapshotSchema.index({ billingPeriod: 1, createdAt: -1 });

export const BillingCycleSnapshot =
  mongoose.models.BillingCycleSnapshot ||
  mongoose.model('BillingCycleSnapshot', billingCycleSnapshotSchema);
