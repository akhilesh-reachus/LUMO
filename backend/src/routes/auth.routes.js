import { Router } from 'express';
import { env } from '../config/env.js';
import {
  changePasswordController,
  getAuthConfigController,
  getMeController,
  loginController,
  registerController,
} from '../controllers/auth.controller.js';
import { authenticateJWT } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
} from '../validators/auth.validator.js';

export function createAuthRouter({
  allowPublicRegistration = env.ALLOW_PUBLIC_REGISTRATION,
} = {}) {
  const router = Router();

  router.get('/config', getAuthConfigController);
  router.post('/login', authRateLimiter, validate({ body: loginSchema }), loginController);

  if (allowPublicRegistration) {
    router.post(
      '/register',
      authRateLimiter,
      validate({ body: registerSchema }),
      registerController
    );
  }

  router.get('/me', authenticateJWT, getMeController);
  router.post(
    '/change-password',
    authenticateJWT,
    validate({ body: changePasswordSchema }),
    changePasswordController
  );

  return router;
}

export const authRouter = createAuthRouter();
