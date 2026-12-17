import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { USER_STATUSES } from '../constants/enums.js';
import { AppError, ERROR_CODES } from '../constants/errors.js';
import { User } from '../models/User.js';

/**
 * Authenticates requests via Authorization: Bearer <jwt>, then validates
 * live user existence, active status, and tokenVersion against MongoDB.
 */
export async function authenticateJWT(req, _res, next, { UserModel = User } = {}) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(
      new AppError('Authentication token is required', {
        statusCode: 401,
        code: ERROR_CODES.UNAUTHORIZED,
      })
    );
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(
      new AppError('Authentication token is required', {
        statusCode: 401,
        code: ERROR_CODES.UNAUTHORIZED,
      })
    );
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    const message =
      error.name === 'TokenExpiredError'
        ? 'Authentication token has expired'
        : 'Invalid authentication token';
    return next(
      new AppError(message, {
        statusCode: 401,
        code: ERROR_CODES.UNAUTHORIZED,
      })
    );
  }

  if (!payload || typeof payload !== 'object' || !payload.sub || !mongoose.isValidObjectId(payload.sub)) {
    return next(
      new AppError('Malformed authentication token', {
        statusCode: 401,
        code: ERROR_CODES.UNAUTHORIZED,
      })
    );
  }

  const user = await UserModel.findById(payload.sub)
    .select('email username fullName role status isActive apiAccessEnabled tokenVersion')
    .lean();

  if (!user) {
    return next(
      new AppError('Authenticated user no longer exists', {
        statusCode: 401,
        code: ERROR_CODES.UNAUTHORIZED,
      })
    );
  }

  if (user.status === USER_STATUSES.SUSPENDED) {
    return next(
      new AppError('Your account has been suspended by an administrator.', {
        statusCode: 403,
        code: ERROR_CODES.ACCOUNT_SUSPENDED,
      })
    );
  }

  if (!user.isActive || (user.status && user.status !== USER_STATUSES.ACTIVE)) {
    return next(
      new AppError('Your account has been deactivated. Contact an administrator.', {
        statusCode: 403,
        code: ERROR_CODES.ACCOUNT_DEACTIVATED,
      })
    );
  }

  if (user.tokenVersion !== payload.tv) {
    return next(
      new AppError('Authentication token has been revoked. Please log in again.', {
        statusCode: 401,
        code: ERROR_CODES.TOKEN_REVOKED,
      })
    );
  }

  req.user = {
    id: String(user._id),
    email: user.email,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    status: user.status ?? USER_STATUSES.ACTIVE,
    isActive: true,
    apiAccessEnabled: user.apiAccessEnabled ?? true,
  };

  return next();
}
