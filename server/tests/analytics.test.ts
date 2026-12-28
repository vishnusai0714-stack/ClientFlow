import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Prisma } from '@prisma/client';
import { prisma } from '../src/config/prisma.js';
import { app, login, resetDb, seedUser } from './helpers.js';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

function dayAgo(days: number, hour = 12): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 0, 0, 0);
  return date;
}

function dayAhead(days: number, hour = 12): Date {
  return dayAgo(-days, hour);
}

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

interface Team {
  admin: { id: string; name: string };
  manager: { id: string; name: string };
  employee: { id: string; name: string };
  other: { id: string; name: string };
  tokens: { admin: string; manager: string; employee: string; other: string };
}

async function setupTeam(): Promise<Team> {
  const admin = await seedUser({ email: 'admin@example.com', role: 'ADMIN', name: 'Ada Admin' });
  const manager = await seedUser({ email: 'manager@example.com', role: 'MANAGER', name: 'Max Manager' });
  const employee = await seedUser({ email: 'employee@example.com', role: 'EMPLOYEE', name: 'Eve Employee' });
  const other = await seedUser({ email: 'other@example.com', role: 'EMPLOYEE', name: 'Omar Other' });
  const tokens = {
    admin: (await login('admin@example.com')).accessToken!,
    manager: (await login('manager@example.com')).accessToken!,
    employee: (await login('employee@example.com')).accessToken!,
    other: (await login('other@example.com')).accessToken!,
  };
  return { admin, manager, employee, other, tokens };
}

function createClientRow(overrides: Partial<Prisma.ClientUncheckedCreateInput> & { companyName: string }) {
  const { companyName, ...rest } = overrides;
  return prisma.client.create({
    data: {
      companyName,
      companyNameNormalized: companyName.trim().toLowerCase().replace(/\s+/g, ' '),
      contactName: 'Test Contact',
      email: 'client@example.com',
      phone: '+1 555 0100',
      status: 'ACTIVE',
      ...rest,
    },
  });
}

function createEnquiryRow(overrides: Partial<Prisma.EnquiryUncheckedCreateInput> & { title: string }) {
  return prisma.enquiry.create({
    data: {
      companyName: 'Prospect Co',
      contactName: 'Pat Prospect',
      email: 'prospect@example.com',
      phone: '+1 555 0101',
      requestedService: 'Web development',
      source: 'WEBSITE',
      description: 'Prospect enquiry',
      status: 'NEW',
      ...overrides,
    },
  });
}

function createProjectRow(
  overrides: Partial<Prisma.ProjectUncheckedCreateInput> & {
    projectCode: string;
    title: string;
    clientId: string;
    createdById: string;
  },
) {
  return prisma.project.create({
    data: {
      startDate: dayAgo(10),
      deadline: dayAhead(20),
      status: 'PLANNING',
      priority: 'MEDIUM',
      ...overrides,
    },
  });
}

function createTaskRow(
  overrides: Partial<Prisma.TaskUncheckedCreateInput> & {
    projectId: string;
    title: string;
    createdById: string;
  },
) {
  return prisma.task.create({
    data: {
      startDate: dayAgo(1),
      dueDate: dayAhead(5),
      status: 'TODO',
      priority: 'MEDIUM',
      ...overrides,
    },
  });
}

function createFollowUpRow(
  overrides: Partial<Prisma.FollowUpUncheckedCreateInput> & { title: string; createdById: string },
) {
  return prisma.followUp.create({
    data: {
      status: 'PENDING',
      priority: 'MEDIUM',
      scheduledAt: dayAhead(2),
      ...overrides,
    },
  });
}

interface SeedResult {
  team: Team;
  ids: Record<string, string>;
}

