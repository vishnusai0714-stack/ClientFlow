import {
  ClientStatus,
  DocumentCategory,
  EnquiryStatus,
  FollowUpStatus,
  ProjectStatus,
  TaskStatus,
  type Prisma,
} from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import {
  formatDate,
  formatDateTime,
  formatFileSize,
  formatINR,
  formatPercent,
  roundTo,
  toNumber,
} from '../../utils/format.js';
import {
  clientVisibilityWhere,
  documentVisibilityWhere,
  followUpVisibilityWhere,
  isEmployee,
  projectVisibilityWhere,
  type Actor,
} from '../access/access.service.js';
import { ACTIVE_FOLLOW_UP_STATUSES } from '../follow-ups/follow-ups.service.js';
import {
  CLOSED_PROJECT_STATUSES,
  computeTaskProgress,
  isTaskOverdue,
} from '../projects/progress.js';
import {
  CONVERSION_RATE_FORMULA,
  REVENUE_NOTE,
  computeTeamMetrics,
  visibleProjectWhere,
  visibleTaskWhere,
} from '../analytics/analytics.service.js';
import { addDays, parseDateOnly } from '../analytics/analytics.period.js';
import {
  REPORT_TYPE_LABELS,
  type ReportFilters,
  type ReportType,
} from './reports.schema.js';

export const MAX_REPORT_ROWS = 5000;
export const PREVIEW_ROW_LIMIT = 200;

export interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

export interface ReportRow {
  id: string;
  cells: Record<string, string>;
}

export interface ReportSummaryItem {
  label: string;
  value: string;
}

export interface ReportData {
  type: ReportType;
  title: string;
  generatedAt: string;
  filtersSummary: string[];
  columns: ReportColumn[];
  rows: ReportRow[];
  summary: ReportSummaryItem[];
  notes: string[];
  totalRows: number;
  truncated: boolean;
}

interface ReportBody {
  columns: ReportColumn[];
  rows: ReportRow[];
  summary: ReportSummaryItem[];
  notes: string[];
  truncated: boolean;
}

interface DateRange {
  where?: Prisma.DateTimeFilter;
  fromDate?: Date;
  toExclusive?: Date;
  label: string;
}

function validationError(field: string, message: string): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message, [{ path: field, message }]);
}

function resolveReportDateRange(from?: string, to?: string): DateRange {
  const fromDate = from ? parseDateOnly(from, 'from') : undefined;
  let toExclusive: Date | undefined;
  if (to) {
    const toDay = parseDateOnly(to, 'to');
    if (fromDate && toDay.getTime() < fromDate.getTime()) {
      throw validationError('to', 'The end date cannot be before the start date.');
    }
    toExclusive = addDays(toDay, 1);
  }

  const where: Prisma.DateTimeFilter = {};
  if (fromDate) where.gte = fromDate;
  if (toExclusive) where.lt = toExclusive;
  const hasWhere = Object.keys(where).length > 0;

  let label = 'Dates: all time';
  if (from && to) label = `Dates: ${from} to ${to} (inclusive)`;
  else if (from) label = `Dates: from ${from}`;
  else if (to) label = `Dates: up to ${to}`;

  return { ...(hasWhere ? { where } : {}), fromDate, toExclusive, label };
}

function humanize(value: string): string {
  return value
    .split('_')
    .map((part, index) =>
      index === 0
        ? `${part.charAt(0)}${part.slice(1).toLowerCase()}`
        : part.toLowerCase(),
    )
    .join(' ');
}

function percent(value: number | null): string {
  return value === null ? '—' : formatPercent(value);
}

function rate(numerator: number, denominator: number): number | null {
  if (denominator === 0) return null;
  return roundTo((numerator / denominator) * 100, 1);
}

function trimRows<T>(rows: T[]): { rows: T[]; truncated: boolean } {
  if (rows.length > MAX_REPORT_ROWS) {
    return { rows: rows.slice(0, MAX_REPORT_ROWS), truncated: true };
  }
  return { rows, truncated: false };
}

const STATUS_VALUES: Partial<Record<ReportType, readonly string[]>> = {
  'client-directory': Object.values(ClientStatus),
  'enquiry-summary': Object.values(EnquiryStatus),
  'enquiry-conversion': Object.values(EnquiryStatus),
  'project-overview': Object.values(ProjectStatus),
  'project-progress': Object.values(ProjectStatus),
  'task-status': Object.values(TaskStatus),
  'follow-up-summary': Object.values(FollowUpStatus),
  'financial-summary': Object.values(ProjectStatus),
};

const CLIENT_FILTER_REPORTS: ReportType[] = [
  'client-directory',
  'enquiry-summary',
  'enquiry-conversion',
  'project-overview',
  'project-progress',
  'task-status',
  'follow-up-summary',
  'document-inventory',
  'financial-summary',
];
const PROJECT_FILTER_REPORTS: ReportType[] = [
  'project-overview',
  'project-progress',
  'task-status',
  'document-inventory',
  'financial-summary',
];
const INCLUDE_ARCHIVED_REPORTS: ReportType[] = [
  'client-directory',
  'project-overview',
  'project-progress',
  'document-inventory',
];

