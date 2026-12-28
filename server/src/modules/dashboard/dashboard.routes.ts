import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { asyncHandler, AppError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import * as dashboardService from './dashboard.service.js';

export const dashboardRouter = Router();

dashboardRouter.use(authenticate);

dashboardRouter.get(
  '/summary',
  asyncHandler(async (req, res) => {
    if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    const summary = await dashboardService.getDashboardSummary({
      userId: req.auth.userId,
      role: req.auth.role,
    });
    sendSuccess(res, summary);
  }),
);