/** Shared data set used by the overview and dashboard tests. */
async function seedOverviewData(): Promise<SeedResult> {
  const team = await setupTeam();

  const clientA = await createClientRow({
    companyName: 'Harbor Dental',
    industry: 'Healthcare',
    createdAt: dayAgo(2),
  });
  const clientB = await createClientRow({
    companyName: 'Northwind Studio',
    industry: 'Retail',
    createdAt: dayAgo(10),
  });
  await createClientRow({
    companyName: 'Old Archived Co',
    status: 'ARCHIVED',
    archivedAt: dayAgo(1),
    createdAt: dayAgo(2),
  });
  await createClientRow({ companyName: 'Older Co', createdAt: dayAgo(45) });

  await createEnquiryRow({
    title: 'New website enquiry',
    status: 'NEW',
    receivedAt: dayAgo(3),
  });
  await createEnquiryRow({
    title: 'Converted enquiry',
    status: 'CONVERTED',
    receivedAt: dayAgo(5),
    convertedAt: dayAgo(2),
  });
  await createEnquiryRow({
    title: 'Old converted enquiry',
    status: 'CONVERTED',
    receivedAt: dayAgo(40),
    convertedAt: dayAgo(38),
  });
  await createEnquiryRow({
    title: 'Lost enquiry',
    status: 'LOST',
    receivedAt: dayAgo(2),
  });
  await createEnquiryRow({
    title: 'Archived enquiry',
    status: 'CONVERTED',
    receivedAt: dayAgo(1),
    archivedAt: dayAgo(1),
  });

  const projectA = await createProjectRow({
    projectCode: 'AN-1',
    title: 'Active website',
    clientId: clientA.id,
    createdById: team.admin.id,
    projectManagerId: team.employee.id,
    status: 'IN_PROGRESS',
    serviceCategory: 'Web development',
    estimatedBudget: 100000,
    actualCost: 20000,
    deadline: dayAhead(10),
    startDate: dayAgo(4),
    createdAt: dayAgo(4),
  });
  const projectB = await createProjectRow({
    projectCode: 'AN-2',
    title: 'Completed brand',
    clientId: clientB.id,
    createdById: team.admin.id,
    status: 'COMPLETED',
    serviceCategory: 'Branding',
    completedAt: dayAgo(1),
    deadline: dayAhead(5),
    createdAt: dayAgo(10),
  });
  const projectC = await createProjectRow({
    projectCode: 'AN-3',
    title: 'Old overdue project',
    clientId: clientA.id,
    createdById: team.admin.id,
    status: 'IN_PROGRESS',
    estimatedBudget: 50000,
    deadline: dayAgo(2),
    startDate: dayAgo(60),
    createdAt: dayAgo(50),
  });
  await createProjectRow({
    projectCode: 'AN-4',
    title: 'Archived project',
    clientId: clientA.id,
    createdById: team.admin.id,
    status: 'IN_PROGRESS',
    archivedAt: dayAgo(1),
    createdAt: dayAgo(1),
  });

  const task1 = await createTaskRow({
    projectId: projectA.id,
    title: 'Completed task',
    createdById: team.admin.id,
    assignedToId: team.employee.id,
    status: 'COMPLETED',
    completedAt: dayAgo(1),
    createdAt: dayAgo(4),
  });
  await createTaskRow({
    projectId: projectA.id,
    title: 'Overdue task',
    createdById: team.admin.id,
    assignedToId: team.employee.id,
    status: 'TODO',
    dueDate: dayAgo(1),
    createdAt: dayAgo(4),
  });
  await createTaskRow({
    projectId: projectB.id,
    title: 'Older completed task',
    createdById: team.admin.id,
    assignedToId: team.employee.id,
    status: 'COMPLETED',
    completedAt: dayAgo(2),
    createdAt: dayAgo(10),
  });
  await createTaskRow({
    projectId: projectC.id,
    title: 'Old overdue task',
    createdById: team.admin.id,
    status: 'TODO',
    startDate: dayAgo(55),
    dueDate: dayAgo(2),
    createdAt: dayAgo(50),
  });

  await createFollowUpRow({
    title: 'Overdue call',
    clientId: clientA.id,
    createdById: team.admin.id,
    assignedToId: team.employee.id,
    scheduledAt: dayAgo(1),
    createdAt: dayAgo(2),
  });
  await createFollowUpRow({
    title: 'Completed call',
    clientId: clientA.id,
    createdById: team.admin.id,
    assignedToId: team.employee.id,
    status: 'COMPLETED',
    completedAt: dayAgo(1),
    createdAt: dayAgo(2),
  });
  await createFollowUpRow({
    title: 'Old pending call',
    clientId: clientA.id,
    createdById: team.admin.id,
    scheduledAt: dayAhead(1),
    createdAt: dayAgo(40),
  });

  return {
    team,
    ids: {
      clientA: clientA.id,
      clientB: clientB.id,
      projectA: projectA.id,
      projectB: projectB.id,
      projectC: projectC.id,
      task1: task1.id,
    },
  };
}