function validateReportFilters(type: ReportType, filters: ReportFilters): void {
  const allowedStatuses = STATUS_VALUES[type];
  if (filters.status !== undefined && filters.status !== '') {
    if (!allowedStatuses) {
      throw validationError('status', 'Status filtering is not available for this report.');
    }
    if (!allowedStatuses.includes(filters.status)) {
      throw validationError(
        'status',
        `Status must be one of: ${allowedStatuses.join(', ')}.`,
      );
    }
  }
  if (filters.category !== undefined && type !== 'document-inventory') {
    throw validationError('category', 'Category filtering is available only for the document inventory report.');
  }
  if (filters.clientId && !CLIENT_FILTER_REPORTS.includes(type)) {
    throw validationError('clientId', 'Client filtering is not available for this report.');
  }
  if (filters.projectId && !PROJECT_FILTER_REPORTS.includes(type)) {
    throw validationError('projectId', 'Project filtering is not available for this report.');
  }
  if (filters.includeArchived && !INCLUDE_ARCHIVED_REPORTS.includes(type)) {
    throw validationError('includeArchived', 'Archived records are not available for this report.');
  }
}

function filtersSummaryFor(type: ReportType, range: DateRange, filters: ReportFilters): string[] {
  const parts: string[] = [range.label];
  if (filters.status) parts.push(`Status: ${humanize(filters.status)}`);
  if (filters.category) parts.push(`Category: ${humanize(filters.category)}`);
  if (filters.clientId) parts.push('Client filter applied');
  if (filters.projectId) parts.push('Project filter applied');
  if (filters.includeArchived) parts.push('Includes archived records');
  if (filters.ids) parts.push(`Selected records: ${filters.ids.length}`);
  if (type === 'team-workload') parts.push('Employees see only their own row');
  return parts;
}

// ---------- Report builders ----------

async function buildClientDirectory(actor: Actor, range: DateRange, filters: ReportFilters): Promise<ReportBody> {
  const and: Prisma.ClientWhereInput[] = [clientVisibilityWhere(actor)];
  if (range.where) and.push({ createdAt: range.where });
  if (filters.status) and.push({ status: filters.status as ClientStatus });
  else if (!filters.includeArchived) and.push({ status: { not: 'ARCHIVED' } });
  if (filters.clientId) and.push({ id: filters.clientId });
  if (filters.ids) and.push({ id: { in: filters.ids } });

  const fetched = await prisma.client.findMany({
    where: { AND: and },
    orderBy: [{ companyName: 'asc' }, { id: 'asc' }],
    take: MAX_REPORT_ROWS + 1,
  });
  const { rows: clients, truncated } = trimRows(fetched);

  let active = 0;
  let inactive = 0;
  let archived = 0;
  const rows: ReportRow[] = clients.map((client) => {
    if (client.status === 'ACTIVE') active += 1;
    else if (client.status === 'INACTIVE') inactive += 1;
    else archived += 1;
    return {
      id: client.id,
      cells: {
        companyName: client.companyName,
        contactName: client.contactName,
        email: client.email,
        phone: client.phone,
        industry: client.industry ?? '—',
        location: client.location ?? '—',
        status: humanize(client.status),
        createdAt: formatDate(client.createdAt),
      },
    };
  });

  return {
    columns: [
      { key: 'companyName', label: 'Company' },
      { key: 'contactName', label: 'Contact' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'industry', label: 'Industry' },
      { key: 'location', label: 'Location' },
      { key: 'status', label: 'Status' },
      { key: 'createdAt', label: 'Created' },
    ],
    rows,
    summary: [
      { label: 'Clients', value: String(rows.length) },
      { label: 'Active', value: String(active) },
      { label: 'Inactive', value: String(inactive) },
      ...(filters.status || filters.includeArchived
        ? [{ label: 'Archived', value: String(archived) }]
        : []),
    ],
    notes: ['Archived clients are hidden unless the status filter is Archived or archived records are included.'],
    truncated,
  };
}

