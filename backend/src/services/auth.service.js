import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError, ERROR_CODES } from '../constants/errors.js';
import { TokenAllocation } from '../models/TokenAllocation.js';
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

/**
 * Authenticates a user by email or username and issues a Bearer JWT.
 */
export async function loginUser(
  { identifier, password },
  { UserModel = User, TokenAllocationModel = TokenAllocation } = {}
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

  if (!user.isActive) {
    throw new AppError('Your account has been deactivated. Contact an administrator.', {
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_DEACTIVATED,
    });
  }

  const now = new Date();
  await UserModel.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
  const tokenAllocation = await TokenAllocationModel.findOne({ userId: user._id }).lean();

  const accessToken = signAccessToken(user);

  return {
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
    user: serializeUser({
      ...user,
      lastLoginAt: now,
      tokenAllocation,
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
    { new: true }
  ).lean();

  const accessToken = signAccessToken(updated);

  return {
    message: 'Password updated successfully. Previous sessions have been invalidated.',
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
  };
}
