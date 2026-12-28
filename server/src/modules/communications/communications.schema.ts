import { z } from 'zod';
import { CommunicationType } from '@prisma/client';
import { optionalText } from '../clients/clients.schema.js';

const subjectField = z
  .string()
  .trim()
  .min(2, 'Subject must be at least 2 characters.')
  .max(150, 'Subject must be at most 150 characters.');
const descriptionField = z
  .string()
  .trim()
  .min(2, 'Description must be at least 2 characters.')
  .max(3000, 'Description must be at most 3000 characters.');
const durationField = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (v === null) return null;
    if (typeof v === 'string' && v.trim() === '') return null;
    return typeof v === 'string' ? Number(v) : v;
  })
  .refine((v) => v === undefined || v === null || (Number.isInteger(v) && v >= 1 && v <= 1440), {
    message: 'Duration must be a whole number of minutes between 1 and 1440.',
  });

export const createCommunicationSchema = z
  .object({
    type: z.nativeEnum(CommunicationType),
    subject: subjectField,
    description: descriptionField,
    clientId: z.string().uuid('Invalid client id.').nullish(),
    enquiryId: z.string().uuid('Invalid enquiry id.').nullish(),
    communicatedAt: z.coerce.date({ invalid_type_error: 'Enter a valid communication date.' }).optional(),
    durationMinutes: durationField,
    participants: optionalText(500),
    outcome: optionalText(1000),
    nextAction: optionalText(500),
  })
  .strict()
  .refine((data) => Boolean(data.clientId || data.enquiryId), {
    message: 'Choose a client or an enquiry for this communication.',
    path: ['clientId'],
  });

export const updateCommunicationSchema = z
  .object({
    type: z.nativeEnum(CommunicationType).optional(),
    subject: subjectField.optional(),
    description: descriptionField.optional(),
    communicatedAt: z.coerce.date({ invalid_type_error: 'Enter a valid communication date.' }).optional(),
    durationMinutes: durationField,
    participants: optionalText(500),
    outcome: optionalText(1000),
    nextAction: optionalText(500),
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Provide at least one field to update.',
  });

export const listCommunicationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  type: z.nativeEnum(CommunicationType).optional(),
  clientId: z.string().uuid('Invalid client id.').optional(),
  enquiryId: z.string().uuid('Invalid enquiry id.').optional(),
  createdById: z.string().uuid('Invalid user id.').optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  sortBy: z.enum(['communicatedAt', 'createdAt']).default('communicatedAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const communicationIdParamSchema = z.object({
  id: z.string().uuid('Invalid communication id.'),
});

export type CreateCommunicationInput = z.infer<typeof createCommunicationSchema>;
export type UpdateCommunicationInput = z.infer<typeof updateCommunicationSchema>;
export type ListCommunicationsQuery = z.infer<typeof listCommunicationsQuerySchema>;
