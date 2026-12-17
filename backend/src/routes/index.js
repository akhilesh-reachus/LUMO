import { Router } from 'express';
import { checkDatabaseConnection } from '../config/database.js';
import { ERROR_CODES } from '../constants/errors.js';
import { apiRateLimiter } from '../middleware/rateLimiter.js';
import { authRouter } from './auth.routes.js';

const apiRouter = Router();

apiRouter.get('/health', async (_req, res) => {
  try {
    await checkDatabaseConnection();
    res.status(200).json({
      success: true,
      data: {
        status: 'ok',
        database: 'connected',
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

apiRouter.use(apiRateLimiter);
apiRouter.use('/auth', authRouter);

export { apiRouter };
