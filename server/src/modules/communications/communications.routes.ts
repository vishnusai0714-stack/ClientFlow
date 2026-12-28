import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/errors.js';
import * as communicationsController from './communications.controller.js';
import {
  communicationIdParamSchema,
  createCommunicationSchema,
  listCommunicationsQuerySchema,
  updateCommunicationSchema,
} from './communications.schema.js';

export const communicationsRouter = Router();

communicationsRouter.use(authenticate);

communicationsRouter.get(
  '/',
  requirePermission('communications:read'),
  validate(listCommunicationsQuerySchema, 'query'),
  asyncHandler(communicationsController.listCommunications),
);

// All roles may log communication for records they can access; the service enforces it.
communicationsRouter.post(
  '/',
  requirePermission('communications:read'),
  validate(createCommunicationSchema),
  asyncHandler(communicationsController.createCommunication),
);

communicationsRouter.get(
  '/:id',
  requirePermission('communications:read'),
  validate(communicationIdParamSchema, 'params'),
  asyncHandler(communicationsController.getCommunication),
);

communicationsRouter.patch(
  '/:id',
  requirePermission('communications:read'),
  validate(communicationIdParamSchema, 'params'),
  validate(updateCommunicationSchema),
  asyncHandler(communicationsController.updateCommunication),
);