async function buildEnquirySummary(actor: Actor, range: DateRange, filters: ReportFilters): Promise<ReportBody> {
  const and: Prisma.EnquiryWhereInput[] = [{ archivedAt: null }];
  if (isEmployee(actor)) and.push({ assignedToId: actor.userId });
  if (range.where) and.push({ receivedAt: range.where });
  if (filters.status) and.push({ status: filters.status as EnquiryStatus });
  if (filters.clientId) and.push({ convertedClientId: filters.clientId });
  if (filters.ids) and.push({ id: { in: filters.ids } });

  const fetched = await prisma.enquiry.findMany({
    where: { AND: and },
    include: {
      assignedTo: { select: { name: true } },
      convertedClient: { select: { companyName: true } },
    },
    orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }],
    take: MAX_REPORT_ROWS + 1,
  });
  const { rows: enquiries, truncated } = trimRows(fetched);

  let converted = 0;
  let lost = 0;
  let budgetTotal = 0;
  const rows: ReportRow[] = enquiries.map((enquiry) => {
    if (enquiry.status === 'CONVERTED') converted += 1;
    if (enquiry.status === 'LOST') lost += 1;
    const budget = toNumber(enquiry.estimatedBudget);
    if (budget !== null) budgetTotal += budget;
    return {
      id: enquiry.id,
      cells: {
        title: enquiry.title,
        companyName: enquiry.companyName,
        contactName: enquiry.contactName,
        email: enquiry.email,
        source: humanize(enquiry.source),
        requestedService: enquiry.requestedService,
        status: humanize(enquiry.status),
        estimatedBudget: formatINR(enquiry.estimatedBudget),
        receivedAt: formatDate(enquiry.receivedAt),
        assignedTo: enquiry.assignedTo?.name ?? 'Unassigned',
        convertedClient: enquiry.convertedClient?.companyName ?? '—',
      },
    };
  });

  return {
    columns: [
      { key: 'title', label: 'Enquiry' },
      { key: 'companyName', label: 'Company' },
      { key: 'contactName', label: 'Contact' },
      { key: 'email', label: 'Email' },
      { key: 'source', label: 'Source' },
      { key: 'requestedService', label: 'Requested service' },
      { key: 'status', label: 'Status' },
      { key: 'estimatedBudget', label: 'Estimated budget', align: 'right' },
      { key: 'receivedAt', label: 'Received' },
      { key: 'assignedTo', label: 'Assigned to' },
      { key: 'convertedClient', label: 'Converted client' },
    ],
    rows,
    summary: [
      { label: 'Enquiries', value: String(rows.length) },
      { label: 'Converted', value: String(converted) },
      { label: 'Lost', value: String(lost) },
      { label: 'Conversion rate', value: rows.length === 0 ? '0%' : percent(rate(converted, rows.length)) },
      { label: 'Total estimated budget', value: formatINR(budgetTotal) },
    ],
    notes: [
      'Archived enquiries are excluded. Estimated budget is the enquiry estimate, not confirmed revenue.',
      CONVERSION_RATE_FORMULA,
    ],
    truncated,
  };
}

async function buildEnquiryConversion(actor: Actor, range: DateRange, filters: ReportFilters): Promise<ReportBody> {
  const and: Prisma.EnquiryWhereInput[] = [{ archivedAt: null }];
  if (isEmployee(actor)) and.push({ assignedToId: actor.userId });
  if (range.where) and.push({ receivedAt: range.where });
  if (filters.status) and.push({ status: filters.status as EnquiryStatus });
  if (filters.clientId) and.push({ convertedClientId: filters.clientId });
  if (filters.ids) and.push({ id: { in: filters.ids } });

  const fetched = await prisma.enquiry.findMany({
    where: { AND: and },
    include: { convertedClient: { select: { companyName: true } } },
    orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }],
    take: MAX_REPORT_ROWS + 1,
  });
  const { rows: enquiries, truncated } = trimRows(fetched);

  let converted = 0;
  let lost = 0;
  let daysTotal = 0;
  let withConversionDate = 0;
  const rows: ReportRow[] = enquiries.map((enquiry) => {
    if (enquiry.status === 'CONVERTED') converted += 1;
    if (enquiry.status === 'LOST') lost += 1;
    let days: number | null = null;
    if (enquiry.convertedAt) {
      days = roundTo((enquiry.convertedAt.getTime() - enquiry.receivedAt.getTime()) / 86_400_000, 1);
      daysTotal += days;
      withConversionDate += 1;
    }
    return {
      id: enquiry.id,
      cells: {
        title: enquiry.title,
        companyName: enquiry.companyName,
        source: humanize(enquiry.source),
        requestedService: enquiry.requestedService,
        status: humanize(enquiry.status),
        receivedAt: formatDate(enquiry.receivedAt),
        convertedAt: formatDate(enquiry.convertedAt),
        daysToConversion: days === null ? '—' : `${days}`,
        convertedClient: enquiry.convertedClient?.companyName ?? '—',
      },
    };
  });

  return {
    columns: [
      { key: 'title', label: 'Enquiry' },
      { key: 'companyName', label: 'Company' },
      { key: 'source', label: 'Source' },
      { key: 'requestedService', label: 'Requested service' },
      { key: 'status', label: 'Status' },
      { key: 'receivedAt', label: 'Received' },
      { key: 'convertedAt', label: 'Converted at' },
      { key: 'daysToConversion', label: 'Days to convert', align: 'right' },
      { key: 'convertedClient', label: 'Converted client' },
    ],
    rows,
    summary: [
      { label: 'Enquiries', value: String(rows.length) },
      { label: 'Converted', value: String(converted) },
      { label: 'Lost', value: String(lost) },
      { label: 'Conversion rate', value: rows.length === 0 ? '0%' : percent(rate(converted, rows.length)) },
      {
        label: 'Average days to conversion',
        value: withConversionDate === 0 ? '—' : formatPercent(roundTo(daysTotal / withConversionDate, 1)).replace('%', ' days'),
      },
    ],
    notes: [
      'Archived enquiries are excluded.',
      CONVERSION_RATE_FORMULA,
      'Only enquiries with a conversion date are used for the average days to conversion.',
    ],
    truncated,
  };
}

