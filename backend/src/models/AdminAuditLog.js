import mongoose from 'mongoose';

const { Schema } = mongoose;

const adminAuditLogSchema = new Schema(
  {
    adminId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    adminName: {
      type: String,
      default: '',
      maxlength: 120,
    },
    targetUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    targetUserName: {
      type: String,
      default: null,
      maxlength: 120,
    },
    action: {
      type: String,
      required: true,
      maxlength: 64,
    },
    resourceType: {
      type: String,
      required: true,
      maxlength: 64,
    },
    resourceId: {
      type: String,
      default: null,
      maxlength: 128,
    },
    previousValue: {
      type: String,
      default: '',
      maxlength: 512,
    },
    newValue: {
      type: String,
      default: '',
      maxlength: 512,
    },
    details: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    ipAddress: {
      type: String,
      default: null,
      maxlength: 64,
    },
    userAgent: {
      type: String,
      default: null,
      maxlength: 512,
    },
  },
  {
    collection: 'admin_audit_logs',
    timestamps: true,
  }
);

adminAuditLogSchema.index({ adminId: 1, createdAt: -1 });
adminAuditLogSchema.index({ targetUserId: 1, createdAt: -1 });
adminAuditLogSchema.index({ action: 1, createdAt: -1 });
adminAuditLogSchema.index({ createdAt: -1 });

export const AdminAuditLog =
  mongoose.models.AdminAuditLog || mongoose.model('AdminAuditLog', adminAuditLogSchema);
