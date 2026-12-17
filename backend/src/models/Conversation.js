import mongoose from 'mongoose';

const { Schema } = mongoose;

const conversationSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    model: {
      type: String,
      required: true,
      maxlength: 100,
    },
    systemPrompt: {
      type: String,
      default: null,
    },
    starred: {
      type: Boolean,
      default: false,
      required: true,
    },
    totalInputTokens: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    totalOutputTokens: {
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
    totalCostUsd: {
      type: Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0.000000'),
      required: true,
    },
    messageCount: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    isArchived: {
      type: Boolean,
      default: false,
      required: true,
    },
    deletedByUserAt: {
      type: Date,
      default: null,
    },
    lastMessageAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'conversations',
    timestamps: true,
  }
);

conversationSchema.index({ userId: 1, deletedByUserAt: 1, lastMessageAt: -1 });
conversationSchema.index({ createdAt: 1 });

export const Conversation =
  mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema);
