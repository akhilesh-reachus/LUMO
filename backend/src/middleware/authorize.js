import { AppError, ERROR_CODES } from '../constants/errors.js';

/**
 * Enforces role-based authorization using req.user populated by authenticateJWT.
 */
export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(
        new AppError('Authentication required', {
          statusCode: 401,
          code: ERROR_CODES.UNAUTHORIZED,
        })
      );
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action', {
          statusCode: 403,
          code: ERROR_CODES.FORBIDDEN,
        })
      );
    }

    return next();
  };
}
