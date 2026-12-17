import mongoose from 'mongoose';
import { ROLES } from '../constants/enums.js';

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
    isActive: {
      type: Boolean,
      default: true,
      required: true,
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

userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ createdAt: 1 });

userSchema.virtual('tokenAllocation', {
  ref: 'TokenAllocation',
  localField: '_id',
  foreignField: 'userId',
  justOne: true,
});

export const User = mongoose.models.User || mongoose.model('User', userSchema);
