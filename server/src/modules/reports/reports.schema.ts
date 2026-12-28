import { z } from 'zod';
import { DocumentCategory } from '@prisma/client';

export const REPORT_TYPES = [
  'client-directory',
  'enquiry-summary',
  'enquiry-conversion',
  'project-overview',
  'project-progress',
  'task-status',
  'follow-up-summary',
  'team-workload',
  'document-inventory',
  'financial-summary',
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  'client-directory': 'Client directory',
  'enquiry-summary': 'Enquiry summary',
  'enquiry-conversion': 'Enquiry conversion',
  'project-overview': 'Project overview',
  'project-progress': 'Project progress',
  'task-status': 'Task status',
  'follow-up-summary': 'Follow-up summary',
  'team-workload': 'Team workload',
  'document-inventory': 'Document inventory',
  'financial-summary': 'Financial summary',
};

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD.');

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const idsField = z
  .string()
  .trim()
  .max(20_000)
  .optional()
  .transform((value) => {
    if (!value) return undefined;
    return [...new Set(value.split(',').map((part) => part.trim()).filter(Boolean))];
  })
  .refine(
    (ids) => !ids || (ids.length <= 500 && ids.every((id) => uuidPattern.test(id))),
    'Selected records must be up to 500 valid record ids.',
  );

const reportFiltersShape = {
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  status: z.string().trim().max(40).optional(),
  category: z.nativeEnum(DocumentCategory).optional(),
  clientId: z.string().regex(uuidPattern, 'Invalid client id.').optional(),
  projectId: z.string().regex(uuidPattern, 'Invalid project id.').optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  ids: idsField,
};

export const reportFiltersQuerySchema = z.object(reportFiltersShape).strict();

export const reportExportQuerySchema = z
  .object({
    ...reportFiltersShape,
    format: z.enum(['csv', 'pdf']).default('csv'),
  })
  .strict();

export const reportTypeParamSchema = z.object({ type: z.enum(REPORT_TYPES) });

export type ReportFiltersQuery = z.infer<typeof reportFiltersQuerySchema>;
export type ReportExportQuery = z.infer<typeof reportExportQuerySchema>;

export interface ReportFilters {
  from?: string;
  to?: string;
  status?: string;
  category?: DocumentCategory;
  clientId?: string;
  projectId?: string;
  includeArchived?: boolean;
  ids?: string[];
}