async function buildProjectOverview(actor: Actor, range: DateRange, filters: ReportFilters, now: Date): Promise<ReportBody> {
  const and: Prisma.ProjectWhereInput[] = [projectVisibilityWhere(actor)];
  if (range.where) and.push({ createdAt: range.where });
  if (filters.status) and.push({ status: filters.status as ProjectStatus });
  else if (!filters.includeArchived) and.push({ archivedAt: null });
  if (filters.clientId) and.push({ clientId: filters.clientId });
  if (filters.projectId) and.push({ id: filters.projectId });
  if (filters.ids) and.push({ id: { in: filters.ids } });

  const fetched = await prisma.project.findMany({
    where: { AND: and },
    include: {
      client: { select: { companyName: true } },
      projectManager: { select: { name: true } },
      tasks: { select: { status: true, dueDate: true } },
    },
    orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
    take: MAX_REPORT_ROWS + 1,
  });
  const { rows: projects, truncated } = trimRows(fetched);

  let active = 0;
  let completed = 0;
  let overdue = 0;
  let budgetTotal = 0;
  let costTotal = 0;
  const rows: ReportRow[] = projects.map((project) => {
    const progress = computeTaskProgress(project.tasks, now);
    if (project.status === 'IN_PROGRESS') active += 1;
    if (project.status === 'COMPLETED') completed += 1;
    if (
      !CLOSED_PROJECT_STATUSES.includes(project.status as (typeof CLOSED_PROJECT_STATUSES)[number]) &&
      project.deadline.getTime() < now.getTime()
    ) {
      overdue += 1;
    }
    budgetTotal += toNumber(project.estimatedBudget) ?? 0;
    costTotal += toNumber(project.actualCost) ?? 0;
    return {
      id: project.id,
      cells: {
        projectCode: project.projectCode,
        title: project.title,
        client: project.client.companyName,
        manager: project.projectManager?.name ?? 'Unassigned',
        serviceCategory: project.serviceCategory ?? '—',
        status: humanize(project.status),
        priority: humanize(project.priority),
        startDate: formatDate(project.startDate),
        deadline: formatDate(project.deadline),
        estimatedBudget: formatINR(project.estimatedBudget),
        actualCost: formatINR(project.actualCost),
        progress: progress.progress === null ? 'Not started' : `${progress.progress}%`,
      },
    };
  });

  return {
    columns: [
      { key: 'projectCode', label: 'Code' },
      { key: 'title', label: 'Project' },
      { key: 'client', label: 'Client' },
      { key: 'manager', label: 'Manager' },
      { key: 'serviceCategory', label: 'Service category' },
      { key: 'status', label: 'Status' },
      { key: 'priority', label: 'Priority' },
      { key: 'startDate', label: 'Start' },
      { key: 'deadline', label: 'Deadline' },
      { key: 'estimatedBudget', label: 'Estimated budget', align: 'right' },
      { key: 'actualCost', label: 'Actual cost', align: 'right' },
      { key: 'progress', label: 'Progress', align: 'right' },
    ],
    rows,
    summary: [
      { label: 'Projects', value: String(rows.length) },
      { label: 'Active', value: String(active) },
      { label: 'Completed', value: String(completed) },
      { label: 'Overdue', value: String(overdue) },
      { label: 'Total estimated budget', value: formatINR(budgetTotal) },
      { label: 'Total actual cost', value: formatINR(costTotal) },
    ],
    notes: [
      REVENUE_NOTE,
      'Progress is calculated from task records (completed tasks / total tasks × 100); it is not stored.',
    ],
    truncated,
  };
}

