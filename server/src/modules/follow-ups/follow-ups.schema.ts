import { z } from 'zod';
import { FollowUpPriority, FollowUpStatus } from '@prisma/client';
import { optionalText } from '../clients/clients.schema.js';

const titleField = z
  .string()
  .trim()
  .min(3, 'Title must be at least 3 characters.')
  .max(150, 'Title must be at most 150 characters.');
const nextActionField = optionalText(500);
const descriptionField = optionalText(2000);
const targetIdField = z.union([z.string().uuid('Invalid id.'), z.null()]).optional();

export const createFollowUpSchema = z
  .object({
    title: titleField,
    description: descriptionField,
    clientId: targetIdField,
    enquiryId: targetIdField,
    assignedToId: targetIdField,
    priority: z.nativeEnum(FollowUpPriority).default(FollowUpPriority.MEDIUM),
    scheduledAt: z.coerce.date({ invalid_type_error: 'Enter a valid follow-up date.' }),
    nextAction: nextActionField,
  })
  .strict()
  .refine((data) => Boolean(data.clientId || data.enquiryId), {
    message: 'Choose a client or an enquiry for this follow-up.',
    path: ['clientId'],
  });

export const updateFollowUpSchema = z
  .object({
    title: titleField.optional(),
    description: descriptionField,
    clientId: targetIdField,
    enquiryId: targetIdField,
    assignedToId: targetIdField,
    priority: z.nativeEnum(FollowUpPriority).optional(),
    scheduledAt: z.coerce.date({ invalid_type_error: 'Enter a valid follow-up date.' }).optional(),
    nextAction: nextActionField,
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Provide at least one field to update.',
  });

export const updateFollowUpStatusSchema = z
  .object({
    status: z.nativeEnum(FollowUpStatus),
  })
  .strict();

export const followUpScopeSchema = z.enum(['all', 'today', 'upcoming', 'overdue', 'completed']);

export const listFollowUpsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.nativeEnum(FollowUpStatus).optional(),
  priority: z.nativeEnum(FollowUpPriority).optional(),
  assignedToId: z
    .union([z.string().uuid('Invalid user id.'), z.literal('unassigned'), z.literal('me')])
    .optional(),
  clientId: z.string().uuid('Invalid client id.').optional(),
  enquiryId: z.string().uuid('Invalid enquiry id.').optional(),
  scope: followUpScopeSchema.default('all'),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  sortBy: z.enum(['scheduledAt', 'createdAt', 'priority']).default('scheduledAt'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export const followUpIdParamSchema = z.object({ id: z.string().uuid('Invalid follow-up id.') });

export type CreateFollowUpInput = z.infer<typeof createFollowUpSchema>;
export type UpdateFollowUpInput = z.infer<typeof updateFollowUpSchema>;
export type ListFollowUpsQuery = z.infer<typeof listFollowUpsQuerySchema>;
