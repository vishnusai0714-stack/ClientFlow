import { z } from 'zod';
import { ClientStatus } from '@prisma/client';
import { emailSchema } from '../users/users.schema.js';

// ---------- Reusable field schemas (also used by the enquiry conversion) ----------

export const phoneSchema = z
  .string()
  .trim()
  .min(5, 'Phone number must be at least 5 characters.')
  .max(40, 'Phone number must be at most 40 characters.')
  .regex(/^[0-9+()\-.\s]+$/, 'Enter a valid phone number.');

/** Trimmed text that can be cleared: '' and null become null. */
export const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      if (v === null || v === '') return null;
      return v;
    });

/** Website that can be cleared. A missing protocol becomes https://. */
export const websiteField = z
  .union([z.string().trim().max(255), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    return /^https?:\/\//i.test(v) ? v : `https://${v}`;
  })
  .refine(
    (v) => {
      if (v === undefined || v === null) return true;
      try {
        const url = new URL(v);
        return url.protocol === 'http:' || url.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Enter a valid website URL.' },
  );

const clientStatusInput = z
  .nativeEnum(ClientStatus)
  .refine((status) => status !== ClientStatus.ARCHIVED, {
    message: 'Use the archive action to archive a client.',
  });

const clientFields = {
  companyName: z
    .string()
    .trim()
    .min(2, 'Company name must be at least 2 characters.')
    .max(150, 'Company name must be at most 150 characters.'),
  contactName: z
    .string()
    .trim()
    .min(2, 'Contact name must be at least 2 characters.')
    .max(120, 'Contact name must be at most 120 characters.'),
  email: emailSchema,
  phone: phoneSchema,
  website: websiteField,
  industry: optionalText(100),
  location: optionalText(150),
  address: optionalText(300),
  serviceRequirements: optionalText(2000),
  description: optionalText(2000),
};

export const createClientSchema = z
  .object({
    ...clientFields,
    status: clientStatusInput.default(ClientStatus.ACTIVE),
  })
  .strict();

export const updateClientSchema = z
  .object({
    companyName: clientFields.companyName.optional(),
    contactName: clientFields.contactName.optional(),
    email: clientFields.email.optional(),
    phone: clientFields.phone.optional(),
    website: clientFields.website,
    industry: clientFields.industry,
    location: clientFields.location,
    address: clientFields.address,
    serviceRequirements: clientFields.serviceRequirements,
    description: clientFields.description,
    status: clientStatusInput.optional(),
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Provide at least one field to update.',
  });

export const listClientsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  industry: z.string().trim().max(100).optional(),
  status: z.nativeEnum(ClientStatus).optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  sortBy: z.enum(['name', 'createdAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const clientIdParamSchema = z.object({ id: z.string().uuid('Invalid client id.') });

export const setAssignmentsSchema = z
  .object({
    userIds: z.array(z.string().uuid('Invalid user id.')).max(50, 'Too many assignees.'),
  })
  .strict();

export type CreateClientInput = z.infer<typeof createClientSchema>;
export type UpdateClientInput = z.infer<typeof updateClientSchema>;
export type ListClientsQuery = z.infer<typeof listClientsQuerySchema>;

/** Lower-cased, space-collapsed company name used for duplicate detection. */
export function normalizeCompanyName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}
