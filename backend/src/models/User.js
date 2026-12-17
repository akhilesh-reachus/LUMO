import mongoose from 'mongoose';
import { ROLES, USER_STATUSES } from '../constants/enums.js';

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 255,
    },
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 64,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
      maxlength: 255,
    },
    role: {
      type: String,
      enum: Object.values(ROLES),
      default: ROLES.MEMBER,
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(USER_STATUSES),
      default: USER_STATUSES.ACTIVE,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    apiAccessEnabled: {
      type: Boolean,
      default: true,
      required: true,
    },
    adminNotes: {
      type: String,
      default: '',
      maxlength: 2000,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    lastActiveAt: {
      type: Date,
      default: null,
    },
    createdById: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    collection: 'users',
    timestamps: true,
  }
);

userSchema.pre('validate', function syncActiveAndStatus() {
  if (this.isModified('status') && !this.isModified('isActive')) {
    this.isActive = this.status === USER_STATUSES.ACTIVE;
  } else if (this.isModified('isActive') && !this.isModified('status')) {
    this.status = this.isActive ? USER_STATUSES.ACTIVE : USER_STATUSES.INACTIVE;
  }
  if (this.status === USER_STATUSES.SUSPENDED) {
    this.isActive = false;
  }
});

userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ status: 1 });
userSchema.index({ createdAt: 1 });

userSchema.virtual('tokenAllocation', {
  ref: 'TokenAllocation',
  localField: '_id',
  foreignField: 'userId',
  justOne: true,
});

export const User = mongoose.models.User || mongoose.model('User', userSchema);
