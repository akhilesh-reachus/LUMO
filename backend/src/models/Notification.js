import mongoose from 'mongoose';
import { NOTIFICATION_SEVERITIES } from '../constants/enums.js';

const { Schema } = mongoose;

const notificationSchema = new Schema(
  {
    type: {
      type: String,
      required: true,
      maxlength: 64,
    },
    severity: {
      type: String,
      enum: Object.values(NOTIFICATION_SEVERITIES),
      default: NOTIFICATION_SEVERITIES.INFO,
      required: true,
    },
    title: {
      type: String,
      required: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: true,
      maxlength: 1000,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    billingPeriod: {
      type: String,
      default: null,
      maxlength: 32,
    },
    isRead: {
      type: Boolean,
      default: false,
      required: true,
    },
    dismissed: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  {
    collection: 'notifications',
    timestamps: true,
  }
);

notificationSchema.index({ dismissed: 1, createdAt: -1 });
notificationSchema.index({ type: 1, userId: 1, billingPeriod: 1, dismissed: 1 });

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