describe('Analytics overview, date ranges and trends', () => {
  it('uses consistent date boundaries for overview figures and trends', async () => {
    const { team } = await seedOverviewData();
    const get = (qs: string) =>
      request(app).get(`/api/analytics/overview?${qs}`).set('Authorization', `Bearer ${team.tokens.admin}`);

    const last30 = await get('range=last30');
    expect(last30.status).toBe(200);
    const body = last30.body.data;
    expect(body.range).toMatchObject({ preset: 'last30', bucket: 'day', days: 30 });
    expect(body.currency).toBe('INR');
    expect(body.overview).toEqual({
      totalClients: 2,
      activeClients: 2,
      totalEnquiries: 3,
      newEnquiries: 1,
      qualifiedEnquiries: 0,
      convertedEnquiries: 1,
      conversionRate: 33.3,
      totalProjects: 2,
      activeProjects: 1,
      completedProjects: 1,
      overdueProjects: 0,
      totalTasks: 3,
      completedTasks: 2,
      overdueTasks: 1,
      pendingFollowUps: 1,
      overdueFollowUps: 1,
    });

    const sum = (points: Array<{ count: number }>) => points.reduce((total, p) => total + p.count, 0);
    expect(body.trends.enquiryCreation).toHaveLength(30);
    expect(sum(body.trends.enquiryCreation)).toBe(3);
    expect(sum(body.trends.clientAcquisition)).toBe(2);
    expect(sum(body.trends.projectCreation)).toBe(2);
    expect(sum(body.trends.projectCompletion)).toBe(1);
    expect(sum(body.trends.taskCompletion)).toBe(2);
    expect(body.trends.budget).toHaveLength(30);
    expect(sum(body.trends.budget.map((p: { estimatedBudget: number }) => ({ count: p.estimatedBudget })))).toBe(100000);
    expect(sum(body.trends.budget.map((p: { actualCost: number }) => ({ count: p.actualCost })))).toBe(20000);

    // Last 7 days excludes records that fall before the 7-day boundary.
    const last7 = await get('range=last7');
    expect(last7.status).toBe(200);
    expect(last7.body.data.range.days).toBe(7);
    expect(last7.body.data.overview).toMatchObject({
      totalClients: 1,
      totalEnquiries: 3,
      totalProjects: 1,
      totalTasks: 2,
      completedTasks: 1,
      overdueTasks: 1,
      pendingFollowUps: 1,
    });

    // A custom range with the same calendar days matches the preset.
    const custom = await get(
      `range=custom&from=${localDateKey(dayAgo(6))}&to=${localDateKey(new Date())}`,
    );
    expect(custom.status).toBe(200);
    expect(custom.body.data.overview).toEqual(last7.body.data.overview);
    expect(custom.body.data.range).toMatchObject({ preset: 'custom', bucket: 'day', days: 7 });

    // Last 90 days picks up the older overdue project and task.
    const last90 = await get('range=last90');
    expect(last90.status).toBe(200);
    expect(last90.body.data.overview).toMatchObject({
      totalClients: 3,
      totalProjects: 3,
      overdueProjects: 1,
      totalTasks: 4,
      overdueTasks: 2,
      pendingFollowUps: 2,
    });

    // Last 12 months uses monthly buckets.
    const last12m = await get('range=last12m');
    expect(last12m.status).toBe(200);
    expect(last12m.body.data.range.bucket).toBe('month');
    expect(last12m.body.data.trends.enquiryCreation.length).toBeGreaterThanOrEqual(12);
    expect(last12m.body.data.trends.enquiryCreation.length).toBeLessThanOrEqual(13);
  });

  it('validates custom ranges and limits the maximum range', async () => {
    const team = await setupTeam();
    const get = (qs: string) =>
      request(app).get(`/api/analytics/overview?${qs}`).set('Authorization', `Bearer ${team.tokens.admin}`);

    expect((await get('range=custom')).status).toBe(400);
    expect((await get('range=custom&from=2026-12-10')).status).toBe(400);
    expect((await get('range=custom&from=2026-12-10&to=2026-12-01')).status).toBe(400);
    expect((await get('range=custom&from=2026-02-30&to=2026-03-01')).status).toBe(400);
    expect((await get('range=custom&from=2019-01-01&to=2026-12-31')).status).toBe(400);
    expect((await get('range=forever')).status).toBe(400);
    expect((await get('range=last30&extra=1')).status).toBe(400);
    expect((await request(app).get('/api/analytics/overview')).status).toBe(401);
    expect(
      (await request(app).get('/api/analytics/overview').set('Authorization', `Bearer ${team.tokens.employee}`)).status,
    ).toBe(200);
  });

  it('adds trends, deadlines, overdue work and recent activity to the dashboard', async () => {
    const { team } = await seedOverviewData();
    const res = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.totalEnquiries).toBe(4);
    expect(data.convertedEnquiries).toBe(2);
    expect(data.conversionRate).toBe(50);
    expect(data.pendingFollowUps).toBe(2);
    expect(data.completedTasks).toBe(2);
    expect(data.trends.enquiryCreation).toHaveLength(30);
    expect(data.trends.clientAcquisition).toHaveLength(30);
    expect(data.trends.projectCreation).toHaveLength(30);
    expect(data.trends.taskCompletion).toHaveLength(30);
    expect(Array.isArray(data.upcomingDeadlineList)).toBe(true);
    expect(Array.isArray(data.overdueWork)).toBe(true);
    expect(data.overdueWork.some((item: { kind: string }) => item.kind === 'TASK')).toBe(true);
    expect(data.recentActivity.length).toBeGreaterThan(0);
    expect(data.scope).toBe('all');
  });
});

