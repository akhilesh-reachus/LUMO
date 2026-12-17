import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  ALLOCATION_ACTIONS,
  ALLOCATION_SCOPES,
  NOTIFICATION_SEVERITIES,
  ROLES,
  USER_STATUSES,
} from '../constants/enums.js';
import { AppError, ERROR_CODES } from '../constants/errors.js';
import { GLOBAL_BUDGET_ID, GlobalBudget } from '../models/GlobalBudget.js';
import { Notification } from '../models/Notification.js';
import { TokenAllocation } from '../models/TokenAllocation.js';
import { TokenAllocationHistory } from '../models/TokenAllocationHistory.js';
import { User } from '../models/User.js';
import { serializeUser } from '../utils/serialize.js';

// Precomputed valid bcrypt hash used to equalize timing when a user identifier is not found.
const DUMMY_BCRYPT_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu6N.y1r2z8n6qP2oC6gH2N/7oN7sG7yK';

function signAccessToken(user) {
  const userId = String(user._id ?? user.id);
  return jwt.sign(
    {
      sub: userId,
      role: user.role,
      tv: user.tokenVersion,
    },
    env.JWT_SECRET,
    {
      expiresIn: env.JWT_EXPIRES_IN,
      algorithm: 'HS256',
    }
  );
}

export async function resolveUniqueUsername(email, requestedUsername, UserModel = User, session = null) {
  if (requestedUsername && requestedUsername.trim()) {
    return requestedUsername.trim().toLowerCase();
  }
  const base = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .slice(0, 40) || 'user';
  const normalizedBase = base.length >= 3 ? base : `user_${base}`;

  const query = UserModel.findOne({ username: normalizedBase });
  const existing = session ? await query.session(session).lean() : await query.lean();
  if (!existing) return normalizedBase;

  return `${normalizedBase.slice(0, 48)}_${crypto.randomBytes(3).toString('hex')}`;
}

/**
 * Authenticates a user by email or username and issues a Bearer JWT.
 */
export async function loginUser(
  { identifier, password },
  { UserModel = User, TokenAllocationModel = TokenAllocation, NotificationModel = Notification } = {}
) {
  const normalized = identifier.trim().toLowerCase();

  const user = await UserModel.findOne({
    $or: [{ email: normalized }, { username: normalized }],
  })
    .select('+passwordHash')
    .lean();

  if (!user) {
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    throw new AppError('Invalid email/username or password', {
      statusCode: 401,
      code: ERROR_CODES.INVALID_CREDENTIALS,
    });
  }

  const passwordValid = await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) {
    throw new AppError('Invalid email/username or password', {
      statusCode: 401,
      code: ERROR_CODES.INVALID_CREDENTIALS,
    });
  }

  if (user.status === USER_STATUSES.SUSPENDED) {
    if (NotificationModel?.create) {
      await NotificationModel.create({
        type: 'suspended_access',
        severity: NOTIFICATION_SEVERITIES.CRITICAL,
        title: 'Suspended Account Access Attempt',
        message: `Suspended user ${user.fullName} (${user.email}) attempted to sign in.`,
        userId: user._id,
      }).catch(() => {});
    }
    throw new AppError('Your account has been suspended by an administrator. Access denied.', {
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
    });
  }

  if (!user.isActive || (user.status && user.status !== USER_STATUSES.ACTIVE)) {
    throw new AppError('Your account has been deactivated. Contact an administrator.', {
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_DEACTIVATED,
    });
  }

  const now = new Date();
  await UserModel.updateOne(
    { _id: user._id },
    { $set: { lastLoginAt: now, lastActiveAt: now } }
  );
  const tokenAllocation = await TokenAllocationModel.findOne({ userId: user._id }).lean();

  const accessToken = signAccessToken(user);

  return {
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
    user: serializeUser({
      ...user,
      lastLoginAt: now,
      lastActiveAt: now,
      tokenAllocation,
    }),
  };
}

/**
 * Registers a standard MEMBER account when public registration is explicitly enabled.
 */
