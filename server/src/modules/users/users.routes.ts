import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/errors.js';
import { validate } from '../../middleware/validate.js';
import * as usersController from './users.controller.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  userIdParamSchema,
} from './users.schema.js';

export const usersRouter = Router();

usersRouter.use(authenticate);

usersRouter.get(
  '/',
  requirePermission('users:read'),
  validate(listUsersQuerySchema, 'query'),
  asyncHandler(usersController.listUsers),
);

// Active users that ADMIN and MANAGER can assign to work. Declared before /:id.
usersRouter.get(
  '/assignable',
  requirePermission('team:assign'),
  asyncHandler(usersController.listAssignableUsers),
);

usersRouter.post(
  '/',
  requirePermission('users:create'),
  validate(createUserSchema),
  asyncHandler(usersController.createUser),
);

usersRouter.get(
  '/:id',
  requirePermission('users:read'),
  validate(userIdParamSchema, 'params'),
  asyncHandler(usersController.getUser),
);

usersRouter.patch(
  '/:id',
  requirePermission('users:update'),
  validate(userIdParamSchema, 'params'),
  validate(updateUserSchema),
  asyncHandler(usersController.updateUser),
);

usersRouter.post(
  '/:id/deactivate',
  requirePermission('users:deactivate'),
  validate(userIdParamSchema, 'params'),
  asyncHandler(usersController.deactivateUser),
);

usersRouter.post(
  '/:id/activate',
  requirePermission('users:update'),
  validate(userIdParamSchema, 'params'),
  asyncHandler(usersController.activateUser),
);