async function buildProjectProgress(actor: Actor, range: DateRange, filters: ReportFilters, now: Date): Promise<ReportBody> {
  const and: Prisma.ProjectWhereInput[] = [projectVisibilityWhere(actor)];
  if (range.where) and.push({ createdAt: range.where });
  if (filters.status) and.push({ status: filters.status as ProjectStatus });
  else if (!filters.includeArchived) and.push({ archivedAt: null });
  if (filters.clientId) and.push({ clientId: filters.clientId });
  if (filters.projectId) and.push({ id: filters.projectId });
  if (filters.ids) and.push({ id: { in: filters.ids } });

  const fetched = await prisma.project.findMany({
    where: { AND: and },
    include: {
      client: { select: { companyName: true } },
      tasks: { select: { status: true, dueDate: true } },
      milestones: {
        select: {
          status: true,
          tasks: { select: { status: true, dueDate: true } },
        },
      },
    },
    orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
    take: MAX_REPORT_ROWS + 1,
  });
  const { rows: projects, truncated } = trimRows(fetched);

  const progressValues: number[] = [];
  let totalMilestones = 0;
  let completedMilestones = 0;
  let totalOverdueTasks = 0;
  const rows: ReportRow[] = projects.map((project) => {
    const progress = computeTaskProgress(project.tasks, now);
    if (progress.progress !== null) progressValues.push(progress.progress);
    totalOverdueTasks += progress.overdueTasks;
    const milestoneCompleted = project.milestones.filter((milestone) => milestone.status === 'COMPLETED').length;
    totalMilestones += project.milestones.length;
    completedMilestones += milestoneCompleted;
    const milestoneTaskValues = project.milestones
      .map((milestone) => computeTaskProgress(milestone.tasks, now).progress)
      .filter((value): value is number => value !== null);
    const avgMilestoneTaskProgress =
      milestoneTaskValues.length === 0
        ? null
        : roundTo(milestoneTaskValues.reduce((sum, value) => sum + value, 0) / milestoneTaskValues.length, 1);
    return {
      id: project.id,
      cells: {
        projectCode: project.projectCode,
        title: project.title,
        client: project.client.companyName,
        status: humanize(project.status),
        deadline: formatDate(project.deadline),
        milestonesCompleted: `${milestoneCompleted} / ${project.milestones.length}`,
        milestoneCompletionRate: percent(rate(milestoneCompleted, project.milestones.length)),
        milestoneTaskProgress: percent(avgMilestoneTaskProgress),
        tasksCompleted: `${progress.completedTasks} / ${progress.totalTasks}`,
        taskProgress: progress.progress === null ? 'Not started' : `${progress.progress}%`,
        overdueTasks: String(progress.overdueTasks),
      },
    };
  });

  const averageTaskProgress =
    progressValues.length === 0
      ? null
      : roundTo(progressValues.reduce((sum, value) => sum + value, 0) / progressValues.length, 1);

  return {
    columns: [
      { key: 'projectCode', label: 'Code' },
      { key: 'title', label: 'Project' },
      { key: 'client', label: 'Client' },
      { key: 'status', label: 'Status' },
      { key: 'deadline', label: 'Deadline' },
      { key: 'milestonesCompleted', label: 'Milestones', align: 'right' },
      { key: 'milestoneCompletionRate', label: 'Milestone completion', align: 'right' },
      { key: 'milestoneTaskProgress', label: 'Milestone task progress', align: 'right' },
      { key: 'tasksCompleted', label: 'Tasks', align: 'right' },
      { key: 'taskProgress', label: 'Task progress', align: 'right' },
      { key: 'overdueTasks', label: 'Overdue tasks', align: 'right' },
    ],
    rows,
    summary: [
      { label: 'Projects', value: String(rows.length) },
      { label: 'Average task completion rate', value: percent(averageTaskProgress) },
      { label: 'Milestone completion rate', value: percent(rate(completedMilestones, totalMilestones)) },
      { label: 'Overdue tasks', value: String(totalOverdueTasks) },
    ],
    notes: [
      'Project and milestone task progress use the shared progress calculation (completed tasks / total tasks × 100). Milestone completion rate uses the milestone status recorded by a user.',
    ],
    truncated,
  };
}

async function buildTaskStatus(actor: Actor, range: DateRange, filters: ReportFilters, now: Date): Promise<ReportBody> {
  const and: Prisma.TaskWhereInput[] = [visibleTaskWhere(actor)];
  if (range.where) and.push({ createdAt: range.where });
  if (filters.status) and.push({ status: filters.status as TaskStatus });
  if (filters.projectId) and.push({ projectId: filters.projectId });
  if (filters.clientId) and.push({ project: { clientId: filters.clientId } });
  if (filters.ids) and.push({ id: { in: filters.ids } });

  const fetched = await prisma.task.findMany({
    where: { AND: and },
    include: {
      project: { select: { title: true, projectCode: true } },
      milestone: { select: { title: true } },
      assignedTo: { select: { name: true } },
    },
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    take: MAX_REPORT_ROWS + 1,
  });
  const { rows: tasks, truncated } = trimRows(fetched);

  let completed = 0;
  let overdue = 0;
  const rows: ReportRow[] = tasks.map((task) => {
    const isDone = task.status === 'COMPLETED';
    const isOverdue = isTaskOverdue(task, now);
    if (isDone) completed += 1;
    if (isOverdue) overdue += 1;
    return {
      id: task.id,
      cells: {
        title: task.title,
        project: `${task.project.projectCode} · ${task.project.title}`,
        milestone: task.milestone?.title ?? '—',
        assignee: task.assignedTo?.name ?? 'Unassigned',
        status: humanize(task.status),
        priority: humanize(task.priority),
        startDate: formatDate(task.startDate),
        dueDate: formatDate(task.dueDate),
        completedAt: task.completedAt ? formatDate(task.completedAt) : '—',
        overdue: isOverdue ? 'Yes' : 'No',
        estimatedHours: task.estimatedHours === null ? '—' : `${toNumber(task.estimatedHours) ?? '—'} h`,
        actualHours: task.actualHours === null ? '—' : `${toNumber(task.actualHours) ?? '—'} h`,
      },
    };
  });

  return {
    columns: [
      { key: 'title', label: 'Task' },
      { key: 'project', label: 'Project' },
      { key: 'milestone', label: 'Milestone' },
      { key: 'assignee', label: 'Assignee' },
      { key: 'status', label: 'Status' },
      { key: 'priority', label: 'Priority' },
      { key: 'startDate', label: 'Start' },
      { key: 'dueDate', label: 'Due date' },
      { key: 'completedAt', label: 'Completed' },
      { key: 'overdue', label: 'Overdue' },
      { key: 'estimatedHours', label: 'Est. hours', align: 'right' },
      { key: 'actualHours', label: 'Actual hours', align: 'right' },
    ],
    rows,
    summary: [
      { label: 'Tasks', value: String(rows.length) },
      { label: 'Open', value: String(rows.length - completed) },
      { label: 'Completed', value: String(completed) },
      { label: 'Overdue', value: String(overdue) },
      { label: 'Completion rate', value: percent(rate(completed, rows.length)) },
    ],
    notes: ['Overdue means not completed and past the due date. Archived projects are excluded.'],
    truncated,
  };
}

