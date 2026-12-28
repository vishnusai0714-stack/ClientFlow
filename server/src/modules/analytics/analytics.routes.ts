import type { Request } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { ANALYTICS_RANGE_PRESETS, analyticsRangeQuerySchema } from './analytics.period.js';
import * as analyticsService from './analytics.service.js';

const actorFrom = (req: Request) => {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
};

const clientAnalyticsQuerySchema = analyticsRangeQuerySchema.extend({
  industry: z.string().trim().max(100).optional(),
});

export const analyticsRouter = Router();
analyticsRouter.use(authenticate);

const allow = requirePermission('analytics:read');

analyticsRouter.get(
  '/overview',
  allow,
  validate(analyticsRangeQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as { range?: (typeof ANALYTICS_RANGE_PRESETS)[number]; from?: string; to?: string };
    sendSuccess(res, await analyticsService.getOverviewAnalytics(actorFrom(req), query));
  }),
);

analyticsRouter.get(
  '/clients',
  allow,
  validate(clientAnalyticsQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as {
      range?: (typeof ANALYTICS_RANGE_PRESETS)[number];
      from?: string;
      to?: string;
      industry?: string;
    };
    sendSuccess(res, await analyticsService.getClientAnalytics(actorFrom(req), query));
  }),
);

analyticsRouter.get(
  '/enquiries',
  allow,
  validate(analyticsRangeQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as { range?: (typeof ANALYTICS_RANGE_PRESETS)[number]; from?: string; to?: string };
    sendSuccess(res, await analyticsService.getEnquiryAnalytics(actorFrom(req), query));
  }),
);

analyticsRouter.get(
  '/projects',
  allow,
  validate(analyticsRangeQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as { range?: (typeof ANALYTICS_RANGE_PRESETS)[number]; from?: string; to?: string };
    sendSuccess(res, await analyticsService.getProjectAnalytics(actorFrom(req), query));
  }),
);

analyticsRouter.get(
  '/team',
  allow,
  validate(analyticsRangeQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as { range?: (typeof ANALYTICS_RANGE_PRESETS)[number]; from?: string; to?: string };
    sendSuccess(res, await analyticsService.getTeamAnalytics(actorFrom(req), query));
  }),
);

analyticsRouter.get(
  '/financial',
  allow,
  validate(analyticsRangeQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as { range?: (typeof ANALYTICS_RANGE_PRESETS)[number]; from?: string; to?: string };
    sendSuccess(res, await analyticsService.getFinancialAnalytics(actorFrom(req), query));
  }),
);
