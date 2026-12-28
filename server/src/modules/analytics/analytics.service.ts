import type {
  ClientStatus,
  EnquirySource,
  EnquiryStatus,
  FollowUpStatus,
  Prisma,
  ProjectPriority,
  ProjectStatus,
  TaskPriority,
  TaskStatus,
} from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { roundTo, toNumber } from '../../utils/format.js';
import {
  clientVisibilityWhere,
  followUpVisibilityWhere,
  isEmployee,
  projectVisibilityWhere,
  type Actor,
} from '../access/access.service.js';
import { ACTIVE_FOLLOW_UP_STATUSES } from '../follow-ups/follow-ups.service.js';
import {
  CLOSED_PROJECT_STATUSES,
  UPCOMING_DAYS,
  computeTaskProgress,
  isTaskOverdue,
} from '../projects/progress.js';
import {
  addDays,
  countTrend,
  moneyTrend,
  type AnalyticsRangeInput,
  type MoneyTrendPoint,
  type ResolvedRange,
  type TrendPoint,
  resolveAnalyticsRange,
} from './analytics.period.js';

export const CONVERSION_RATE_FORMULA =
  'Conversion rate = converted enquiries / total enquiries × 100. Both counts use non-archived enquiries received in the selected period (status-based). It is 0 when there are no enquiries.';

export const AVERAGE_CONVERSION_FORMULA =
  'Average time to conversion = mean of (convertedAt - receivedAt) in days for non-archived enquiries received in the selected period that have a conversion date. It is null when no converted enquiry has a conversion date.';

export const REVENUE_NOTE =
  'ClientFlow does not track invoiced or confirmed revenue. Estimated project budget is a plan, not revenue. Actual project cost is a recorded cost, not income.';

const PROJECT_STATUS_ORDER: ProjectStatus[] = [
  'PLANNING',
  'IN_PROGRESS',
  'UNDER_REVIEW',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];
const PROJECT_PRIORITY_ORDER: ProjectPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const TASK_STATUS_ORDER: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'BLOCKED'];
const TASK_PRIORITY_ORDER: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const CLIENT_STATUS_ORDER: ClientStatus[] = ['ACTIVE', 'INACTIVE', 'ARCHIVED'];
const ENQUIRY_STATUS_ORDER: EnquiryStatus[] = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'PROPOSAL_SENT',
  'CONVERTED',
  'LOST',
];
const ENQUIRY_SOURCE_ORDER: EnquirySource[] = [
  'WEBSITE',
  'REFERRAL',
  'SOCIAL_MEDIA',
  'EMAIL',
  'PHONE',
  'DIRECT_CONTACT',
  'OTHER',
];
const FOLLOW_UP_STATUS_ORDER: FollowUpStatus[] = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

const rangeFilter = (range: ResolvedRange): Prisma.DateTimeFilter => ({
  gte: range.from,
  lt: range.toExclusive,
});

/** Non-archived projects the actor can see (ADMIN/MANAGER: all). */
export function visibleProjectWhere(actor: Actor): Prisma.ProjectWhereInput {
  return { AND: [projectVisibilityWhere(actor), { archivedAt: null }] };
}

/** Tasks in non-archived projects the actor can see. */
export function visibleTaskWhere(actor: Actor): Prisma.TaskWhereInput {
  return { project: visibleProjectWhere(actor) };
}

function employeeEnquiryWhere(actor: Actor): Prisma.EnquiryWhereInput {
  return isEmployee(actor) ? { assignedToId: actor.userId } : {};
}

function rate(numerator: number, denominator: number): number | null {
  if (denominator === 0) return null;
  return roundTo((numerator / denominator) * 100, 1);
}

// ---------- 1. Business overview ----------