async function buildFollowUpSummary(actor: Actor, range: DateRange, filters: ReportFilters, now: Date): Promise<ReportBody> {
  const visibility = await followUpVisibilityWhere(actor);
  const and: Prisma.FollowUpWhereInput[] = [visibility];
  if (range.where) and.push({ createdAt: range.where });
  if (filters.status) and.push({ status: filters.status as FollowUpStatus });
  if (filters.clientId) and.push({ clientId: filters.clientId });
  if (filters.ids) and.push({ id: { in: filters.ids } });

  const fetched = await prisma.followUp.findMany({
    where: { AND: and },
    include: {
      client: { select: { companyName: true } },
      enquiry: { select: { title: true } },
      assignedTo: { select: { name: true } },
    },
    orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
    take: MAX_REPORT_ROWS + 1,
  });
  const { rows: followUps, truncated } = trimRows(fetched);

  let open = 0;
  let overdue = 0;
  let completed = 0;
  let cancelled = 0;
  const rows: ReportRow[] = followUps.map((followUp) => {
    const isOpen = ACTIVE_FOLLOW_UP_STATUSES.includes(followUp.status);
    const isOverdue = isOpen && followUp.scheduledAt.getTime() < now.getTime();
    if (isOpen) open += 1;
    if (isOverdue) overdue += 1;
    if (followUp.status === 'COMPLETED') completed += 1;
    if (followUp.status === 'CANCELLED') cancelled += 1;
    return {
      id: followUp.id,
      cells: {
        title: followUp.title,
        client: followUp.client?.companyName ?? '—',
        enquiry: followUp.enquiry?.title ?? '—',
        assignee: followUp.assignedTo?.name ?? 'Unassigned',
        priority: humanize(followUp.priority),
        status: humanize(followUp.status),
        scheduledAt: formatDateTime(followUp.scheduledAt),
        completedAt: followUp.completedAt ? formatDateTime(followUp.completedAt) : '—',
        overdue: isOverdue ? 'Yes' : 'No',
      },
    };
  });

  return {
    columns: [
      { key: 'title', label: 'Follow-up' },
      { key: 'client', label: 'Client' },
      { key: 'enquiry', label: 'Enquiry' },
      { key: 'assignee', label: 'Assignee' },
      { key: 'priority', label: 'Priority' },
      { key: 'status', label: 'Status' },
      { key: 'scheduledAt', label: 'Scheduled' },
      { key: 'completedAt', label: 'Completed' },
      { key: 'overdue', label: 'Overdue' },
    ],
    rows,
    summary: [
      { label: 'Follow-ups', value: String(rows.length) },
      { label: 'Open', value: String(open) },
      { label: 'Overdue', value: String(overdue) },
      { label: 'Completed', value: String(completed) },
      { label: 'Cancelled', value: String(cancelled) },
    ],
    notes: ['Open means Pending or In progress. Overdue means open and past the scheduled time.'],
    truncated,
  };
}

