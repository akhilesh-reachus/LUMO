import mongoose from 'mongoose';

const { Schema } = mongoose;

const tokenAllocationSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    allocatedTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    usedTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    usedInputTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    usedOutputTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    usedCostUsd: {
      type: Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0.000000'),
      required: true,
    },
    reservedTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    billingPeriod: {
      type: String,
      default: () => new Date().toISOString().slice(0, 7),
      maxlength: 32,
      required: true,
    },
    limitEnabled: {
      type: Boolean,
      default: true,
      required: true,
    },
    warningThresholds: {
      type: [Number],
      default: () => [50, 75, 90, 100],
    },
    lifetimeUsedTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    lifetimeInputTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    lifetimeOutputTokens: {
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
    collection: 'token_allocations',
    timestamps: true,
  }
);

export const TokenAllocation =
  mongoose.models.TokenAllocation || mongoose.model('TokenAllocation', tokenAllocationSchema);
