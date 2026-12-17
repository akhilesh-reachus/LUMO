import { Router } from 'express';
import {
  changePasswordController,
  getMeController,
  loginController,
} from '../controllers/auth.controller.js';
import { authenticateJWT } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { changePasswordSchema, loginSchema } from '../validators/auth.validator.js';

const authRouter = Router();

authRouter.post('/login', authRateLimiter, validate({ body: loginSchema }), loginController);
authRouter.get('/me', authenticateJWT, getMeController);
authRouter.post(
  '/change-password',
  authenticateJWT,
  validate({ body: changePasswordSchema }),
  changePasswordController
);

export { authRouter };