async function buildTeamWorkload(actor: Actor, range: DateRange, filters: ReportFilters): Promise<ReportBody> {
  const allMembers = await computeTeamMetrics(
    actor,
    { from: range.fromDate, toExclusive: range.toExclusive },
    new Date(),
  );
  const members = filters.ids ? allMembers.filter((member) => filters.ids!.includes(member.id)) : allMembers;
  const rows: ReportRow[] = members.map((member) => ({
    id: member.id,
    cells: {
      member: member.name,
      role: humanize(member.role),
      status: member.isActive ? 'Active' : 'Inactive',
      projectsManaged: String(member.projectsManaged),
      openTasks: String(member.openTasks),
      overdueTasks: String(member.overdueTasks),
      tasksAssigned: String(member.tasksAssigned),
      completedTasks: String(member.completedTasks),
      openFollowUps: String(member.openFollowUps),
      followUpsCompleted: String(member.followUpsCompleted),
      upcomingFollowUps: String(member.upcomingFollowUps),
    },
  }));

  return {
    columns: [
      { key: 'member', label: 'Team member' },
      { key: 'role', label: 'Role' },
      { key: 'status', label: 'Status' },
      { key: 'projectsManaged', label: 'Projects managed', align: 'right' },
      { key: 'openTasks', label: 'Open tasks', align: 'right' },
      { key: 'overdueTasks', label: 'Overdue tasks', align: 'right' },
      { key: 'tasksAssigned', label: 'Tasks assigned (period)', align: 'right' },
      { key: 'completedTasks', label: 'Completed tasks (period)', align: 'right' },
      { key: 'openFollowUps', label: 'Open follow-ups', align: 'right' },
      { key: 'followUpsCompleted', label: 'Follow-ups completed (period)', align: 'right' },
      { key: 'upcomingFollowUps', label: 'Upcoming follow-ups', align: 'right' },
    ],
    rows,
    summary: [
      { label: 'Members', value: String(rows.length) },
      { label: 'Total open tasks', value: String(members.reduce((sum, m) => sum + m.openTasks, 0)) },
      { label: 'Total overdue tasks', value: String(members.reduce((sum, m) => sum + m.overdueTasks, 0)) },
      { label: 'Total open follow-ups', value: String(members.reduce((sum, m) => sum + m.openFollowUps, 0)) },
    ],
    notes: [
      'These are objective operational figures, not an employee ranking.',
      'Period columns count work dated inside the selected period. Workload columns show the current state.',
      ...(isEmployee(actor) ? ['As an employee you can export only your own row.'] : []),
    ],
    truncated: false,
  };
}

