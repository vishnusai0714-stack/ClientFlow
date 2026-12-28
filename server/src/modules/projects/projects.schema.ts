import { z } from 'zod';
import { ProjectPriority, ProjectStatus } from '@prisma/client';
import { optionalText } from '../clients/clients.schema.js';

const dateField = z.coerce.date({ invalid_type_error: 'Enter a valid date.' });

export const moneyField = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (v === null || (typeof v === 'string' && v.trim() === '')) return null;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : Number.NaN;
  })
  .refine(
    (v) => v === undefined || v === null || (!Number.isNaN(v) && v >= 0 && v <= 9_999_999_999.99),
    { message: 'Enter a valid amount of 0 or more.' },
  );

const projectCodeField = z
  .string()
  .trim()
  .min(2, 'Project code must be at least 2 characters.')
  .max(30, 'Project code must be at most 30 characters.')
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'Use letters, numbers, hyphens or underscores.');

const titleField = z
  .string()
  .trim()
  .min(3, 'Title must be at least 3 characters.')
  .max(150, 'Title must be at most 150 characters.');

const nullableId = z.union([z.string().uuid('Invalid id.'), z.null()]).optional();

const dateOrderMessage = 'The deadline cannot be before the start date.';

export const createProjectSchema = z
  .object({
    title: titleField,
    projectCode: projectCodeField,
    clientId: z.string().uuid('Choose a client.'),
    description: optionalText(3000),
    scope: optionalText(5000),
    serviceCategory: optionalText(100),
    projectManagerId: nullableId,
    startDate: dateField,
    deadline: dateField,
    estimatedBudget: moneyField,
    actualCost: moneyField,
    priority: z.nativeEnum(ProjectPriority).default(ProjectPriority.MEDIUM),
    status: z.nativeEnum(ProjectStatus).default(ProjectStatus.PLANNING),
  })
  .strict()
  .refine((data) => data.deadline.getTime() >= data.startDate.getTime(), {
    message: dateOrderMessage,
    path: ['deadline'],
  });

export const updateProjectSchema = z
  .object({
    title: titleField.optional(),
    projectCode: projectCodeField.optional(),
    clientId: z.string().uuid('Choose a client.').optional(),
    description: optionalText(3000),
    scope: optionalText(5000),
    serviceCategory: optionalText(100),
    projectManagerId: nullableId,
    startDate: dateField.optional(),
    deadline: dateField.optional(),
    estimatedBudget: moneyField,
    actualCost: moneyField,
    priority: z.nativeEnum(ProjectPriority).optional(),
    status: z.nativeEnum(ProjectStatus).optional(),
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Provide at least one field to update.',
  })
  .refine(
    (data) =>
      data.startDate === undefined ||
      data.deadline === undefined ||
      data.deadline.getTime() >= data.startDate.getTime(),
    { message: dateOrderMessage, path: ['deadline'] },
  );

export const projectScopeSchema = z.enum(['all', 'overdue', 'upcoming']);

export const listProjectsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
  priority: z.nativeEnum(ProjectPriority).optional(),
  clientId: z.string().uuid('Invalid client id.').optional(),
  projectManagerId: z
    .union([z.string().uuid('Invalid user id.'), z.literal('me'), z.literal('unassigned')])
    .optional(),
  scope: projectScopeSchema.default('all'),
  includeArchived: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  archived: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  sortBy: z
    .enum(['createdAt', 'deadline', 'startDate', 'title', 'priority', 'updatedAt'])
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const projectIdParamSchema = z.object({ id: z.string().uuid('Invalid project id.') });

export const setProjectTeamSchema = z
  .object({
    projectManagerId: nullableId,
    memberIds: z.array(z.string().uuid('Invalid user id.')).max(50, 'Too many team members.'),
  })
  .strict();

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;
export type SetProjectTeamInput = z.infer<typeof setProjectTeamSchema>;
