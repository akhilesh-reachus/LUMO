import mongoose from 'mongoose';
import { MESSAGE_FEEDBACK, MESSAGE_ROLES, MESSAGE_STATUSES } from '../constants/enums.js';

const { Schema } = mongoose;

const messageSchema = new Schema(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: Object.values(MESSAGE_ROLES),
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    model: {
      type: String,
      default: null,
      maxlength: 100,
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
    cacheCreationTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    cacheReadTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    totalTokens: {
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
    feedback: {
      type: String,
      enum: [...Object.values(MESSAGE_FEEDBACK), null],
      default: null,
    },
    status: {
      type: String,
      enum: Object.values(MESSAGE_STATUSES),
      default: MESSAGE_STATUSES.COMPLETED,
      required: true,
    },
    stopReason: {
      type: String,
      default: null,
      maxlength: 64,
    },
    errorCode: {
      type: String,
      default: null,
      maxlength: 64,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    requestId: {
      type: String,
      default: null,
      maxlength: 128,
    },
  },
  {
    collection: 'messages',
    timestamps: true,
  }
);

messageSchema.index({ conversationId: 1, createdAt: 1 });
messageSchema.index({ userId: 1, role: 1, createdAt: -1 });
messageSchema.index({ status: 1 });
messageSchema.index({ content: 'text' });

export const Message = mongoose.models.Message || mongoose.model('Message', messageSchema);
