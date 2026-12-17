import mongoose from 'mongoose';
import { TRANSACTION_STATUSES } from '../constants/enums.js';

const { Schema } = mongoose;

const tokenUsageTransactionSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
    },
    userMessageId: {
      type: Schema.Types.ObjectId,
      ref: 'Message',
      default: null,
    },
    assistantMessageId: {
      type: Schema.Types.ObjectId,
      ref: 'Message',
      default: null,
    },
    model: {
      type: String,
      required: true,
      maxlength: 100,
    },
    status: {
      type: String,
      enum: Object.values(TRANSACTION_STATUSES),
      default: TRANSACTION_STATUSES.RESERVED,
      required: true,
    },
    reservedTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    estimatedInputTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    maxOutputTokens: {
      type: Number,
      required: true,
      min: 0,
    },
    actualInputTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    actualOutputTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    actualTotalTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    estimatedCostUsd: {
      type: Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0.000000'),
      required: true,
    },
    anthropicRequestId: {
      type: String,
      default: null,
      maxlength: 128,
    },
    failureReason: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    settledAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'token_usage_transactions',
    timestamps: true,
  }
);

tokenUsageTransactionSchema.index(
  { userMessageId: 1 },
  { unique: true, partialFilterExpression: { userMessageId: { $type: 'objectId' } } }
);
tokenUsageTransactionSchema.index(
  { assistantMessageId: 1 },
  { unique: true, partialFilterExpression: { assistantMessageId: { $type: 'objectId' } } }
);
tokenUsageTransactionSchema.index({ userId: 1, createdAt: -1 });
tokenUsageTransactionSchema.index({ status: 1, expiresAt: 1 });
tokenUsageTransactionSchema.index({ conversationId: 1, createdAt: -1 });

export const TokenUsageTransaction =
  mongoose.models.TokenUsageTransaction ||
  mongoose.model('TokenUsageTransaction', tokenUsageTransactionSchema);
