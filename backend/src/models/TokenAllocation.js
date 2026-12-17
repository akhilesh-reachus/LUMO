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
    reservedTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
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
