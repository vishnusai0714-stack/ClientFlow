import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/errors.js';
import * as enquiriesController from './enquiries.controller.js';
import {
  convertEnquirySchema,
  createEnquirySchema,
  enquiryIdParamSchema,
  listEnquiriesQuerySchema,
  updateEnquirySchema,
  updateEnquiryStatusSchema,
} from './enquiries.schema.js';

export const enquiriesRouter = Router();

enquiriesRouter.use(authenticate);

enquiriesRouter.get(
  '/',
  requirePermission('enquiries:read'),
  validate(listEnquiriesQuerySchema, 'query'),
  asyncHandler(enquiriesController.listEnquiries),
);

// ADMIN and MANAGER create enquiries. EMPLOYEE has no enquiries:manage permission.
enquiriesRouter.post(
  '/',
  requirePermission('enquiries:manage'),
  validate(createEnquirySchema),
  asyncHandler(enquiriesController.createEnquiry),
);

enquiriesRouter.get(
  '/:id',
  requirePermission('enquiries:read'),
  validate(enquiryIdParamSchema, 'params'),
  asyncHandler(enquiriesController.getEnquiry),
);

// Employees can reach this route to update internal notes on assigned enquiries.
// The service checks ownership and which fields are allowed for their role.
enquiriesRouter.patch(
  '/:id',
  requirePermission('enquiries:read'),
  validate(enquiryIdParamSchema, 'params'),
  validate(updateEnquirySchema),
  asyncHandler(enquiriesController.updateEnquiry),
);

enquiriesRouter.patch(
  '/:id/status',
  requirePermission('enquiries:read'),
  validate(enquiryIdParamSchema, 'params'),
  validate(updateEnquiryStatusSchema),
  asyncHandler(enquiriesController.updateEnquiryStatus),
);

enquiriesRouter.patch(
  '/:id/archive',
  requirePermission('enquiries:archive'),
  validate(enquiryIdParamSchema, 'params'),
  asyncHandler(enquiriesController.archiveEnquiry),
);

enquiriesRouter.patch(
  '/:id/restore',
  requirePermission('enquiries:restore'),
  validate(enquiryIdParamSchema, 'params'),
  asyncHandler(enquiriesController.restoreEnquiry),
);

enquiriesRouter.post(
  '/:id/convert',
  requirePermission('enquiries:convert'),
  validate(enquiryIdParamSchema, 'params'),
  validate(convertEnquirySchema),
  asyncHandler(enquiriesController.convertEnquiry),
);
