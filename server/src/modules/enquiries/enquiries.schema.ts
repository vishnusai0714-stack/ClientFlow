import { z } from 'zod';
import { EnquirySource, EnquiryStatus } from '@prisma/client';
import { emailSchema } from '../users/users.schema.js';
import {
  optionalText,
  phoneSchema,
  websiteField,
  type CreateClientInput,
} from '../clients/clients.schema.js';
import { ClientStatus } from '@prisma/client';

/** Optional money string with up to 2 decimal places. '' and null become null. */
export const optionalMoney = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (v === null) return null;
    const s = String(v).trim();
    return s === '' ? null : s;
  })
  .refine((v) => v === undefined || v === null || /^\d{1,10}(\.\d{1,2})?$/.test(v), {
    message: 'Enter a valid amount with up to 2 decimal places.',
  });

const titleField = z
  .string()
  .trim()
  .min(3, 'Title must be at least 3 characters.')
  .max(150, 'Title must be at most 150 characters.');
const companyField = z
  .string()
  .trim()
  .min(2, 'Company name must be at least 2 characters.')
  .max(150, 'Company name must be at most 150 characters.');
const contactField = z
  .string()
  .trim()
  .min(2, 'Contact name must be at least 2 characters.')
  .max(120, 'Contact name must be at most 120 characters.');
const serviceField = z
  .string()
  .trim()
  .min(2, 'Requested service must be at least 2 characters.')
  .max(150, 'Requested service must be at most 150 characters.');
const descriptionField = z
  .string()
  .trim()
  .min(5, 'Description must be at least 5 characters.')
  .max(3000, 'Description must be at most 3000 characters.');
const assignedToField = z.union([z.string().uuid('Invalid user id.'), z.null()]).optional();

export const createEnquirySchema = z
  .object({
    title: titleField,
    companyName: companyField,
    contactName: contactField,
    email: emailSchema,
    phone: phoneSchema,
    requestedService: serviceField,
    source: z.nativeEnum(EnquirySource).default(EnquirySource.OTHER),
    description: descriptionField,
    estimatedBudget: optionalMoney,
    expectedTimeline: optionalText(120),
    internalNotes: optionalText(3000),
    assignedToId: assignedToField,
    receivedAt: z.coerce.date().optional(),
  })
  .strict();

export const updateEnquirySchema = z
  .object({
    title: titleField.optional(),
    companyName: companyField.optional(),
    contactName: contactField.optional(),
    email: emailSchema.optional(),
    phone: phoneSchema.optional(),
    requestedService: serviceField.optional(),
    source: z.nativeEnum(EnquirySource).optional(),
    description: descriptionField.optional(),
    estimatedBudget: optionalMoney,
    expectedTimeline: optionalText(120),
    internalNotes: optionalText(3000),
    assignedToId: assignedToField,
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Provide at least one field to update.',
  });

export const updateEnquiryStatusSchema = z
  .object({
    status: z.nativeEnum(EnquiryStatus),
  })
  .strict();

export const listEnquiriesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.nativeEnum(EnquiryStatus).optional(),
  source: z.nativeEnum(EnquirySource).optional(),
  assignedToId: z
    .union([z.string().uuid('Invalid user id.'), z.literal('unassigned')])
    .optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  sortBy: z.enum(['receivedAt', 'createdAt']).default('receivedAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const enquiryIdParamSchema = z.object({ id: z.string().uuid('Invalid enquiry id.') });

/**
 * Optional overrides for the new client. Any field that is left out is copied
 * from the enquiry.
 */
export const convertEnquirySchema = z
  .object({
    companyName: companyField.optional(),
    contactName: contactField.optional(),
    email: emailSchema.optional(),
    phone: phoneSchema.optional(),
    website: websiteField,
    industry: optionalText(100),
    location: optionalText(150),
    address: optionalText(300),
    serviceRequirements: optionalText(2000),
    description: optionalText(2000),
    status: z
      .nativeEnum(ClientStatus)
      .refine((s) => s !== ClientStatus.ARCHIVED, {
        message: 'A new client cannot start as archived.',
      })
      .optional(),
  })
  .strict();

export type CreateEnquiryInput = z.infer<typeof createEnquirySchema>;
export type UpdateEnquiryInput = z.infer<typeof updateEnquirySchema>;
export type ListEnquiriesQuery = z.infer<typeof listEnquiriesQuerySchema>;
export type ConvertEnquiryInput = z.infer<typeof convertEnquirySchema>;

/** Re-export for the controller typing of the conversion result. */
export type ConvertedClientInput = Partial<CreateClientInput>;
