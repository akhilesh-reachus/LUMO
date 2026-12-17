import { Router } from 'express';
import { checkDatabaseConnection } from '../config/database.js';
import { env, isAnthropicConfigured } from '../config/env.js';
import { ERROR_CODES } from '../constants/errors.js';
import { apiRateLimiter } from '../middleware/rateLimiter.js';
import { adminRouter } from './admin.routes.js';
import { createAuthRouter } from './auth.routes.js';
import { chatRouter } from './chat.routes.js';

export function createApiRouter(options = {}) {
  const router = Router();

  router.get('/health', async (_req, res) => {
    try {
      await checkDatabaseConnection();
      res.status(200).json({
        success: true,
        data: {
          status: 'ok',
          database: 'connected',
          claudeConfigured: isAnthropicConfigured(env),
          timestamp: new Date().toISOString(),
        },
      });
    } catch {
      res.status(503).json({
        success: false,
        error: {
          code: ERROR_CODES.DATABASE_UNAVAILABLE,
          message: 'Database health check failed',
        },
      });
    }
  });

  router.use(apiRateLimiter);
  router.use('/auth', createAuthRouter(options));
  router.use('/chat', chatRouter);
  router.use('/admin', adminRouter);

  return router;
}

export const apiRouter = createApiRouter();
