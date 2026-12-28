import { z } from 'zod';
import { DocumentCategory } from '@prisma/client';
import { optionalText } from '../clients/clients.schema.js';

const nameField = z
  .string()
  .trim()
  .min(2, 'Document name must be at least 2 characters.')
  .max(150, 'Document name must be at most 150 characters.');

const descriptionField = optionalText(2000);

const nullableUuid = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === 'string' && (value.trim() === '' || value.trim() === 'null')) return null;
    return value;
  },
  z.union([z.string().uuid('Invalid id.'), z.null()]).optional(),
);

export const createDocumentSchema = z
  .object({
    name: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      nameField.optional(),
    ),
    description: descriptionField,
    category: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.nativeEnum(DocumentCategory).default(DocumentCategory.OTHER),
    ),
    clientId: nullableUuid,
    enquiryId: nullableUuid,
    projectId: nullableUuid,
    taskId: nullableUuid,
  })
  .strict()
  .refine((data) => Boolean(data.clientId || data.enquiryId || data.projectId || data.taskId), {
    message: 'Associate the document with at least one client, enquiry, project or task.',
    path: ['clientId'],
  });

export const createDocumentVersionSchema = z
  .object({
    description: descriptionField,
  })
  .strict();

export const updateDocumentSchema = z
  .object({
    name: nameField.optional(),
    description: descriptionField,
    category: z.nativeEnum(DocumentCategory).optional(),
    clientId: nullableUuid,
    enquiryId: nullableUuid,
    projectId: nullableUuid,
    taskId: nullableUuid,
  })
  .strict()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one field to update.',
  });

export const listDocumentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  category: z.nativeEnum(DocumentCategory).optional(),
  clientId: z.string().uuid('Invalid client id.').optional(),
  enquiryId: z.string().uuid('Invalid enquiry id.').optional(),
  projectId: z.string().uuid('Invalid project id.').optional(),
  taskId: z.string().uuid('Invalid task id.').optional(),
  uploadedById: z.union([z.string().uuid('Invalid user id.'), z.literal('me')]).optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  archived: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  sortBy: z.enum(['name', 'category', 'createdAt', 'updatedAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const documentIdParamSchema = z.object({ id: z.string().uuid('Invalid document id.') });

export const documentFileQuerySchema = z.object({
  versionId: z.string().uuid('Invalid version id.').optional(),
});

export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;
export type CreateDocumentVersionInput = z.infer<typeof createDocumentVersionSchema>;
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;
export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;
export type DocumentFileQuery = z.infer<typeof documentFileQuerySchema>;