describe('Client analytics', () => {
  it('filters by industry and summarises client projects', async () => {
    const team = await setupTeam();
    const health = await createClientRow({
      companyName: 'Health Co',
      industry: 'Healthcare',
      createdAt: dayAgo(2),
    });
    const retail = await createClientRow({
      companyName: 'Retail Co',
      industry: 'Retail',
      createdAt: dayAgo(3),
    });
    await createClientRow({
      companyName: 'Archived Health',
      industry: 'Healthcare',
      status: 'ARCHIVED',
      archivedAt: dayAgo(1),
      createdAt: dayAgo(2),
    });
    await createProjectRow({
      projectCode: 'CL-1',
      title: 'Health app',
      clientId: health.id,
      createdById: team.admin.id,
      status: 'IN_PROGRESS',
      createdAt: dayAgo(1),
    });
    await createProjectRow({
      projectCode: 'CL-2',
      title: 'Retail site',
      clientId: retail.id,
      createdById: team.admin.id,
      status: 'COMPLETED',
      completedAt: dayAgo(1),
      createdAt: dayAgo(2),
    });
    await prisma.clientAssignment.create({
      data: { clientId: health.id, userId: team.employee.id, assignedById: team.admin.id },
    });

    const get = (token: string, qs = 'range=last30') =>
      request(app).get(`/api/analytics/clients?${qs}`).set('Authorization', `Bearer ${token}`);

    const all = await get(team.tokens.admin);
    expect(all.status).toBe(200);
    expect(all.body.data.industries).toEqual(['Healthcare', 'Retail']);
    expect(all.body.data.summary).toMatchObject({
      totalClients: 2,
      activeClients: 2,
      inactiveClients: 0,
      clientsWithActiveProjects: 1,
      clientsWithoutActiveProjects: 1,
      projectCompletionSummary: {
        totalProjects: 2,
        activeProjects: 1,
        completedProjects: 1,
        completionRate: 50,
      },
    });
    expect(all.body.data.topClientsByProjectCount[0]).toMatchObject({
      companyName: 'Health Co',
      projectCount: 1,
      activeProjectCount: 1,
    });

    const healthcare = await get(team.tokens.admin, 'range=last30&industry=Healthcare');
    expect(healthcare.status).toBe(200);
    expect(healthcare.body.data.summary).toMatchObject({
      totalClients: 1,
      clientsWithActiveProjects: 1,
      clientsWithoutActiveProjects: 0,
    });
    expect(healthcare.body.data.clientsByIndustry).toEqual([{ industry: 'Healthcare', count: 1 }]);

    // Employees see only assigned clients.
    const employee = await get(team.tokens.employee);
    expect(employee.status).toBe(200);
    expect(employee.body.data.summary.totalClients).toBe(1);
    expect(employee.body.data.topClientsByProjectCount[0].companyName).toBe('Health Co');

    const other = await get(team.tokens.other);
    expect(other.body.data.summary.totalClients).toBe(0);
    expect(other.body.data.topClientsByProjectCount).toEqual([]);
  });
});

