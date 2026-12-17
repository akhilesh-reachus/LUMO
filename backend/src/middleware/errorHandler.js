import { AppError, ERROR_CODES } from '../constants/errors.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(req, _res, next) {
  next(
    new AppError(`Route not found: ${req.method} ${req.originalUrl}`, {
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    })
  );
}

export function errorHandler(err, req, res, _next) {
  if (res.headersSent) {
    logger.error('Error occurred after headers sent', {
      method: req.method,
      path: req.originalUrl,
      error: err.message,
    });
    return;
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  if (err?.type === 'entity.parse.failed' && err?.status === 400) {
    return res.status(400).json({
      success: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Malformed JSON request body',
      },
    });
  }

  if (err?.code === 11000) {
    return res.status(409).json({
      success: false,
      error: {
        code: ERROR_CODES.CONFLICT,
        message: 'A record with that unique value already exists',
      },
    });
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({
      success: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid identifier format',
      },
    });
  }

  if (err?.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Document validation failed',
      },
    });
  }

  logger.error('Unhandled server error', {
    method: req.method,
    path: req.originalUrl,
    name: err?.name,
    message: err?.message,
    ...(env.NODE_ENV !== 'production' ? { stack: err?.stack } : {}),
  });

  return res.status(500).json({
    success: false,
    error: {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'An unexpected internal error occurred',
    },
  });
}
