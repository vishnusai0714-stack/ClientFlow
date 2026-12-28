import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/errors.js';
import * as clientsController from './clients.controller.js';
import {
  clientIdParamSchema,
  createClientSchema,
  listClientsQuerySchema,
  setAssignmentsSchema,
  updateClientSchema,
} from './clients.schema.js';

export const clientsRouter = Router();

clientsRouter.use(authenticate);

clientsRouter.get(
  '/',
  requirePermission('clients:read'),
  validate(listClientsQuerySchema, 'query'),
  asyncHandler(clientsController.listClients),
);

// Declared before /:id so that "industries" is not read as an id.
clientsRouter.get(
  '/industries',
  requirePermission('clients:read'),
  asyncHandler(clientsController.listIndustries),
);

clientsRouter.post(
  '/',
  requirePermission('clients:manage'),
  validate(createClientSchema),
  asyncHandler(clientsController.createClient),
);

clientsRouter.get(
  '/:id',
  requirePermission('clients:read'),
  validate(clientIdParamSchema, 'params'),
  asyncHandler(clientsController.getClient),
);

clientsRouter.patch(
  '/:id',
  requirePermission('clients:manage'),
  validate(clientIdParamSchema, 'params'),
  validate(updateClientSchema),
  asyncHandler(clientsController.updateClient),
);

clientsRouter.patch(
  '/:id/archive',
  requirePermission('clients:archive'),
  validate(clientIdParamSchema, 'params'),
  asyncHandler(clientsController.archiveClient),
);

clientsRouter.patch(
  '/:id/restore',
  requirePermission('clients:restore'),
  validate(clientIdParamSchema, 'params'),
  asyncHandler(clientsController.restoreClient),
);

clientsRouter.get(
  '/:id/assignments',
  requirePermission('clients:read'),
  validate(clientIdParamSchema, 'params'),
  asyncHandler(clientsController.listAssignments),
);

clientsRouter.put(
  '/:id/assignments',
  requirePermission('clients:assign'),
  validate(clientIdParamSchema, 'params'),
  validate(setAssignmentsSchema),
  asyncHandler(clientsController.setAssignments),
);