describe('Enquiry analytics', () => {
  it('computes conversion rate and average conversion time without division by zero', async () => {
    const team = await setupTeam();

    const empty = await request(app)
      .get('/api/analytics/enquiries?range=last30')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(empty.status).toBe(200);
    expect(empty.body.data.summary).toMatchObject({
      totalEnquiries: 0,
      conversionRate: 0,
      averageDaysToConversion: null,
      convertedWithConversionDate: 0,
    });

    const convertedOne = await createEnquiryRow({
      title: 'Converted one',
      status: 'CONVERTED',
      requestedService: 'SEO',
      source: 'REFERRAL',
      receivedAt: dayAgo(5),
      convertedAt: dayAgo(2),
      assignedToId: team.employee.id,
    });
    await createEnquiryRow({
      title: 'Converted two',
      status: 'CONVERTED',
      requestedService: 'SEO',
      source: 'WEBSITE',
      receivedAt: dayAgo(4),
      convertedAt: dayAgo(1),
    });
    await createEnquiryRow({
      title: 'Lost one',
      status: 'LOST',
      requestedService: 'Design',
      source: 'REFERRAL',
      receivedAt: dayAgo(3),
    });
    await createEnquiryRow({
      title: 'New one',
      status: 'NEW',
      requestedService: 'Design',
      source: 'PHONE',
      receivedAt: dayAgo(2),
    });
    await createEnquiryRow({
      title: 'Archived converted',
      status: 'CONVERTED',
      receivedAt: dayAgo(1),
      convertedAt: dayAgo(1),
      archivedAt: dayAgo(1),
    });
    await createEnquiryRow({
      title: 'Old converted',
      status: 'CONVERTED',
      receivedAt: dayAgo(60),
      convertedAt: dayAgo(55),
    });

    const res = await request(app)
      .get('/api/analytics/enquiries?range=last30')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.summary).toMatchObject({
      totalEnquiries: 4,
      newEnquiries: 1,
      qualifiedEnquiries: 0,
      convertedEnquiries: 2,
      lostEnquiries: 1,
      conversionRate: 50,
      averageDaysToConversion: 3,
      convertedWithConversionDate: 2,
    });
    expect(data.byStatus.reduce((sum: number, row: { count: number }) => sum + row.count, 0)).toBe(4);
    expect(data.byStatus.find((row: { status: string }) => row.status === 'CONVERTED').count).toBe(2);
    expect(data.bySource.reduce((sum: number, row: { count: number }) => sum + row.count, 0)).toBe(4);
    expect(data.byRequestedService).toContainEqual({ service: 'SEO', count: 2 });
    expect(data.byRequestedService).toContainEqual({ service: 'Design', count: 2 });
    expect(data.trend).toHaveLength(30);
    expect(data.formulas.conversionRate).toContain('converted enquiries / total enquiries');
    expect(data.formulas.averageTimeToConversion).toContain('convertedAt - receivedAt');

    // Employee sees only assigned enquiries (one of the four in range).
    const employee = await request(app)
      .get('/api/analytics/enquiries?range=last30')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(employee.status).toBe(200);
    expect(employee.body.data.summary.totalEnquiries).toBe(1);
    expect(employee.body.data.summary.conversionRate).toBe(100);
    expect(convertedOne.id).toBeDefined();
  });
});

