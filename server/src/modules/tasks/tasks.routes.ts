import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/errors.js';
import * as tasksController from './tasks.controller.js';
import {
  createTaskSchema,
  listTasksQuerySchema,
  taskIdParamSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
} from './tasks.schema.js';

export const tasksRouter = Router();

tasksRouter.use(authenticate);

tasksRouter.get(
  '/',
  requirePermission('projects:read'),
  validate(listTasksQuerySchema, 'query'),
  asyncHandler(tasksController.listTasks),
);

tasksRouter.post(
  '/',
  requirePermission('projects:manage'),
  validate(createTaskSchema),
  asyncHandler(tasksController.createTask),
);

tasksRouter.get(
  '/:id',
  requirePermission('projects:read'),
  validate(taskIdParamSchema, 'params'),
  asyncHandler(tasksController.getTask),
);

// Employees may update actual hours on their own tasks; the service enforces it.
tasksRouter.patch(
  '/:id',
  requirePermission('tasks:update'),
  validate(taskIdParamSchema, 'params'),
  validate(updateTaskSchema),
  asyncHandler(tasksController.updateTask),
);

// Employees may move tasks assigned to them; the service enforces it.
tasksRouter.patch(
  '/:id/status',
  requirePermission('tasks:update'),
  validate(taskIdParamSchema, 'params'),
  validate(updateTaskStatusSchema),
  asyncHandler(tasksController.updateTaskStatus),
);
