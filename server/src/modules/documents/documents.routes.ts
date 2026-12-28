import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { Router } from 'express';
import multer from 'multer';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import * as documentsController from './documents.controller.js';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from './documents.files.js';
import {
  createDocumentSchema,
  createDocumentVersionSchema,
  documentFileQuerySchema,
  documentIdParamSchema,
  listDocumentsQuerySchema,
  updateDocumentSchema,
} from './documents.schema.js';

export const documentsRouter = Router();

documentsRouter.use(authenticate);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 20, fieldSize: 32 * 1024 },
});

/** Parse one multipart file and turn multer errors into API errors. */
function uploadSingle(req: Request, res: Response, next: NextFunction): void {
  upload.single('file')(req, res, (error: unknown) => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        const message = `The file is larger than the ${MAX_UPLOAD_MB} MB limit.`;
        next(new AppError(413, 'PAYLOAD_TOO_LARGE', message, [{ path: 'file', message }]));
        return;
      }
      next(new AppError(400, 'VALIDATION_ERROR', 'The upload is not valid.'));
      return;
    }
    next(new AppError(400, 'VALIDATION_ERROR', 'The upload is not valid.'));
  });
}

documentsRouter.get(
  '/',
  requirePermission('documents:read'),
  validate(listDocumentsQuerySchema, 'query'),
  asyncHandler(documentsController.listDocuments),
);

documentsRouter.post(
  '/',
  requirePermission('documents:upload'),
  uploadSingle as RequestHandler,
  validate(createDocumentSchema),
  asyncHandler(documentsController.createDocument),
);

documentsRouter.get(
  '/:id',
  requirePermission('documents:read'),
  validate(documentIdParamSchema, 'params'),
  asyncHandler(documentsController.getDocument),
);

documentsRouter.patch(
  '/:id',
  requirePermission('documents:manage'),
  validate(documentIdParamSchema, 'params'),
  validate(updateDocumentSchema),
  asyncHandler(documentsController.updateDocument),
);

documentsRouter.patch(
  '/:id/archive',
  requirePermission('documents:manage'),
  validate(documentIdParamSchema, 'params'),
  asyncHandler(documentsController.archiveDocument),
);

documentsRouter.patch(
  '/:id/restore',
  requirePermission('documents:manage'),
  validate(documentIdParamSchema, 'params'),
  asyncHandler(documentsController.restoreDocument),
);

documentsRouter.get(
  '/:id/download',
  requirePermission('documents:read'),
  validate(documentIdParamSchema, 'params'),
  validate(documentFileQuerySchema, 'query'),
  asyncHandler(documentsController.downloadDocument),
);

documentsRouter.get(
  '/:id/preview',
  requirePermission('documents:read'),
  validate(documentIdParamSchema, 'params'),
  validate(documentFileQuerySchema, 'query'),
  asyncHandler(documentsController.previewDocument),
);

documentsRouter.get(
  '/:id/versions',
  requirePermission('documents:read'),
  validate(documentIdParamSchema, 'params'),
  asyncHandler(documentsController.listVersions),
);

documentsRouter.post(
  '/:id/versions',
  requirePermission('documents:upload'),
  validate(documentIdParamSchema, 'params'),
  uploadSingle as RequestHandler,
  validate(createDocumentVersionSchema),
  asyncHandler(documentsController.createVersion),
);
