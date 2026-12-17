import mongoose from 'mongoose';
import { ALLOCATION_ACTIONS, ALLOCATION_SCOPES } from '../constants/enums.js';

const { Schema } = mongoose;

const tokenAllocationHistorySchema = new Schema(
  {
    targetUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    performedById: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    scope: {
      type: String,
      enum: Object.values(ALLOCATION_SCOPES),
      required: true,
    },
    action: {
      type: String,
      enum: Object.values(ALLOCATION_ACTIONS),
      required: true,
    },
    previousAllocatedTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    newAllocatedTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    previousUsedTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    newUsedTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    deltaTokens: {
      type: Number,
      required: true,
    },
    reason: {
      type: String,
      default: null,
    },
  },
  {
    collection: 'token_allocation_history',
    timestamps: true,
  }
);

tokenAllocationHistorySchema.index({ targetUserId: 1, createdAt: -1 });
tokenAllocationHistorySchema.index({ scope: 1, createdAt: -1 });

export const TokenAllocationHistory =
  mongoose.models.TokenAllocationHistory ||
  mongoose.model('TokenAllocationHistory', tokenAllocationHistorySchema);
