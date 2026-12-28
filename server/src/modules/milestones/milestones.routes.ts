import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/errors.js';
import * as milestonesController from './milestones.controller.js';
import {
  createMilestoneSchema,
  milestoneIdParamSchema,
  updateMilestoneSchema,
  updateMilestoneStatusSchema,
} from './milestones.schema.js';
import { projectIdParamSchema } from '../projects/projects.schema.js';

export const milestonesRouter = Router();

// This router is mounted at /api, so authentication is applied per route. A global
// router.use(authenticate) would catch unrelated /api paths before the 404 handler.

milestonesRouter.get(
  '/projects/:id/milestones',
  authenticate,
  requirePermission('projects:read'),
  validate(projectIdParamSchema, 'params'),
  asyncHandler(milestonesController.listMilestones),
);

milestonesRouter.post(
  '/projects/:id/milestones',
  authenticate,
  requirePermission('projects:manage'),
  validate(projectIdParamSchema, 'params'),
  validate(createMilestoneSchema),
  asyncHandler(milestonesController.createMilestone),
);

milestonesRouter.patch(
  '/milestones/:id',
  authenticate,
  requirePermission('projects:manage'),
  validate(milestoneIdParamSchema, 'params'),
  validate(updateMilestoneSchema),
  asyncHandler(milestonesController.updateMilestone),
);

milestonesRouter.patch(
  '/milestones/:id/status',
  authenticate,
  requirePermission('projects:manage'),
  validate(milestoneIdParamSchema, 'params'),
  validate(updateMilestoneStatusSchema),
  asyncHandler(milestonesController.updateMilestoneStatus),
);
