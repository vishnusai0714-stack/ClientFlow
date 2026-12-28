import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/errors.js';
import { authLimiter, refreshLimiter } from '../../middleware/rateLimit.js';
import * as authController from './auth.controller.js';
import { loginSchema, sessionIdParamSchema } from './auth.schema.js';

export const authRouter = Router();

authRouter.post('/login', authLimiter, validate(loginSchema), asyncHandler(authController.login));
authRouter.post('/refresh', refreshLimiter, asyncHandler(authController.refresh));
authRouter.post('/logout', asyncHandler(authController.logout));

authRouter.get('/me', authenticate, asyncHandler(authController.me));
authRouter.post('/logout-all', authenticate, asyncHandler(authController.logoutAll));
authRouter.get('/sessions', authenticate, asyncHandler(authController.listSessions));
authRouter.delete(
  '/sessions/:id',
  authenticate,
  validate(sessionIdParamSchema, 'params'),
  asyncHandler(authController.revokeSession),
);
