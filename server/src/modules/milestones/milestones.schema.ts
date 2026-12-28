import { z } from 'zod';
import { MilestoneStatus } from '@prisma/client';
import { optionalText } from '../clients/clients.schema.js';

const dateField = z.coerce.date({ invalid_type_error: 'Enter a valid date.' });

const titleField = z
  .string()
  .trim()
  .min(2, 'Title must be at least 2 characters.')
  .max(150, 'Title must be at most 150 characters.');

const dateOrderMessage = 'The due date cannot be before the start date.';

export const createMilestoneSchema = z
  .object({
    title: titleField,
    description: optionalText(2000),
    startDate: dateField,
    dueDate: dateField,
  })
  .strict()
  .refine((data) => data.dueDate.getTime() >= data.startDate.getTime(), {
    message: dateOrderMessage,
    path: ['dueDate'],
  });

export const updateMilestoneSchema = z
  .object({
    title: titleField.optional(),
    description: optionalText(2000),
    startDate: dateField.optional(),
    dueDate: dateField.optional(),
    sequence: z.coerce.number().int().min(1).max(1000).optional(),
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

export const updateMilestoneStatusSchema = z
  .object({
    status: z.nativeEnum(MilestoneStatus),
  })
  .strict();

export const milestoneIdParamSchema = z.object({
  id: z.string().uuid('Invalid milestone id.'),
});

export type CreateMilestoneInput = z.infer<typeof createMilestoneSchema>;
export type UpdateMilestoneInput = z.infer<typeof updateMilestoneSchema>;