export async function getOverviewAnalytics(
  actor: Actor,
  input: AnalyticsRangeInput,
  now: Date = new Date(),
) {
  const range = resolveAnalyticsRange(input, now);

  const clientWhere: Prisma.ClientWhereInput = {
    AND: [
      clientVisibilityWhere(actor),
      { status: { not: 'ARCHIVED' }, createdAt: rangeFilter(range) },
    ],
  };
  const enquiryWhere: Prisma.EnquiryWhereInput = {
    AND: [
      employeeEnquiryWhere(actor),
      { archivedAt: null, receivedAt: rangeFilter(range) },
    ],
  };
  const projectWhere: Prisma.ProjectWhereInput = {
    AND: [visibleProjectWhere(actor), { createdAt: rangeFilter(range) }],
  };
  const taskWhere: Prisma.TaskWhereInput = {
    AND: [visibleTaskWhere(actor), { createdAt: rangeFilter(range) }],
  };
  const followUpBase = await followUpVisibilityWhere(actor);
  const followUpWhere: Prisma.FollowUpWhereInput = {
    AND: [followUpBase, { createdAt: rangeFilter(range) }],
  };
  const openProjectFilter: Prisma.ProjectWhereInput = {
    status: { notIn: [...CLOSED_PROJECT_STATUSES] },
  };
  const openFollowUpFilter: Prisma.FollowUpWhereInput = {
    status: { in: ACTIVE_FOLLOW_UP_STATUSES },
  };

  const [
    totalClients,
    activeClients,
    totalEnquiries,
    newEnquiries,
    qualifiedEnquiries,
    convertedEnquiries,
    totalProjects,
    activeProjects,
    completedProjects,
    overdueProjects,
    totalTasks,
    completedTasks,
    overdueTasks,
    pendingFollowUps,
    overdueFollowUps,
    clientRows,
    enquiryRows,
    projectRows,
    completedProjectRows,
    completedTaskRows,
    budgetRows,
  ] = await Promise.all([
    prisma.client.count({ where: clientWhere }),
    prisma.client.count({ where: { AND: [clientWhere, { status: 'ACTIVE' }] } }),
    prisma.enquiry.count({ where: enquiryWhere }),
    prisma.enquiry.count({ where: { AND: [enquiryWhere, { status: 'NEW' }] } }),
    prisma.enquiry.count({ where: { AND: [enquiryWhere, { status: 'QUALIFIED' }] } }),
    prisma.enquiry.count({ where: { AND: [enquiryWhere, { status: 'CONVERTED' }] } }),
    prisma.project.count({ where: projectWhere }),
    prisma.project.count({ where: { AND: [projectWhere, { status: 'IN_PROGRESS' }] } }),
    prisma.project.count({ where: { AND: [projectWhere, { status: 'COMPLETED' }] } }),
    prisma.project.count({
      where: { AND: [projectWhere, openProjectFilter, { deadline: { lt: now } }] },
    }),
    prisma.task.count({ where: taskWhere }),
    prisma.task.count({ where: { AND: [taskWhere, { status: 'COMPLETED' }] } }),
    prisma.task.count({
      where: { AND: [taskWhere, { status: { not: 'COMPLETED' }, dueDate: { lt: now } }] },
    }),
    prisma.followUp.count({ where: { AND: [followUpWhere, openFollowUpFilter] } }),
    prisma.followUp.count({
      where: { AND: [followUpWhere, openFollowUpFilter, { scheduledAt: { lt: now } }] },
    }),
    prisma.client.findMany({ where: clientWhere, select: { createdAt: true } }),
    prisma.enquiry.findMany({ where: enquiryWhere, select: { receivedAt: true } }),
    prisma.project.findMany({
      where: projectWhere,
      select: { createdAt: true, estimatedBudget: true, actualCost: true },
    }),
    prisma.project.findMany({
      where: { AND: [visibleProjectWhere(actor), { completedAt: rangeFilter(range) }] },
      select: { completedAt: true },
    }),
    prisma.task.findMany({
      where: { AND: [visibleTaskWhere(actor), { completedAt: rangeFilter(range) }] },
      select: { completedAt: true },
    }),
    prisma.project.findMany({
      where: projectWhere,
      select: { createdAt: true, estimatedBudget: true, actualCost: true },
    }),
  ]);

  const conversionRate =
    totalEnquiries === 0 ? 0 : roundTo((convertedEnquiries / totalEnquiries) * 100, 1);

  const trends: {
    enquiryCreation: TrendPoint[];
    clientAcquisition: TrendPoint[];
    projectCreation: TrendPoint[];
    projectCompletion: TrendPoint[];
    taskCompletion: TrendPoint[];
    budget: MoneyTrendPoint[];
  } = {
    enquiryCreation: countTrend(
      enquiryRows.map((row) => row.receivedAt),
      range,
    ),
    clientAcquisition: countTrend(
      clientRows.map((row) => row.createdAt),
      range,
    ),
    projectCreation: countTrend(
      projectRows.map((row) => row.createdAt),
      range,
    ),
    projectCompletion: countTrend(
      completedProjectRows
        .map((row) => row.completedAt)
        .filter((date): date is Date => date !== null),
      range,
    ),
    taskCompletion: countTrend(
      completedTaskRows
        .map((row) => row.completedAt)
        .filter((date): date is Date => date !== null),
      range,
    ),
    budget: moneyTrend(budgetRows, range),
  };

  return {
    range,
    overview: {
      totalClients,
      activeClients,
      totalEnquiries,
      newEnquiries,
      qualifiedEnquiries,
      convertedEnquiries,
      conversionRate,
      totalProjects,
      activeProjects,
      completedProjects,
      overdueProjects,
      totalTasks,
      completedTasks,
      overdueTasks,
      pendingFollowUps,
      overdueFollowUps,
    },
    trends,
    formulas: {
      conversionRate: CONVERSION_RATE_FORMULA,
    },
    currency: 'INR' as const,
  };
}