describe('Project and task analytics', () => {
  it('reuses the shared progress calculation and reports milestones', async () => {
    const team = await setupTeam();
    const client = await createClientRow({ companyName: 'Progress Co', createdAt: dayAgo(2) });
    const project = await createProjectRow({
      projectCode: 'PR-1',
      title: 'Progress project',
      clientId: client.id,
      createdById: team.admin.id,
      projectManagerId: team.manager.id,
      status: 'IN_PROGRESS',
      deadline: dayAhead(3),
      createdAt: dayAgo(2),
    });
    const milestone1 = await prisma.milestone.create({
      data: {
        projectId: project.id,
        title: 'Phase 1',
        sequence: 1,
        startDate: dayAgo(2),
        dueDate: dayAhead(2),
        status: 'COMPLETED',
        completedAt: dayAgo(1),
      },
    });
    await prisma.milestone.create({
      data: {
        projectId: project.id,
        title: 'Phase 2',
        sequence: 2,
        startDate: dayAhead(1),
        dueDate: dayAhead(10),
        status: 'NOT_STARTED',
      },
    });

    await createTaskRow({
      projectId: project.id,
      milestoneId: milestone1.id,
      title: 'Task done',
      createdById: team.admin.id,
      status: 'COMPLETED',
      completedAt: dayAgo(1),
      dueDate: dayAhead(1),
      createdAt: dayAgo(2),
    });
    await createTaskRow({
      projectId: project.id,
      milestoneId: milestone1.id,
      title: 'Task open',
      createdById: team.admin.id,
      status: 'TODO',
      dueDate: dayAhead(2),
      createdAt: dayAgo(2),
    });
    await createTaskRow({
      projectId: project.id,
      title: 'Task overdue',
      createdById: team.admin.id,
      status: 'TODO',
      dueDate: dayAgo(1),
      createdAt: dayAgo(2),
    });

    const res = await request(app)
      .get('/api/analytics/projects?range=last30')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.projects.summary).toMatchObject({
      totalProjects: 1,
      activeProjects: 1,
      completedProjects: 0,
      overdueProjects: 0,
      approachingDeadlineProjects: 1,
      averageTaskCompletionRate: 33,
      milestoneCompletionRate: 50,
      totalMilestones: 2,
      completedMilestones: 1,
    });
    expect(data.tasks.summary).toMatchObject({
      totalTasks: 3,
      completedTasks: 1,
      overdueTasks: 1,
      openTasks: 2,
      completionRate: 33.3,
    });
    const summary = data.projects.projectSummaries[0];
    expect(summary.progress).toEqual({ totalTasks: 3, completedTasks: 1, overdueTasks: 1, progress: 33 });
    expect(summary.milestones).toEqual({
      total: 2,
      completed: 1,
      completionRate: 50,
      averageTaskProgress: 50,
    });
    expect(data.projects.approachingDeadlines[0]).toMatchObject({
      projectCode: 'PR-1',
      daysLeft: 3,
      progress: 33,
    });
    expect(data.tasks.byStatus.find((row: { status: string }) => row.status === 'COMPLETED').count).toBe(1);
    expect(data.tasks.byPriority.reduce((sum: number, row: { count: number }) => sum + row.count, 0)).toBe(3);
    expect(
      data.tasks.completedTrend.reduce((sum: number, row: { count: number }) => sum + row.count, 0),
    ).toBe(1);

    // The project API returns the same progress value.
    const detail = await request(app)
      .get(`/api/projects/${project.id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(detail.body.data.project.progress).toEqual(summary.progress);
  });
});

describe('Team analytics permissions and workload', () => {
  it('gives ADMIN and MANAGER team-wide figures and EMPLOYEE only their own row', async () => {
    const team = await setupTeam();
    const client = await createClientRow({ companyName: 'Workload Co', createdAt: dayAgo(2) });
    const employeeProject = await createProjectRow({
      projectCode: 'TM-1',
      title: 'Employee project',
      clientId: client.id,
      createdById: team.admin.id,
      projectManagerId: team.employee.id,
      createdAt: dayAgo(2),
    });
    const otherProject = await createProjectRow({
      projectCode: 'TM-2',
      title: 'Other project',
      clientId: client.id,
      createdById: team.admin.id,
      projectManagerId: team.other.id,
      createdAt: dayAgo(2),
    });

    await createTaskRow({
      projectId: employeeProject.id,
      title: 'Eve done',
      createdById: team.admin.id,
      assignedToId: team.employee.id,
      status: 'COMPLETED',
      completedAt: dayAgo(1),
      createdAt: dayAgo(2),
    });
    await createTaskRow({
      projectId: employeeProject.id,
      title: 'Eve open overdue',
      createdById: team.admin.id,
      assignedToId: team.employee.id,
      status: 'TODO',
      dueDate: dayAgo(1),
      createdAt: dayAgo(2),
    });
    await createTaskRow({
      projectId: otherProject.id,
      title: 'Omar open',
      createdById: team.admin.id,
      assignedToId: team.other.id,
      status: 'TODO',
      createdAt: dayAgo(2),
    });
    await createFollowUpRow({
      title: 'Eve upcoming',
      clientId: client.id,
      createdById: team.admin.id,
      assignedToId: team.employee.id,
      scheduledAt: dayAhead(2),
      createdAt: dayAgo(2),
    });
    await createFollowUpRow({
      title: 'Eve completed',
      clientId: client.id,
      createdById: team.admin.id,
      assignedToId: team.employee.id,
      status: 'COMPLETED',
      completedAt: dayAgo(1),
      createdAt: dayAgo(2),
    });

    const get = (token: string) =>
      request(app).get('/api/analytics/team?range=last30').set('Authorization', `Bearer ${token}`);

    const admin = await get(team.tokens.admin);
    expect(admin.status).toBe(200);
    expect(admin.body.data.scope).toBe('team');
    expect(admin.body.data.members).toHaveLength(4);
    const eve = admin.body.data.members.find((m: { id: string }) => m.id === team.employee.id);
    expect(eve).toMatchObject({
      projectsManaged: 1,
      tasksAssigned: 2,
      completedTasks: 1,
      overdueTasks: 1,
      openTasks: 1,
      followUpsCompleted: 1,
      upcomingFollowUps: 1,
      openFollowUps: 1,
    });
    expect(eve.workload).toEqual({
      openTasks: 1,
      overdueTasks: 1,
      openFollowUps: 1,
      upcomingFollowUps: 1,
      totalOpenItems: 2,
    });
    const omar = admin.body.data.members.find((m: { id: string }) => m.id === team.other.id);
    expect(omar).toMatchObject({ projectsManaged: 1, tasksAssigned: 1, openTasks: 1 });
    expect(admin.body.data.notes.usage).toContain('not an employee ranking');

    const manager = await get(team.tokens.manager);
    expect(manager.body.data.scope).toBe('team');
    expect(manager.body.data.members).toHaveLength(4);

    const employee = await get(team.tokens.employee);
    expect(employee.status).toBe(200);
    expect(employee.body.data.scope).toBe('self');
    expect(employee.body.data.members).toHaveLength(1);
    expect(employee.body.data.members[0].id).toBe(team.employee.id);
    expect(employee.body.data.members.some((m: { id: string }) => m.id === team.other.id)).toBe(false);
    expect(employee.body.data.members.some((m: { id: string }) => m.id === team.admin.id)).toBe(false);

    // Overview scoping: employee sees only their project and its tasks.
    const employeeOverview = await request(app)
      .get('/api/analytics/overview?range=last30')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(employeeOverview.body.data.overview).toMatchObject({
      totalProjects: 1,
      totalTasks: 2,
      totalClients: 0,
      totalEnquiries: 0,
    });
    const adminOverview = await request(app)
      .get('/api/analytics/overview?range=last30')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(adminOverview.body.data.overview).toMatchObject({ totalProjects: 2, totalTasks: 3 });
  });
});

describe('Financial analytics', () => {
  it('separates estimated budget, actual cost and confirmed revenue', async () => {
    const team = await setupTeam();
    const client = await createClientRow({ companyName: 'Finance Co', createdAt: dayAgo(2) });
    const full = await createProjectRow({
      projectCode: 'FI-1',
      title: 'Full financials',
      clientId: client.id,
      createdById: team.admin.id,
      projectManagerId: team.employee.id,
      serviceCategory: 'Web development',
      estimatedBudget: 100000,
      actualCost: 40000,
      createdAt: dayAgo(2),
    });
    await createProjectRow({
      projectCode: 'FI-2',
      title: 'Budget only',
      clientId: client.id,
      createdById: team.admin.id,
      serviceCategory: 'Branding',
      estimatedBudget: 50000,
      createdAt: dayAgo(2),
    });
    await createProjectRow({
      projectCode: 'FI-3',
      title: 'Cost only',
      clientId: client.id,
      createdById: team.admin.id,
      serviceCategory: 'Web development',
      actualCost: 5000,
      createdAt: dayAgo(2),
    });
    // Hidden project for an employee who is only on FI-1.
    const hidden = await createProjectRow({
      projectCode: 'FI-4',
      title: 'Hidden financials',
      clientId: client.id,
      createdById: team.admin.id,
      projectManagerId: team.other.id,
      estimatedBudget: 900000,
      actualCost: 900000,
      createdAt: dayAgo(2),
    });
    await prisma.projectMember.create({
      data: { projectId: full.id, userId: team.employee.id, assignedById: team.admin.id },
    });
    expect(hidden.id).toBeDefined();

    const res = await request(app)
      .get('/api/analytics/financial?range=last30')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.currency).toBe('INR');
    expect(data.revenue).toMatchObject({ confirmedRevenue: null, tracked: false });
    expect(data.revenue.note).toContain('not track');
    expect(data.revenue.note).toContain('not revenue');
    expect(data.summary).toEqual({
      totalEstimatedBudget: 1050000,
      totalActualCost: 945000,
      budgetVariance: 105000,
      budgetUtilisationPercent: 90,
      totalProjects: 4,
      projectsWithBudget: 3,
      projectsWithActualCost: 3,
    });
    const web = data.budgetByServiceCategory.find(
      (row: { serviceCategory: string }) => row.serviceCategory === 'Web development',
    );
    expect(web).toEqual({
      serviceCategory: 'Web development',
      estimatedBudget: 100000,
      actualCost: 45000,
      projectCount: 2,
    });
    const budgetOnly = data.projects.find((row: { projectCode: string }) => row.projectCode === 'FI-2');
    expect(budgetOnly).toMatchObject({
      estimatedBudget: 50000,
      actualCost: null,
      variance: null,
      budgetUtilisationPercent: null,
    });
    const fullRow = data.projects.find((row: { projectCode: string }) => row.projectCode === 'FI-1');
    expect(fullRow).toMatchObject({
      estimatedBudget: 100000,
      actualCost: 40000,
      variance: 60000,
      budgetUtilisationPercent: 40,
    });

    // Employee is scoped to the project they are on.
    const employee = await request(app)
      .get('/api/analytics/financial?range=last30')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(employee.status).toBe(200);
    expect(employee.body.data.summary).toMatchObject({
      totalProjects: 1,
      totalEstimatedBudget: 100000,
      totalActualCost: 40000,
    });
  });
});
