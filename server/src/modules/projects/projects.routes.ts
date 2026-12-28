import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/errors.js';
import * as projectsController from './projects.controller.js';
import {
  createProjectSchema,
  listProjectsQuerySchema,
  projectIdParamSchema,
  setProjectTeamSchema,
  updateProjectSchema,
} from './projects.schema.js';

export const projectsRouter = Router();

projectsRouter.use(authenticate);

projectsRouter.get(
  '/',
  requirePermission('projects:read'),
  validate(listProjectsQuerySchema, 'query'),
  asyncHandler(projectsController.listProjects),
);

projectsRouter.post(
  '/',
  requirePermission('projects:manage'),
  validate(createProjectSchema),
  asyncHandler(projectsController.createProject),
);

projectsRouter.get(
  '/:id',
  requirePermission('projects:read'),
  validate(projectIdParamSchema, 'params'),
  asyncHandler(projectsController.getProject),
);

projectsRouter.patch(
  '/:id',
  requirePermission('projects:manage'),
  validate(projectIdParamSchema, 'params'),
  validate(updateProjectSchema),
  asyncHandler(projectsController.updateProject),
);

projectsRouter.patch(
  '/:id/archive',
  requirePermission('projects:manage'),
  validate(projectIdParamSchema, 'params'),
  asyncHandler(projectsController.archiveProject),
);

projectsRouter.patch(
  '/:id/restore',
  requirePermission('projects:manage'),
  validate(projectIdParamSchema, 'params'),
  asyncHandler(projectsController.restoreProject),
);

projectsRouter.get(
  '/:id/team',
  requirePermission('projects:read'),
  validate(projectIdParamSchema, 'params'),
  asyncHandler(projectsController.getProjectTeam),
);

projectsRouter.put(
  '/:id/team',
  requirePermission('team:assign'),
  validate(projectIdParamSchema, 'params'),
  validate(setProjectTeamSchema),
  asyncHandler(projectsController.setProjectTeam),
);