export async function registerPublicUser(
  { fullName, email, username, password },
  {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    GlobalBudgetModel = GlobalBudget,
    TokenAllocationHistoryModel = TokenAllocationHistory,
    NotificationModel = Notification,
    mongooseInstance = mongoose,
  } = {}
) {
  const normalizedEmail = email.trim().toLowerCase();
  const resolvedUsername = await resolveUniqueUsername(normalizedEmail, username, UserModel);

  const duplicate = await UserModel.findOne({
    $or: [{ email: normalizedEmail }, { username: resolvedUsername }],
  }).lean();

  if (duplicate) {
    throw new AppError('An account with that email or username already exists', {
      statusCode: 409,
      code: ERROR_CODES.CONFLICT,
    });
  }

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  const session = await mongooseInstance.startSession();
  let createdUser;
  let createdAllocation;

  try {
    await session.withTransaction(async () => {
      const budget = await GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).session(session).lean();
      const defaultAllowance = budget?.defaultUserAllowance ?? env.DEFAULT_USER_ALLOCATION_TOKENS;
      const billingPeriod = budget?.billingPeriod ?? new Date().toISOString().slice(0, 7);
      const alertThresholds = budget?.alertThresholds ?? [50, 75, 90, 100];
      const now = new Date();

      const [userDoc] = await UserModel.create(
        [
          {
            email: normalizedEmail,
            username: resolvedUsername,
            fullName: fullName.trim(),
            passwordHash,
            role: ROLES.MEMBER,
            status: USER_STATUSES.ACTIVE,
            isActive: true,
            apiAccessEnabled: true,
            adminNotes: 'Self-registered account.',
            lastLoginAt: now,
            lastActiveAt: now,
          },
        ],
        { session }
      );
      createdUser = userDoc.toObject();

      const [allocDoc] = await TokenAllocationModel.create(
        [
          {
            userId: userDoc._id,
            allocatedTokens: defaultAllowance,
            billingPeriod,
            warningThresholds: alertThresholds,
          },
        ],
        { session }
      );
      createdAllocation = allocDoc.toObject();

      await TokenAllocationHistoryModel.create(
        [
          {
            targetUserId: userDoc._id,
            performedById: userDoc._id,
            scope: ALLOCATION_SCOPES.USER,
            action: ALLOCATION_ACTIONS.ASSIGN,
            previousAllocatedTokens: 0,
            newAllocatedTokens: defaultAllowance,
            previousUsedTokens: 0,
            newUsedTokens: 0,
            deltaTokens: defaultAllowance,
            reason: 'Default allowance assigned on public registration',
          },
        ],
        { session }
      );

      await NotificationModel.create(
        [
          {
            type: 'user_registered',
            severity: NOTIFICATION_SEVERITIES.INFO,
            title: 'New User Registered',
            message: `${createdUser.fullName} (${createdUser.email}) registered with ${defaultAllowance.toLocaleString()} default token allowance.`,
            userId: userDoc._id,
            billingPeriod,
          },
        ],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  const accessToken = signAccessToken(createdUser);

  return {
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
    user: serializeUser({
      ...createdUser,
      tokenAllocation: createdAllocation,
    }),
  };
}

/**
 * Retrieves the currently authenticated user's profile and token allocation.
 */
export async function getAuthenticatedProfile(
  userId,
  { UserModel = User, TokenAllocationModel = TokenAllocation } = {}
) {
  const user = await UserModel.findById(userId).lean();

  if (!user) {
    throw new AppError('User not found', {
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });
  }

  const tokenAllocation = await TokenAllocationModel.findOne({ userId: user._id }).lean();

  return serializeUser({
    ...user,
    tokenAllocation,
  });
}

/**
 * Updates the authenticated user's password and rotates tokenVersion to revoke older JWTs.
 */
export async function changeUserPassword(
  { userId, currentPassword, newPassword },
  { UserModel = User } = {}
) {
  const user = await UserModel.findById(userId).select('+passwordHash').lean();

  if (!user) {
    throw new AppError('User not found', {
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });
  }

  const currentMatches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!currentMatches) {
    throw new AppError('Current password is incorrect', {
      statusCode: 401,
      code: ERROR_CODES.INVALID_CREDENTIALS,
    });
  }

  if (currentPassword === newPassword) {
    throw new AppError('New password must be different from current password', {
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    });
  }

  const newHash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);

  const updated = await UserModel.findByIdAndUpdate(
    user._id,
    {
      $set: { passwordHash: newHash },
      $inc: { tokenVersion: 1 },
    },
    { returnDocument: 'after' }
  ).lean();

  const accessToken = signAccessToken(updated);

  return {
    message: 'Password updated successfully. Previous sessions have been invalidated.',
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
  };
}