async function buildDocumentInventory(actor: Actor, range: DateRange, filters: ReportFilters): Promise<ReportBody> {
  const visibility = await documentVisibilityWhere(actor);
  const and: Prisma.DocumentWhereInput[] = [visibility];
  if (range.where) and.push({ createdAt: range.where });
  if (filters.includeArchived) {
    // Both active and archived records are included.
  } else {
    and.push({ archivedAt: null });
  }
  if (filters.clientId) and.push({ clientId: filters.clientId });
  if (filters.projectId) and.push({ projectId: filters.projectId });
  if (filters.category) and.push({ category: filters.category as DocumentCategory });
  if (filters.ids) and.push({ id: { in: filters.ids } });

  const fetched = await prisma.document.findMany({
    where: { AND: and },
    include: {
      uploadedBy: { select: { name: true } },
      client: { select: { companyName: true } },
      enquiry: { select: { title: true } },
      project: { select: { projectCode: true, title: true } },
      task: { select: { title: true } },
      versions: {
        orderBy: { versionNumber: 'desc' },
        take: 1,
        select: { versionNumber: true, originalFilename: true, mimeType: true, fileSize: true },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: MAX_REPORT_ROWS + 1,
  });
  const { rows: documents, truncated } = trimRows(fetched);

  let archived = 0;
  let totalBytes = 0;
  const rows: ReportRow[] = documents.map((document) => {
    const latest = document.versions[0];
    if (document.archivedAt) archived += 1;
    totalBytes += latest?.fileSize ?? 0;
    const extension = latest?.originalFilename.includes('.')
      ? latest.originalFilename.slice(latest.originalFilename.lastIndexOf('.') + 1).toUpperCase()
      : '—';
    return {
      id: document.id,
      cells: {
        name: document.name,
        category: humanize(document.category),
        client: document.client?.companyName ?? '—',
        enquiry: document.enquiry?.title ?? '—',
        project: document.project ? `${document.project.projectCode} · ${document.project.title}` : '—',
        task: document.task?.title ?? '—',
        version: latest ? `v${latest.versionNumber}` : '—',
        fileType: extension,
        fileSize: latest ? formatFileSize(latest.fileSize) : '—',
        uploadedBy: document.uploadedBy.name,
        createdAt: formatDate(document.createdAt),
        archived: document.archivedAt ? 'Yes' : 'No',
      },
    };
  });

  return {
    columns: [
      { key: 'name', label: 'Document' },
      { key: 'category', label: 'Category' },
      { key: 'client', label: 'Client' },
      { key: 'enquiry', label: 'Enquiry' },
      { key: 'project', label: 'Project' },
      { key: 'task', label: 'Task' },
      { key: 'version', label: 'Version' },
      { key: 'fileType', label: 'Type' },
      { key: 'fileSize', label: 'Size', align: 'right' },
      { key: 'uploadedBy', label: 'Uploaded by' },
      { key: 'createdAt', label: 'Uploaded' },
      { key: 'archived', label: 'Archived' },
    ],
    rows,
    summary: [
      { label: 'Documents', value: String(rows.length) },
      { label: 'Total size (latest versions)', value: formatFileSize(totalBytes) },
      { label: 'Archived', value: String(archived) },
    ],
    notes: [
      'Only documents the requesting user can access are included. Private storage keys are never exported.',
    ],
    truncated,
  };
}

async function buildFinancialSummary(actor: Actor, range: DateRange, filters: ReportFilters): Promise<ReportBody> {
  const and: Prisma.ProjectWhereInput[] = [visibleProjectWhere(actor)];
  if (range.where) and.push({ createdAt: range.where });
  if (filters.status) and.push({ status: filters.status as ProjectStatus });
  if (filters.clientId) and.push({ clientId: filters.clientId });
  if (filters.projectId) and.push({ id: filters.projectId });
  if (filters.ids) and.push({ id: { in: filters.ids } });

  const fetched = await prisma.project.findMany({
    where: { AND: and },
    include: { client: { select: { companyName: true } } },
    orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
    take: MAX_REPORT_ROWS + 1,
  });
  const { rows: projects, truncated } = trimRows(fetched);

  let budgetTotal = 0;
  let costTotal = 0;
  const rows: ReportRow[] = projects.map((project) => {
    const budget = toNumber(project.estimatedBudget);
    const cost = toNumber(project.actualCost);
    budgetTotal += budget ?? 0;
    costTotal += cost ?? 0;
    return {
      id: project.id,
      cells: {
        projectCode: project.projectCode,
        title: project.title,
        client: project.client.companyName,
        serviceCategory: project.serviceCategory ?? '—',
        status: humanize(project.status),
        estimatedBudget: formatINR(budget),
        actualCost: formatINR(cost),
        variance: budget !== null && cost !== null ? formatINR(roundTo(budget - cost, 2)) : '—',
        budgetUsed:
          budget !== null && budget > 0 && cost !== null
            ? percent(roundTo((cost / budget) * 100, 1))
            : '—',
      },
    };
  });

  const variance = roundTo(budgetTotal - costTotal, 2);
  return {
    columns: [
      { key: 'projectCode', label: 'Code' },
      { key: 'title', label: 'Project' },
      { key: 'client', label: 'Client' },
      { key: 'serviceCategory', label: 'Service category' },
      { key: 'status', label: 'Status' },
      { key: 'estimatedBudget', label: 'Estimated budget', align: 'right' },
      { key: 'actualCost', label: 'Actual cost', align: 'right' },
      { key: 'variance', label: 'Budget - cost', align: 'right' },
      { key: 'budgetUsed', label: 'Budget used', align: 'right' },
    ],
    rows,
    summary: [
      { label: 'Projects', value: String(rows.length) },
      { label: 'Total estimated budget', value: formatINR(budgetTotal) },
      { label: 'Total actual cost', value: formatINR(costTotal) },
      { label: 'Budget minus cost', value: formatINR(variance) },
      {
        label: 'Budget utilisation',
        value: budgetTotal > 0 ? formatPercent(roundTo((costTotal / budgetTotal) * 100, 1)) : '—',
      },
      { label: 'Confirmed revenue', value: 'Not tracked' },
    ],
    notes: [REVENUE_NOTE],
    truncated,
  };
}

// ---------- Public API ----------

export async function buildReportData(
  actor: Actor,
  type: ReportType,
  filters: ReportFilters,
  now: Date = new Date(),
): Promise<ReportData> {
  validateReportFilters(type, filters);
  const range = resolveReportDateRange(filters.from, filters.to);

  let body: ReportBody;
  switch (type) {
    case 'client-directory':
      body = await buildClientDirectory(actor, range, filters);
      break;
    case 'enquiry-summary':
      body = await buildEnquirySummary(actor, range, filters);
      break;
    case 'enquiry-conversion':
      body = await buildEnquiryConversion(actor, range, filters);
      break;
    case 'project-overview':
      body = await buildProjectOverview(actor, range, filters, now);
      break;
    case 'project-progress':
      body = await buildProjectProgress(actor, range, filters, now);
      break;
    case 'task-status':
      body = await buildTaskStatus(actor, range, filters, now);
      break;
    case 'follow-up-summary':
      body = await buildFollowUpSummary(actor, range, filters, now);
      break;
    case 'team-workload':
      body = await buildTeamWorkload(actor, range, filters);
      break;
    case 'document-inventory':
      body = await buildDocumentInventory(actor, range, filters);
      break;
    case 'financial-summary':
      body = await buildFinancialSummary(actor, range, filters);
      break;
  }

  // Record selection (filters.ids) is applied inside each builder before the
  // summary is calculated, so summary figures always match the exported rows.
  const rows = body.rows;

  return {
    type,
    title: REPORT_TYPE_LABELS[type],
    generatedAt: now.toISOString(),
    filtersSummary: filtersSummaryFor(type, range, filters),
    columns: body.columns,
    rows,
    summary: body.summary,
    notes: body.notes,
    totalRows: rows.length,
    truncated: body.truncated,
  };
}

export function reportPreview(report: ReportData) {
  return {
    ...report,
    totalRows: report.rows.length,
    rows: report.rows.slice(0, PREVIEW_ROW_LIMIT),
    previewLimit: PREVIEW_ROW_LIMIT,
    previewTruncated: report.rows.length > PREVIEW_ROW_LIMIT,
  };
}