// ---------- 2. Client analytics ----------

export async function getClientAnalytics(
  actor: Actor,
  input: AnalyticsRangeInput & { industry?: string },
  now: Date = new Date(),
) {
  const range = resolveAnalyticsRange(input, now);
  const baseWhere: Prisma.ClientWhereInput = {
    AND: [
      clientVisibilityWhere(actor),
      { status: { not: 'ARCHIVED' }, createdAt: rangeFilter(range) },
    ],
  };

  const industryRows = await prisma.client.findMany({
    where: {
      AND: [
        clientVisibilityWhere(actor),
        { status: { not: 'ARCHIVED' }, industry: { not: null } },
      ],
    },
    distinct: ['industry'],
    orderBy: { industry: 'asc' },
    select: { industry: true },
  });
  const industries = industryRows
    .map((row) => row.industry)
    .filter((value): value is string => typeof value === 'string' && value.length > 0);

  const industry = input.industry?.trim();
  const filteredWhere: Prisma.ClientWhereInput = industry
    ? { AND: [baseWhere, { industry: { equals: industry, mode: 'insensitive' } }] }
    : baseWhere;

  const clients = await prisma.client.findMany({
    where: filteredWhere,
    select: {
      id: true,
      companyName: true,
      status: true,
      industry: true,
      createdAt: true,
      projects: {
        where: { archivedAt: null },
        select: { id: true, status: true },
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  let activeClients = 0;
  let inactiveClients = 0;
  let clientsWithActiveProjects = 0;
  const byIndustry = new Map<string, number>();
  let totalProjects = 0;
  let completedProjects = 0;
  let activeProjects = 0;

  const topClients = clients
    .map((client) => {
      if (client.status === 'ACTIVE') activeClients += 1;
      else if (client.status === 'INACTIVE') inactiveClients += 1;

      const industryLabel = client.industry?.trim() || 'Unspecified';
      byIndustry.set(industryLabel, (byIndustry.get(industryLabel) ?? 0) + 1);

      const projectCount = client.projects.length;
      const completed = client.projects.filter((project) => project.status === 'COMPLETED').length;
      const active = client.projects.filter((project) => project.status === 'IN_PROGRESS').length;
      if (active > 0) clientsWithActiveProjects += 1;
      totalProjects += projectCount;
      completedProjects += completed;
      activeProjects += active;

      return {
        id: client.id,
        companyName: client.companyName,
        status: client.status,
        industry: client.industry,
        projectCount,
        activeProjectCount: active,
        completedProjectCount: completed,
      };
    })
    .sort((a, b) => b.projectCount - a.projectCount || a.companyName.localeCompare(b.companyName))
    .slice(0, 10);

  return {
    range,
    filters: { industry: industry || null },
    industries,
    summary: {
      totalClients: clients.length,
      activeClients,
      inactiveClients,
      clientsWithActiveProjects,
      clientsWithoutActiveProjects: clients.length - clientsWithActiveProjects,
      projectCompletionSummary: {
        totalProjects,
        activeProjects,
        completedProjects,
        completionRate: rate(completedProjects, totalProjects),
      },
    },
    clientsByIndustry: [...byIndustry.entries()]
      .map(([industryName, count]) => ({ industry: industryName, count }))
      .sort((a, b) => b.count - a.count || a.industry.localeCompare(b.industry)),
    newClientsTrend: countTrend(
      clients.map((client) => client.createdAt),
      range,
    ),
    topClientsByProjectCount: topClients,
  };
}

// ---------- 3. Enquiry analytics ----------

export async function getEnquiryAnalytics(
  actor: Actor,
  input: AnalyticsRangeInput,
  now: Date = new Date(),
) {
  const range = resolveAnalyticsRange(input, now);
  const where: Prisma.EnquiryWhereInput = {
    AND: [
      employeeEnquiryWhere(actor),
      { archivedAt: null, receivedAt: rangeFilter(range) },
    ],
  };

  const rows = await prisma.enquiry.findMany({
    where,
    select: {
      status: true,
      source: true,
      requestedService: true,
      receivedAt: true,
      convertedAt: true,
    },
  });

  const statusCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  const serviceCounts = new Map<string, number>();
  let converted = 0;
  let lost = 0;
  let conversionDaysTotal = 0;
  let convertedWithDates = 0;

  for (const row of rows) {
    statusCounts.set(row.status, (statusCounts.get(row.status) ?? 0) + 1);
    sourceCounts.set(row.source, (sourceCounts.get(row.source) ?? 0) + 1);
    const service = row.requestedService.trim() || 'Unspecified';
    serviceCounts.set(service, (serviceCounts.get(service) ?? 0) + 1);
    if (row.status === 'CONVERTED') converted += 1;
    if (row.status === 'LOST') lost += 1;
    if (row.convertedAt) {
      conversionDaysTotal += (row.convertedAt.getTime() - row.receivedAt.getTime()) / 86_400_000;
      convertedWithDates += 1;
    }
  }

  return {
    range,
    summary: {
      totalEnquiries: rows.length,
      newEnquiries: statusCounts.get('NEW') ?? 0,
      qualifiedEnquiries: statusCounts.get('QUALIFIED') ?? 0,
      convertedEnquiries: converted,
      lostEnquiries: lost,
      conversionRate: rows.length === 0 ? 0 : roundTo((converted / rows.length) * 100, 1),
      averageDaysToConversion:
        convertedWithDates === 0 ? null : roundTo(conversionDaysTotal / convertedWithDates, 1),
      convertedWithConversionDate: convertedWithDates,
    },
    byStatus: ENQUIRY_STATUS_ORDER.map((status) => ({
      status,
      count: statusCounts.get(status) ?? 0,
    })),
    bySource: ENQUIRY_SOURCE_ORDER.map((source) => ({
      source,
      count: sourceCounts.get(source) ?? 0,
    })),
    byRequestedService: [...serviceCounts.entries()]
      .map(([service, count]) => ({ service, count }))
      .sort((a, b) => b.count - a.count || a.service.localeCompare(b.service))
      .slice(0, 15),
    trend: countTrend(
      rows.map((row) => row.receivedAt),
      range,
    ),
    formulas: {
      conversionRate: CONVERSION_RATE_FORMULA,
      averageTimeToConversion: AVERAGE_CONVERSION_FORMULA,
    },
  };
}

// ---------- 4. Project and task analytics ----------

export async function getProjectAnalytics(
  actor: Actor,
  input: AnalyticsRangeInput,
  now: Date = new Date(),
) {
  const range = resolveAnalyticsRange(input, now);
  const projectWhere: Prisma.ProjectWhereInput = {
    AND: [visibleProjectWhere(actor), { createdAt: rangeFilter(range) }],
  };
  const taskWhere: Prisma.TaskWhereInput = {
    AND: [visibleTaskWhere(actor), { createdAt: rangeFilter(range) }],
  };
  const upcomingUntil = addDays(now, UPCOMING_DAYS);
  const approachingWhere: Prisma.ProjectWhereInput = {
    AND: [
      visibleProjectWhere(actor),
      { status: { notIn: [...CLOSED_PROJECT_STATUSES] } },
      { deadline: { gte: now, lte: upcomingUntil } },
    ],
  };

  const [projects, taskRows, completedTaskRows, approachingCount, approachingProjects] =
    await Promise.all([
      prisma.project.findMany({
        where: projectWhere,
        select: {
          id: true,
          projectCode: true,
          title: true,
          status: true,
          priority: true,
          deadline: true,
          client: { select: { companyName: true } },
          projectManager: { select: { name: true } },
          tasks: { select: { status: true, dueDate: true } },
          milestones: {
            select: {
              status: true,
              tasks: { select: { status: true, dueDate: true } },
            },
          },
        },
        orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
      }),
      prisma.task.findMany({
        where: taskWhere,
        select: { status: true, priority: true, dueDate: true },
      }),
      prisma.task.findMany({
        where: { AND: [visibleTaskWhere(actor), { completedAt: rangeFilter(range) }] },
        select: { completedAt: true },
      }),
      prisma.project.count({ where: approachingWhere }),
      prisma.project.findMany({
        where: approachingWhere,
        select: {
          id: true,
          projectCode: true,
          title: true,
          status: true,
          deadline: true,
          client: { select: { companyName: true } },
          tasks: { select: { status: true, dueDate: true } },
        },
        orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
        take: 10,
      }),
    ]);

  const projectStatusCounts = new Map<string, number>();
  const projectPriorityCounts = new Map<string, number>();
  let activeProjects = 0;
  let completedProjects = 0;
  let overdueProjects = 0;
  let totalMilestones = 0;
  let completedMilestones = 0;
  const projectProgressValues: number[] = [];

  for (const project of projects) {
    projectStatusCounts.set(project.status, (projectStatusCounts.get(project.status) ?? 0) + 1);
    projectPriorityCounts.set(project.priority, (projectPriorityCounts.get(project.priority) ?? 0) + 1);
    if (project.status === 'IN_PROGRESS') activeProjects += 1;
    if (project.status === 'COMPLETED') completedProjects += 1;
    if (
      !CLOSED_PROJECT_STATUSES.includes(project.status as (typeof CLOSED_PROJECT_STATUSES)[number]) &&
      project.deadline.getTime() < now.getTime()
    ) {
      overdueProjects += 1;
    }
    const progress = computeTaskProgress(project.tasks, now).progress;
    if (progress !== null) projectProgressValues.push(progress);
    for (const milestone of project.milestones) {
      totalMilestones += 1;
      if (milestone.status === 'COMPLETED') completedMilestones += 1;
    }
  }

  const avgProjectProgress =
    projectProgressValues.length === 0
      ? null
      : roundTo(
          projectProgressValues.reduce((sum, value) => sum + value, 0) /
            projectProgressValues.length,
          1,
        );

  const projectSummaries = projects.slice(0, 100).map((project) => {
    const progress = computeTaskProgress(project.tasks, now);
    const milestoneProgressValues = project.milestones
      .map((milestone) => computeTaskProgress(milestone.tasks, now).progress)
      .filter((value): value is number => value !== null);
    const milestoneCompleted = project.milestones.filter(
      (milestone) => milestone.status === 'COMPLETED',
    ).length;
    return {
      id: project.id,
      projectCode: project.projectCode,
      title: project.title,
      clientName: project.client.companyName,
      managerName: project.projectManager?.name ?? null,
      status: project.status,
      priority: project.priority,
      deadline: project.deadline,
      progress,
      milestones: {
        total: project.milestones.length,
        completed: milestoneCompleted,
        completionRate: rate(milestoneCompleted, project.milestones.length),
        averageTaskProgress:
          milestoneProgressValues.length === 0
            ? null
            : roundTo(
                milestoneProgressValues.reduce((sum, value) => sum + value, 0) /
                  milestoneProgressValues.length,
                1,
              ),
      },
    };
  });

  const taskStatusCounts = new Map<string, number>();
  const taskPriorityCounts = new Map<string, number>();
  let completedTasks = 0;
  let overdueTasks = 0;
  for (const task of taskRows) {
    taskStatusCounts.set(task.status, (taskStatusCounts.get(task.status) ?? 0) + 1);
    taskPriorityCounts.set(task.priority, (taskPriorityCounts.get(task.priority) ?? 0) + 1);
    if (task.status === 'COMPLETED') completedTasks += 1;
    if (isTaskOverdue(task, now)) overdueTasks += 1;
  }

  return {
    range,
    projects: {
      summary: {
        totalProjects: projects.length,
        activeProjects,
        completedProjects,
        overdueProjects,
        approachingDeadlineProjects: approachingCount,
        averageTaskCompletionRate: avgProjectProgress,
        milestoneCompletionRate: rate(completedMilestones, totalMilestones),
        totalMilestones,
        completedMilestones,
      },
      byStatus: PROJECT_STATUS_ORDER.map((status) => ({
        status,
        count: projectStatusCounts.get(status) ?? 0,
      })),
      byPriority: PROJECT_PRIORITY_ORDER.map((priority) => ({
        priority,
        count: projectPriorityCounts.get(priority) ?? 0,
      })),
      approachingDeadlines: approachingProjects.map((project) => {
        const progress = computeTaskProgress(project.tasks, now);
        const daysLeft = Math.max(
          0,
          Math.ceil((project.deadline.getTime() - now.getTime()) / 86_400_000),
        );
        return {
          id: project.id,
          projectCode: project.projectCode,
          title: project.title,
          clientName: project.client.companyName,
          status: project.status,
          deadline: project.deadline,
          daysLeft,
          progress: progress.progress,
        };
      }),
      projectSummaries,
      projectSummariesTotal: projects.length,
      projectSummariesTruncated: projects.length > 100,
      progressFormula:
        'Project progress = completed tasks / total tasks × 100 (whole number, null when no tasks). Average task completion rate = mean of project progress values for projects in the period that have tasks.',
    },
    tasks: {
      summary: {
        totalTasks: taskRows.length,
        completedTasks,
        overdueTasks,
        openTasks: taskRows.length - completedTasks,
        completionRate: rate(completedTasks, taskRows.length),
      },
      byStatus: TASK_STATUS_ORDER.map((status) => ({
        status,
        count: taskStatusCounts.get(status) ?? 0,
      })),
      byPriority: TASK_PRIORITY_ORDER.map((priority) => ({
        priority,
        count: taskPriorityCounts.get(priority) ?? 0,
      })),
      completedTrend: countTrend(
        completedTaskRows
          .map((row) => row.completedAt)
          .filter((date): date is Date => date !== null),
        range,
      ),
    },
    currency: 'INR' as const,
  };
}

// ---------- 5. Team performance analytics ----------

export interface TeamMemberMetrics {
  id: string;
  name: string;
  role: string;
  isActive: boolean;
  projectsManaged: number;
  tasksAssigned: number;
  completedTasks: number;
  overdueTasks: number;
  openTasks: number;
  followUpsCompleted: number;
  upcomingFollowUps: number;
  openFollowUps: number;
  workload: {
    openTasks: number;
    overdueTasks: number;
    openFollowUps: number;
    upcomingFollowUps: number;
    totalOpenItems: number;
  };
}

function groupCount(
  rows: Array<{ _count: { _all: number } } & Record<string, unknown>>,
  field: string,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    const key = row[field];
    if (typeof key === 'string') map.set(key, row._count._all);
  }
  return map;
}

export interface TeamPeriod {
  from?: Date;
  toExclusive?: Date;
}

/** Optional half-open date filter used by team metrics (reports can be open-ended). */
function periodDateFilter(period: TeamPeriod): Prisma.DateTimeFilter | undefined {
  if (!period.from && !period.toExclusive) return undefined;
  const filter: Prisma.DateTimeFilter = {};
  if (period.from) filter.gte = period.from;
  if (period.toExclusive) filter.lt = period.toExclusive;
  return filter;
}

/**
 * Shared team metrics used by the team analytics section and the team workload
 * report. ADMIN/MANAGER get every active user; EMPLOYEE gets only their own row.
 */
export async function computeTeamMetrics(
  actor: Actor,
  period: TeamPeriod,
  now: Date = new Date(),
): Promise<TeamMemberMetrics[]> {
  const teamWide = !isEmployee(actor);

  // ADMIN and MANAGER get team-wide operational figures. EMPLOYEE gets only
  // their own row, even if they ask for the team endpoint.
  const members = await prisma.user.findMany({
    where: teamWide ? { isActive: true } : { id: actor.userId },
    select: { id: true, name: true, role: true, isActive: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  const memberIds = members.map((member) => member.id);

  if (memberIds.length === 0) return [];

  const createdFilter = periodDateFilter(period);
  const completedFilter = periodDateFilter(period);
  const projectVisibility = visibleProjectWhere(actor);
  const taskBase = visibleTaskWhere(actor);
  const followUpBase = await followUpVisibilityWhere(actor);

  const [
    managedRows,
    assignedRows,
    completedRows,
    overdueRows,
    openTaskRows,
    followUpCompletedRows,
    followUpUpcomingRows,
    followUpOpenRows,
  ] = await Promise.all([
    prisma.project.groupBy({
      by: ['projectManagerId'],
      where: { AND: [projectVisibility, { projectManagerId: { in: memberIds } }] },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ['assignedToId'],
      where: {
        AND: [
          taskBase,
          { assignedToId: { in: memberIds } },
          ...(createdFilter ? [{ createdAt: createdFilter }] : []),
        ],
      },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ['assignedToId'],
      where: {
        AND: [
          taskBase,
          { assignedToId: { in: memberIds } },
          ...(completedFilter ? [{ completedAt: completedFilter }] : []),
        ],
      },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ['assignedToId'],
      where: {
        AND: [
          taskBase,
          { assignedToId: { in: memberIds } },
          { status: { not: 'COMPLETED' }, dueDate: { lt: now } },
        ],
      },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ['assignedToId'],
      where: {
        AND: [
          taskBase,
          { assignedToId: { in: memberIds } },
          { status: { not: 'COMPLETED' } },
        ],
      },
      _count: { _all: true },
    }),
    prisma.followUp.groupBy({
      by: ['assignedToId'],
      where: {
        AND: [
          followUpBase,
          { assignedToId: { in: memberIds } },
          { status: 'COMPLETED' },
          ...(completedFilter ? [{ completedAt: completedFilter }] : []),
        ],
      },
      _count: { _all: true },
    }),
    prisma.followUp.groupBy({
      by: ['assignedToId'],
      where: {
        AND: [
          followUpBase,
          { assignedToId: { in: memberIds } },
          { status: { in: ACTIVE_FOLLOW_UP_STATUSES }, scheduledAt: { gte: now } },
        ],
      },
      _count: { _all: true },
    }),
    prisma.followUp.groupBy({
      by: ['assignedToId'],
      where: {
        AND: [
          followUpBase,
          { assignedToId: { in: memberIds } },
          { status: { in: ACTIVE_FOLLOW_UP_STATUSES } },
        ],
      },
      _count: { _all: true },
    }),
  ]);

  const managed = groupCount(managedRows as never, 'projectManagerId');
  const assigned = groupCount(assignedRows as never, 'assignedToId');
  const completed = groupCount(completedRows as never, 'assignedToId');
  const overdue = groupCount(overdueRows as never, 'assignedToId');
  const openTasks = groupCount(openTaskRows as never, 'assignedToId');
  const followUpCompleted = groupCount(followUpCompletedRows as never, 'assignedToId');
  const followUpUpcoming = groupCount(followUpUpcomingRows as never, 'assignedToId');
  const followUpOpen = groupCount(followUpOpenRows as never, 'assignedToId');

  return members.map((member) => {
    const memberOpenTasks = openTasks.get(member.id) ?? 0;
    const memberOpenFollowUps = followUpOpen.get(member.id) ?? 0;
    const memberUpcoming = followUpUpcoming.get(member.id) ?? 0;
    const memberOverdue = overdue.get(member.id) ?? 0;
    return {
      id: member.id,
      name: member.name,
      role: member.role,
      isActive: member.isActive,
      projectsManaged: managed.get(member.id) ?? 0,
      tasksAssigned: assigned.get(member.id) ?? 0,
      completedTasks: completed.get(member.id) ?? 0,
      overdueTasks: memberOverdue,
      openTasks: memberOpenTasks,
      followUpsCompleted: followUpCompleted.get(member.id) ?? 0,
      upcomingFollowUps: memberUpcoming,
      openFollowUps: memberOpenFollowUps,
      workload: {
        openTasks: memberOpenTasks,
        overdueTasks: memberOverdue,
        openFollowUps: memberOpenFollowUps,
        upcomingFollowUps: memberUpcoming,
        totalOpenItems: memberOpenTasks + memberOpenFollowUps,
      },
    };
  });
}

export async function getTeamAnalytics(
  actor: Actor,
  input: AnalyticsRangeInput,
  now: Date = new Date(),
) {
  const range = resolveAnalyticsRange(input, now);
  const members = await computeTeamMetrics(
    actor,
    { from: range.from, toExclusive: range.toExclusive },
    now,
  );
  return {
    range,
    scope: isEmployee(actor) ? ('self' as const) : ('team' as const),
    members,
    notes: {
      periodMetrics:
        'Tasks assigned, tasks completed and follow-ups completed count records dated inside the selected period.',
      snapshotMetrics:
        'Projects managed, open tasks, overdue tasks, upcoming follow-ups and open follow-ups show the current workload (not limited to the period).',
      usage:
        'These are objective operational figures, not an employee ranking. Do not use them as an automatic performance score.',
    },
  };
}

// ---------- 6. Financial summaries ----------

export async function getFinancialAnalytics(
  actor: Actor,
  input: AnalyticsRangeInput,
  now: Date = new Date(),
) {
  const range = resolveAnalyticsRange(input, now);
  const projectWhere: Prisma.ProjectWhereInput = {
    AND: [visibleProjectWhere(actor), { createdAt: rangeFilter(range) }],
  };

  const projects = await prisma.project.findMany({
    where: projectWhere,
    select: {
      id: true,
      projectCode: true,
      title: true,
      status: true,
      serviceCategory: true,
      estimatedBudget: true,
      actualCost: true,
      client: { select: { companyName: true } },
    },
    orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
  });

  let totalEstimatedBudget = 0;
  let totalActualCost = 0;
  let projectsWithBudget = 0;
  let projectsWithActualCost = 0;
  const byCategory = new Map<
    string,
    { estimatedBudget: number; actualCost: number; projectCount: number }
  >();

  const rows = projects.map((project) => {
    const budget = toNumber(project.estimatedBudget);
    const cost = toNumber(project.actualCost);
    if (budget !== null) {
      totalEstimatedBudget += budget;
      projectsWithBudget += 1;
    }
    if (cost !== null) {
      totalActualCost += cost;
      projectsWithActualCost += 1;
    }
    const category = project.serviceCategory?.trim() || 'Unspecified';
    const entry = byCategory.get(category) ?? {
      estimatedBudget: 0,
      actualCost: 0,
      projectCount: 0,
    };
    entry.estimatedBudget += budget ?? 0;
    entry.actualCost += cost ?? 0;
    entry.projectCount += 1;
    byCategory.set(category, entry);

    return {
      id: project.id,
      projectCode: project.projectCode,
      title: project.title,
      clientName: project.client.companyName,
      serviceCategory: project.serviceCategory,
      status: project.status,
      estimatedBudget: budget,
      actualCost: cost,
      variance: budget !== null && cost !== null ? roundTo(budget - cost, 2) : null,
      budgetUtilisationPercent: budget !== null && budget > 0 && cost !== null ? roundTo((cost / budget) * 100, 1) : null,
    };
  });

  const budgetTotal = roundTo(totalEstimatedBudget, 2);
  const costTotal = roundTo(totalActualCost, 2);

  return {
    range,
    currency: 'INR' as const,
    revenue: {
      confirmedRevenue: null,
      tracked: false,
      note: REVENUE_NOTE,
    },
    summary: {
      totalEstimatedBudget: budgetTotal,
      totalActualCost: costTotal,
      budgetVariance: roundTo(budgetTotal - costTotal, 2),
      budgetUtilisationPercent:
        budgetTotal > 0 ? roundTo((costTotal / budgetTotal) * 100, 1) : null,
      totalProjects: projects.length,
      projectsWithBudget,
      projectsWithActualCost,
    },
    budgetByServiceCategory: [...byCategory.entries()]
      .map(([serviceCategory, entry]) => ({
        serviceCategory,
        estimatedBudget: roundTo(entry.estimatedBudget, 2),
        actualCost: roundTo(entry.actualCost, 2),
        projectCount: entry.projectCount,
      }))
      .sort((a, b) => b.estimatedBudget - a.estimatedBudget || a.serviceCategory.localeCompare(b.serviceCategory)),
    projects: rows,
  };
}
