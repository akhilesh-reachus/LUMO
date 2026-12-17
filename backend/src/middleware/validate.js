import { AppError, ERROR_CODES } from '../constants/errors.js';

/**
 * Validates req.body, req.query, and req.params against Zod schemas.
 * Stores parsed results on req.validated so Express 5 read-only getters (e.g. req.query) are never mutated.
 */
export function validate({ body, query, params } = {}) {
  return (req, _res, next) => {
    try {
      const validated = {};

      if (params) {
        validated.params = params.parse(req.params);
      }
      if (query) {
        validated.query = query.parse(req.query);
      }
      if (body) {
        validated.body = body.parse(req.body ?? {});
      }

      req.validated = validated;
      next();
    } catch (error) {
      if (error?.name === 'ZodError') {
        const details = error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        return next(
          new AppError('Request validation failed', {
            statusCode: 400,
            code: ERROR_CODES.VALIDATION_ERROR,
            details,
          })
        );
      }
      return next(error);
    }
  };
}
