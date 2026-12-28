import { z } from 'zod';
import { TaskPriority, TaskStatus } from '@prisma/client';
import { optionalText } from '../clients/clients.schema.js';

const dateField = z.coerce.date({ invalid_type_error: 'Enter a valid date.' });

const hoursField = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (v === null || (typeof v === 'string' && v.trim() === '')) return null;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : Number.NaN;
  })
  .refine((v) => v === undefined || v === null || (!Number.isNaN(v) && v >= 0 && v <= 100_000), {
    message: 'Enter a valid number of hours of 0 or more.',
  });

const titleField = z
  .string()
  .trim()
  .min(2, 'Title must be at least 2 characters.')
  .max(150, 'Title must be at most 150 characters.');

const nullableId = z.union([z.string().uuid('Invalid id.'), z.null()]).optional();

const dateOrderMessage = 'The due date cannot be before the start date.';

export const createTaskSchema = z
  .object({
    projectId: z.string().uuid('Choose a project.'),
    milestoneId: nullableId,
    title: titleField,
    description: optionalText(3000),
    assignedToId: nullableId,
    priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
    startDate: dateField,
    dueDate: dateField,
    estimatedHours: hoursField,
    actualHours: hoursField,
  })
  .strict()
  .refine((data) => data.dueDate.getTime() >= data.startDate.getTime(), {
    message: dateOrderMessage,
    path: ['dueDate'],
  });

export const updateTaskSchema = z
  .object({
    projectId: z.string().uuid('Choose a project.').optional(),
    milestoneId: nullableId,
    title: titleField.optional(),
    description: optionalText(3000),
    assignedToId: nullableId,
    priority: z.nativeEnum(TaskPriority).optional(),
    startDate: dateField.optional(),
    dueDate: dateField.optional(),
    estimatedHours: hoursField,
    actualHours: hoursField,
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Provide at least one field to update.',
  })
  .refine(
    (data) =>
      data.startDate === undefined ||
      data.dueDate === undefined ||
      data.dueDate.getTime() >= data.startDate.getTime(),
    { message: dateOrderMessage, path: ['dueDate'] },
  );

export const updateTaskStatusSchema = z
  .object({
    status: z.nativeEnum(TaskStatus),
  })
  .strict();

export const taskScopeSchema = z.enum(['all', 'open', 'overdue', 'completed']);

export const listTasksQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  projectId: z.string().uuid('Invalid project id.').optional(),
  milestoneId: z.string().uuid('Invalid milestone id.').optional(),
  clientId: z.string().uuid('Invalid client id.').optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  assignedToId: z
    .union([z.string().uuid('Invalid user id.'), z.literal('me'), z.literal('unassigned')])
    .optional(),
  scope: taskScopeSchema.default('all'),
  sortBy: z
    .enum(['dueDate', 'createdAt', 'priority', 'title', 'updatedAt'])
    .default('dueDate'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export const taskIdParamSchema = z.object({ id: z.string().uuid('Invalid task id.') });

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
