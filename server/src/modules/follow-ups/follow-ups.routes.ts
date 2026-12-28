import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/errors.js';
import * as followUpsController from './follow-ups.controller.js';
import {
  createFollowUpSchema,
  followUpIdParamSchema,
  listFollowUpsQuerySchema,
  updateFollowUpSchema,
  updateFollowUpStatusSchema,
} from './follow-ups.schema.js';

export const followUpsRouter = Router();

followUpsRouter.use(authenticate);

followUpsRouter.get(
  '/',
  requirePermission('follow-ups:read'),
  validate(listFollowUpsQuerySchema, 'query'),
  asyncHandler(followUpsController.listFollowUps),
);

// Declared before /:id so that "summary" is not read as an id.
followUpsRouter.get(
  '/summary',
  requirePermission('follow-ups:read'),
  asyncHandler(followUpsController.getFollowUpSummary),
);

// Employees may create follow-ups for records assigned to them; the service enforces it.
followUpsRouter.post(
  '/',
  requirePermission('follow-ups:read'),
  validate(createFollowUpSchema),
  asyncHandler(followUpsController.createFollowUp),
);

followUpsRouter.get(
  '/:id',
  requirePermission('follow-ups:read'),
  validate(followUpIdParamSchema, 'params'),
  asyncHandler(followUpsController.getFollowUp),
);

// Employees may edit the next action of follow-ups assigned to them; the service enforces it.
followUpsRouter.patch(
  '/:id',
  requirePermission('follow-ups:read'),
  validate(followUpIdParamSchema, 'params'),
  validate(updateFollowUpSchema),
  asyncHandler(followUpsController.updateFollowUp),
);

followUpsRouter.patch(
  '/:id/status',
  requirePermission('follow-ups:read'),
  validate(followUpIdParamSchema, 'params'),
  validate(updateFollowUpStatusSchema),
  asyncHandler(followUpsController.updateFollowUpStatus),
);
