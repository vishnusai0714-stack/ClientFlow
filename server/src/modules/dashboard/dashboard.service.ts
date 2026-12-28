import type { CommunicationType, EnquiryStatus, FollowUpPriority, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import {
  clientVisibilityWhere,
  communicationVisibilityWhere,
  followUpVisibilityWhere,
  projectVisibilityWhere,
} from '../access/access.service.js';
import { CLOSED_PROJECT_STATUSES, UPCOMING_DAYS } from '../projects/progress.js';
import { ACTIVE_FOLLOW_UP_STATUSES, dayBoundaries } from '../follow-ups/follow-ups.service.js';
import { getRecentDocuments } from '../documents/documents.service.js';
import {
  getRecentNotifications,
  getUnreadCount,
  type NotificationView,
} from '../notifications/notifications.service.js';
import {
  countTrend,
  resolveAnalyticsRange,
  type TrendPoint,
} from '../analytics/analytics.period.js';
import { roundTo } from '../../utils/format.js';

export interface DashboardActor {
  userId: string;
  role: 'ADMIN' | 'MANAGER' | 'EMPLOYEE';
}

export interface RecentEnquiry {
  id: string;
  title: string;
  companyName: string;
  contactName: string;
  status: EnquiryStatus;
  receivedAt: Date;
  assignedTo: { id: string; name: string } | null;
}

export interface DashboardFollowUp {
  id: string;
  title: string;
  status: string;
  priority: FollowUpPriority;
  scheduledAt: Date;
  client: { id: string; companyName: string } | null;
  enquiry: { id: string; title: string } | null;
}

export interface RecentCommunication {
  id: string;
  type: CommunicationType;
  subject: string;
  communicatedAt: Date;
  client: { id: string; companyName: string } | null;
  enquiry: { id: string; title: string } | null;
  createdBy: { id: string; name: string };
}

export interface DashboardDeadline {
  kind: 'PROJECT' | 'TASK';
  id: string;
  title: string;
  context: string;
  date: Date;
  targetPath: string;
}

export interface DashboardOverdue {
  kind: 'PROJECT' | 'TASK' | 'FOLLOW_UP';
  id: string;
  title: string;
  context: string;
  dueAt: Date;
  targetPath: string;
}

export interface DashboardActivity {
  id: string;
  type: 'ENQUIRY' | 'PROJECT' | 'TASK' | 'DOCUMENT' | 'COMMUNICATION';
  title: string;
  description: string;
  at: Date;
  targetPath: string;
}

export interface DashboardTrends {
  enquiryCreation: TrendPoint[];
  clientAcquisition: TrendPoint[];
  projectCreation: TrendPoint[];
  taskCompletion: TrendPoint[];
}

export interface DashboardSummary {
  totalClients: number;
  activeClients: number;
  totalEnquiries: number;
  newEnquiries: number;
  qualifiedEnquiries: number;
  convertedEnquiries: number;
  conversionRate: number;
  recentEnquiries: RecentEnquiry[];
  followUpsDueToday: number;
  followUpsUpcoming: number;
  followUpsOverdue: number;
  followUpsCompleted: number;
  followUpsAssignedToMe: number;
  pendingFollowUps: number;
  myFollowUps: DashboardFollowUp[];
  recentCommunications: RecentCommunication[];
  totalProjects: number;
  activeProjects: number;
  projectsUnderReview: number;
  completedProjects: number;
  onHoldProjects: number;
  overdueProjects: number;
  upcomingDeadlines: number;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  tasksAssignedToMe: number;
  unreadNotifications: number;
  recentNotifications: NotificationView[];
  recentDocuments: Awaited<ReturnType<typeof getRecentDocuments>>;
  trends: DashboardTrends;
  upcomingDeadlineList: DashboardDeadline[];
  overdueWork: DashboardOverdue[];
  recentActivity: DashboardActivity[];
  scope: 'all' | 'assigned';
}

export async function getDashboardSummary(actor: DashboardActor): Promise<DashboardSummary> {
  const scoped = actor.role === 'EMPLOYEE';
  const now = new Date();
  const { startOfToday, startOfTomorrow } = dayBoundaries(now);

  // Employees see enquiry summaries for their assigned enquiries, only their
  // assigned clients, and follow-ups/communications they are allowed to view.
  const enquiryBase: Prisma.EnquiryWhereInput = scoped ? { assignedToId: actor.userId } : {};
  const clientBase = clientVisibilityWhere(actor);
  const followUpBase = await followUpVisibilityWhere(actor);
  const communicationBase = await communicationVisibilityWhere(actor);
  const projectBase = projectVisibilityWhere(actor);
  // Tasks are visible when their project is visible and not archived.
  const taskBase: Prisma.TaskWhereInput = {
    project: { AND: [projectBase, { archivedAt: null }] },
  };
  const myTaskFilter: Prisma.TaskWhereInput = scoped ? { assignedToId: actor.userId } : {};
  const projectScope = (extra: Prisma.ProjectWhereInput): Prisma.ProjectWhereInput => ({
    AND: [projectBase, { archivedAt: null }, extra],
  });
  const taskScope = (extra: Prisma.TaskWhereInput): Prisma.TaskWhereInput => ({
    AND: [taskBase, extra],
  });
  const upcomingUntil = new Date(now);
  upcomingUntil.setDate(upcomingUntil.getDate() + UPCOMING_DAYS);
  const openProjectFilter: Prisma.ProjectWhereInput = {
    status: { notIn: [...CLOSED_PROJECT_STATUSES] },
  };
  const openFollowUpFilter: Prisma.FollowUpWhereInput = {
    status: { in: ACTIVE_FOLLOW_UP_STATUSES },
  };

  // 30-day trend window for the dashboard charts.
  const trendRange = resolveAnalyticsRange({ range: 'last30' }, now);

  const [
    totalClients,
    activeClients,
    totalEnquiries,
    newEnquiries,
    qualifiedEnquiries,
    convertedEnquiries,
    recent,
    followUpsDueToday,
    followUpsUpcoming,
    followUpsOverdue,
    followUpsCompleted,
    followUpsAssignedToMe,
    pendingFollowUps,
    myFollowUps,
    recentCommunications,
    totalProjects,
    activeProjects,
    projectsUnderReview,
    completedProjects,
    onHoldProjects,
    overdueProjects,
    upcomingDeadlines,
    totalTasks,
    completedTasks,
    overdueTasks,
    tasksAssignedToMe,
    recentDocuments,
    unreadCount,
    recentNotifications,
    recentProjects,
    recentTasks,
    deadlineProjects,
    deadlineTasks,
    overdueProjectRows,
    overdueTaskRows,
    overdueFollowUpRows,
    clientDates,
    enquiryDates,
    projectDates,
    completedTaskDates,
  ] = await Promise.all([
    prisma.client.count({ where: { AND: [clientBase, { status: { not: 'ARCHIVED' } }] } }),
    prisma.client.count({ where: { AND: [clientBase, { status: 'ACTIVE' }] } }),
    prisma.enquiry.count({ where: { ...enquiryBase, archivedAt: null } }),
    prisma.enquiry.count({ where: { ...enquiryBase, archivedAt: null, status: 'NEW' } }),
    prisma.enquiry.count({ where: { ...enquiryBase, archivedAt: null, status: 'QUALIFIED' } }),
    prisma.enquiry.count({ where: { ...enquiryBase, archivedAt: null, status: 'CONVERTED' } }),
    prisma.enquiry.findMany({
      where: { ...enquiryBase, archivedAt: null },
      orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        title: true,
        companyName: true,
        contactName: true,
        status: true,
        receivedAt: true,
        assignedTo: { select: { id: true, name: true } },
      },
    }),
    prisma.followUp.count({
      where: {
        AND: [
          followUpBase,
          {
            status: { in: ACTIVE_FOLLOW_UP_STATUSES },
            scheduledAt: { gte: startOfToday, lt: startOfTomorrow },
          },
        ],
      },
    }),
    prisma.followUp.count({
      where: {
        AND: [
          followUpBase,
          { status: { in: ACTIVE_FOLLOW_UP_STATUSES }, scheduledAt: { gte: startOfTomorrow } },
        ],
      },
    }),
    prisma.followUp.count({
      where: {
        AND: [followUpBase, { status: { in: ACTIVE_FOLLOW_UP_STATUSES }, scheduledAt: { lt: now } }],
      },
    }),
    prisma.followUp.count({ where: { AND: [followUpBase, { status: 'COMPLETED' }] } }),
    prisma.followUp.count({
      where: {
        AND: [
          followUpBase,
          { status: { in: ACTIVE_FOLLOW_UP_STATUSES }, assignedToId: actor.userId },
        ],
      },
    }),
    prisma.followUp.count({
      where: { AND: [followUpBase, { status: { in: ACTIVE_FOLLOW_UP_STATUSES } }] },
    }),
    prisma.followUp.findMany({
      where: {
        AND: [
          followUpBase,
          { status: { in: ACTIVE_FOLLOW_UP_STATUSES }, assignedToId: actor.userId },
        ],
      },
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        scheduledAt: true,
        client: { select: { id: true, companyName: true } },
        enquiry: { select: { id: true, title: true } },
      },
    }),
    prisma.communication.findMany({
      where: communicationBase,
      orderBy: [{ communicatedAt: 'desc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        type: true,
        subject: true,
        communicatedAt: true,
        client: { select: { id: true, companyName: true } },
        enquiry: { select: { id: true, title: true } },
        createdBy: { select: { id: true, name: true } },
      },
    }),
    prisma.project.count({ where: projectScope({}) }),
    prisma.project.count({ where: projectScope({ status: 'IN_PROGRESS' }) }),
    prisma.project.count({ where: projectScope({ status: 'UNDER_REVIEW' }) }),
    prisma.project.count({ where: projectScope({ status: 'COMPLETED' }) }),
    prisma.project.count({ where: projectScope({ status: 'ON_HOLD' }) }),
    prisma.project.count({ where: projectScope({ ...openProjectFilter, deadline: { lt: now } }) }),
    prisma.project.count({
      where: projectScope({ ...openProjectFilter, deadline: { gte: now, lte: upcomingUntil } }),
    }),
    prisma.task.count({ where: taskScope({}) }),
    prisma.task.count({ where: taskScope({ status: 'COMPLETED' }) }),
    prisma.task.count({
      where: taskScope({ status: { not: 'COMPLETED' }, dueDate: { lt: now } }),
    }),
    prisma.task.count({
      where: taskScope({ assignedToId: actor.userId, status: { not: 'COMPLETED' } }),
    }),
    getRecentDocuments(actor, 5),
    getUnreadCount(actor),
    getRecentNotifications(actor, 5),
    prisma.project.findMany({
      where: projectScope({}),
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        projectCode: true,
        title: true,
        status: true,
        createdAt: true,
        client: { select: { companyName: true } },
      },
    }),
    prisma.task.findMany({
      where: taskScope({}),
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        title: true,
        status: true,
        createdAt: true,
        project: { select: { title: true } },
      },
    }),
    prisma.project.findMany({
      where: projectScope({ ...openProjectFilter, deadline: { gte: now, lte: upcomingUntil } }),
      orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        projectCode: true,
        title: true,
        deadline: true,
        client: { select: { companyName: true } },
      },
    }),
    prisma.task.findMany({
      where: taskScope({
        ...myTaskFilter,
        status: { not: 'COMPLETED' },
        dueDate: { gte: now, lte: upcomingUntil },
      }),
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        title: true,
        dueDate: true,
        project: { select: { title: true } },
      },
    }),
    prisma.project.findMany({
      where: projectScope({ ...openProjectFilter, deadline: { lt: now } }),
      orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        projectCode: true,
        title: true,
        deadline: true,
        client: { select: { companyName: true } },
      },
    }),
    prisma.task.findMany({
      where: taskScope({
        ...myTaskFilter,
        status: { not: 'COMPLETED' },
        dueDate: { lt: now },
      }),
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        title: true,
        dueDate: true,
        project: { select: { title: true } },
      },
    }),
    prisma.followUp.findMany({
      where: { AND: [followUpBase, openFollowUpFilter, { scheduledAt: { lt: now } }] },
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        title: true,
        scheduledAt: true,
        client: { select: { companyName: true } },
        enquiry: { select: { title: true } },
      },
    }),
    prisma.client.findMany({
      where: {
        AND: [clientBase, { status: { not: 'ARCHIVED' }, createdAt: { gte: trendRange.from, lt: trendRange.toExclusive } }],
      },
      select: { createdAt: true },
    }),
    prisma.enquiry.findMany({
      where: {
        AND: [
          enquiryBase,
          { archivedAt: null, receivedAt: { gte: trendRange.from, lt: trendRange.toExclusive } },
        ],
      },
      select: { receivedAt: true },
    }),
    prisma.project.findMany({
      where: {
        AND: [
          projectBase,
          { archivedAt: null, createdAt: { gte: trendRange.from, lt: trendRange.toExclusive } },
        ],
      },
      select: { createdAt: true },
    }),
    prisma.task.findMany({
      where: {
        AND: [
          taskBase,
          { completedAt: { gte: trendRange.from, lt: trendRange.toExclusive } },
        ],
      },
      select: { completedAt: true },
    }),
  ]);

  const deadlines: DashboardDeadline[] = [
    ...deadlineProjects.map((project) => ({
      kind: 'PROJECT' as const,
      id: project.id,
      title: project.title,
      context: `${project.projectCode} · ${project.client.companyName}`,
      date: project.deadline,
      targetPath: `/projects/${project.id}`,
    })),
    ...deadlineTasks.map((task) => ({
      kind: 'TASK' as const,
      id: task.id,
      title: task.title,
      context: task.project.title,
      date: task.dueDate,
      targetPath: `/tasks?task=${task.id}`,
    })),
  ]
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 8);

  const overdue: DashboardOverdue[] = [
    ...overdueProjectRows.map((project) => ({
      kind: 'PROJECT' as const,
      id: project.id,
      title: project.title,
      context: `${project.projectCode} · ${project.client.companyName}`,
      dueAt: project.deadline,
      targetPath: `/projects/${project.id}`,
    })),
    ...overdueTaskRows.map((task) => ({
      kind: 'TASK' as const,
      id: task.id,
      title: task.title,
      context: task.project.title,
      dueAt: task.dueDate,
      targetPath: `/tasks?task=${task.id}`,
    })),
    ...overdueFollowUpRows.map((followUp) => ({
      kind: 'FOLLOW_UP' as const,
      id: followUp.id,
      title: followUp.title,
      context: followUp.client?.companyName ?? followUp.enquiry?.title ?? 'Follow-up',
      dueAt: followUp.scheduledAt,
      targetPath: `/follow-ups/${followUp.id}`,
    })),
  ]
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
    .slice(0, 8);

  const recentActivity: DashboardActivity[] = [
    ...recent.map((enquiry) => ({
      id: `enquiry:${enquiry.id}`,
      type: 'ENQUIRY' as const,
      title: `New enquiry: ${enquiry.title}`,
      description: `${enquiry.companyName} · ${enquiry.status.replace('_', ' ').toLowerCase()}`,
      at: enquiry.receivedAt,
      targetPath: `/enquiries/${enquiry.id}`,
    })),
    ...recentProjects.map((project) => ({
      id: `project:${project.id}`,
      type: 'PROJECT' as const,
      title: `Project: ${project.title}`,
      description: `${project.projectCode} · ${project.client.companyName}`,
      at: project.createdAt,
      targetPath: `/projects/${project.id}`,
    })),
    ...recentTasks.map((task) => ({
      id: `task:${task.id}`,
      type: 'TASK' as const,
      title: `Task: ${task.title}`,
      description: `${task.project.title} · ${task.status.replace('_', ' ').toLowerCase()}`,
      at: task.createdAt,
      targetPath: `/tasks?task=${task.id}`,
    })),
    ...recentDocuments.map((document) => ({
      id: `document:${document.id}`,
      type: 'DOCUMENT' as const,
      title: `Document: ${document.name}`,
      description: `Uploaded by ${document.uploadedBy.name}`,
      at: new Date(document.createdAt),
      targetPath: `/documents?document=${document.id}`,
    })),
    ...recentCommunications.map((item) => ({
      id: `communication:${item.id}`,
      type: 'COMMUNICATION' as const,
      title: `Communication: ${item.subject}`,
      description: `${item.client?.companyName ?? item.enquiry?.title ?? 'Record'} · ${item.createdBy.name}`,
      at: new Date(item.communicatedAt),
      targetPath: item.client
        ? `/clients/${item.client.id}`
        : item.enquiry
          ? `/enquiries/${item.enquiry.id}`
          : '/communications',
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 10);

  const conversionRate =
    totalEnquiries === 0 ? 0 : roundTo((convertedEnquiries / totalEnquiries) * 100, 1);

  return {
    totalClients,
    activeClients,
    totalEnquiries,
    newEnquiries,
    qualifiedEnquiries,
    convertedEnquiries,
    conversionRate,
    recentEnquiries: recent,
    followUpsDueToday,
    followUpsUpcoming,
    followUpsOverdue,
    followUpsCompleted,
    followUpsAssignedToMe,
    pendingFollowUps,
    myFollowUps,
    recentCommunications,
    totalProjects,
    activeProjects,
    projectsUnderReview,
    completedProjects,
    onHoldProjects,
    overdueProjects,
    upcomingDeadlines,
    totalTasks,
    completedTasks,
    overdueTasks,
    tasksAssignedToMe,
    unreadNotifications: unreadCount.unreadCount,
    recentNotifications,
    recentDocuments,
    trends: {
      enquiryCreation: countTrend(
        enquiryDates.map((row) => row.receivedAt),
        trendRange,
      ),
      clientAcquisition: countTrend(
        clientDates.map((row) => row.createdAt),
        trendRange,
      ),
      projectCreation: countTrend(
        projectDates.map((row) => row.createdAt),
        trendRange,
      ),
      taskCompletion: countTrend(
        completedTaskDates
          .map((row) => row.completedAt)
          .filter((date): date is Date => date !== null),
        trendRange,
      ),
    },
    upcomingDeadlineList: deadlines,
    overdueWork: overdue,
    recentActivity,
    scope: scoped ? 'assigned' : 'all',
  };
}
