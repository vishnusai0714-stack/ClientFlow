import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/prisma.js';
import { app, login, resetDb, seedUser } from './helpers.js';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

interface Team {
  admin: { id: string };
  manager: { id: string };
  employee: { id: string };
  other: { id: string };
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

function dayAt(offsetDays: number, hour = 12, minute = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

async function createClient(token: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/clients')
    .set('Authorization', `Bearer ${token}`)
    .send({
      companyName: 'Harbor Dental',
      contactName: 'Lina Park',
      email: 'lina@harbordental.example',
      phone: '+1 555 0110',
      industry: 'Healthcare',
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data.client.id as string;
}

function projectPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Website redesign',
    projectCode: 'PRJ-001',
    description: 'Rebuild the marketing website.',
    scope: 'Design, build and launch.',
    serviceCategory: 'Web development',
    startDate: dayAt(0),
    deadline: dayAt(30),
    estimatedBudget: 500000,
    priority: 'HIGH',
    ...overrides,
  };
}

async function createProject(
  token: string,
  clientId: string,
  overrides: Record<string, unknown> = {},
) {
  const res = await request(app)
    .post('/api/projects')
    .set('Authorization', `Bearer ${token}`)
    .send(projectPayload({ clientId, ...overrides }));
  return res;
}

async function createTask(token: string, projectId: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/tasks')
    .set('Authorization', `Bearer ${token}`)
    .send({
      projectId,
      title: 'Wireframe pages',
      startDate: dayAt(-2),
      dueDate: dayAt(5),
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data.task;
}

describe('Project creation and validation', () => {
  it('lets a MANAGER create a project linked to a client', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);

    const res = await createProject(team.tokens.manager, clientId, {
      projectManagerId: team.manager.id,
      actualCost: 12000.5,
    });
    expect(res.status).toBe(201);
    const project = res.body.data.project;
    expect(project.id).toBeDefined();
    expect(project.projectCode).toBe('PRJ-001');
    expect(project.title).toBe('Website redesign');
    expect(project.client.id).toBe(clientId);
    expect(project.client.companyName).toBe('Harbor Dental');
    expect(project.projectManager.id).toBe(team.manager.id);
    expect(project.createdBy.id).toBe(team.manager.id);
    expect(project.status).toBe('PLANNING');
    expect(project.priority).toBe('HIGH');
    expect(project.estimatedBudget).toBe('500000');
    expect(project.actualCost).toBe('12000.5');
    expect(project.completedAt).toBeNull();
    expect(project.archivedAt).toBeNull();
    expect(project.progress).toEqual({
      totalTasks: 0,
      completedTasks: 0,
      overdueTasks: 0,
      progress: null,
    });
    expect(project.milestones).toEqual([]);
    expect(project.tasks).toEqual([]);
    expect(project.members).toEqual([]);
  });

  it('normalises the project code to upper case and rejects duplicates', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);

    const first = await createProject(team.tokens.admin, clientId, { projectCode: 'cf-web-01' });
    expect(first.status).toBe(201);
    expect(first.body.data.project.projectCode).toBe('CF-WEB-01');

    const duplicate = await createProject(team.tokens.admin, clientId, { projectCode: 'CF-WEB-01' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');
  });

  it('validates input, dates, client, manager and role', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const inactive = await seedUser({ email: 'gone@example.com', isActive: false });

    const send = (token: string, body: Record<string, unknown>) =>
      request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send(body);

    expect((await send(team.tokens.admin, projectPayload({ clientId, title: 'x' }))).status).toBe(400);
    expect((await send(team.tokens.admin, projectPayload({ clientId, projectCode: 'bad code!' }))).status).toBe(400);
    expect((await send(team.tokens.admin, projectPayload({ clientId, priority: 'CRITICAL' }))).status).toBe(400);
    expect((await send(team.tokens.admin, projectPayload({ clientId, status: 'DONE' }))).status).toBe(400);
    expect((await send(team.tokens.admin, projectPayload({ clientId, estimatedBudget: -1 }))).status).toBe(400);
    expect((await send(team.tokens.admin, projectPayload({ clientId, extra: true }))).status).toBe(400);
    expect((await send(team.tokens.admin, projectPayload({}))).status).toBe(400);
    expect(
      (await send(team.tokens.admin, projectPayload({ clientId: '00000000-0000-0000-0000-000000000000' }))).status,
    ).toBe(400);
    expect((await send(team.tokens.admin, projectPayload({ clientId, projectManagerId: inactive.id }))).status).toBe(400);
    expect(
      (await send(team.tokens.admin, projectPayload({ clientId, startDate: dayAt(10), deadline: dayAt(2) }))).status,
    ).toBe(400);
    expect((await send(team.tokens.admin, projectPayload({ clientId, startDate: 'not-a-date' }))).status).toBe(400);

    // Employees cannot create projects.
    expect((await send(team.tokens.employee, projectPayload({ clientId }))).status).toBe(403);
    expect((await send('', projectPayload({ clientId }))).status).toBe(401);

    expect(await prisma.project.count()).toBe(0);
  });

  it('has database check constraints for dates and budgets', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    await expect(
      prisma.project.create({
        data: {
          projectCode: 'DB-CHECK',
          title: 'Bad dates',
          clientId,
          createdById: team.admin.id,
          startDate: new Date('2026-12-10'),
          deadline: new Date('2026-12-01'),
        },
      }),
    ).rejects.toThrow();
  });
});

describe('Project editing, listing, archiving', () => {
  it('edits fields, status and completion timestamp', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const created = await createProject(team.tokens.admin, clientId);
    const id = created.body.data.project.id as string;

    const edited = await request(app)
      .patch(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({
        title: 'Website redesign v2',
        description: '',
        status: 'IN_PROGRESS',
        projectManagerId: team.manager.id,
        actualCost: 250000,
      });
    expect(edited.status).toBe(200);
    expect(edited.body.data.project.title).toBe('Website redesign v2');
    expect(edited.body.data.project.description).toBeNull();
    expect(edited.body.data.project.status).toBe('IN_PROGRESS');
    expect(edited.body.data.project.projectManager.id).toBe(team.manager.id);
    expect(edited.body.data.project.completedAt).toBeNull();

    const completed = await request(app)
      .patch(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'COMPLETED' });
    expect(completed.status).toBe(200);
    expect(completed.body.data.project.completedAt).not.toBeNull();

    const reopened = await request(app)
      .patch(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'UNDER_REVIEW' });
    expect(reopened.status).toBe(200);
    expect(reopened.body.data.project.completedAt).toBeNull();

    // Empty update, invalid dates and user-entered progress are rejected.
    expect(
      (await request(app).patch(`/api/projects/${id}`).set('Authorization', `Bearer ${team.tokens.admin}`).send({}))
        .status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(`/api/projects/${id}`)
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ deadline: dayAt(-5) })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(`/api/projects/${id}`)
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ progress: 80 })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(`/api/projects/${id}`)
          .set('Authorization', `Bearer ${team.tokens.employee}`)
          .send({ title: 'Employee edit' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch('/api/projects/00000000-0000-0000-0000-000000000000')
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ title: 'Missing' })
      ).status,
    ).toBe(404);
  });

  it('lists with search, filters, sorting and pagination', async () => {
    const team = await setupTeam();
    const clientA = await createClient(team.tokens.admin);
    const clientB = await createClient(team.tokens.admin, {
      companyName: 'Northwind Studio',
      email: 'dana@northwind.example',
    });

    await createProject(team.tokens.admin, clientA, { title: 'Alpha portal', projectCode: 'AAA-1', priority: 'LOW' });
    await createProject(team.tokens.admin, clientB, {
      title: 'Beta shop',
      projectCode: 'BBB-2',
      priority: 'URGENT',
      status: 'IN_PROGRESS',
      projectManagerId: team.employee.id,
      deadline: dayAt(3),
    });
    await createProject(team.tokens.admin, clientA, {
      title: 'Gamma overdue',
      projectCode: 'CCC-3',
      status: 'IN_PROGRESS',
      startDate: dayAt(-10),
      deadline: dayAt(-2),
    });

    const get = (qs: string, token = team.tokens.admin) =>
      request(app).get(`/api/projects?${qs}`).set('Authorization', `Bearer ${token}`);

    const all = await get('sortBy=title&sortOrder=asc');
    expect(all.status).toBe(200);
    expect(all.body.data.map((p: { title: string }) => p.title)).toEqual([
      'Alpha portal',
      'Beta shop',
      'Gamma overdue',
    ]);
    expect(all.body.meta.total).toBe(3);
    expect(all.body.data[0].progress).toEqual({
      totalTasks: 0,
      completedTasks: 0,
      overdueTasks: 0,
      progress: null,
    });

    expect((await get('status=IN_PROGRESS')).body.data).toHaveLength(2);
    expect((await get('priority=URGENT')).body.data[0].title).toBe('Beta shop');
    expect((await get(`clientId=${clientB}`)).body.data).toHaveLength(1);
    expect((await get('search=northwind')).body.data[0].title).toBe('Beta shop');
    expect((await get('search=CCC')).body.data[0].title).toBe('Gamma overdue');
    expect((await get(`projectManagerId=${team.employee.id}`)).body.data).toHaveLength(1);
    expect((await get('projectManagerId=unassigned')).body.data).toHaveLength(2);
    expect((await get('scope=overdue')).body.data.map((p: { title: string }) => p.title)).toEqual([
      'Gamma overdue',
    ]);
    expect((await get('scope=upcoming')).body.data.map((p: { title: string }) => p.title)).toEqual([
      'Beta shop',
    ]);
    const paged = await get('page=1&pageSize=2&sortBy=title&sortOrder=asc');
    expect(paged.body.data).toHaveLength(2);
    expect(paged.body.meta).toMatchObject({ total: 3, totalPages: 2 });

    // Bad query values.
    expect((await get('status=DONE')).status).toBe(400);
    expect((await get('scope=someday')).status).toBe(400);

    // Employees see only projects where they are manager or a member.
    expect((await get('', team.tokens.employee)).body.data.map((p: { title: string }) => p.title)).toEqual([
      'Beta shop',
    ]);
    expect((await get('', team.tokens.other)).body.data).toHaveLength(0);
  });

  it('archives and restores a project and blocks edits while archived', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const created = await createProject(team.tokens.admin, clientId);
    const id = created.body.data.project.id as string;

    const forbidden = await request(app)
      .patch(`/api/projects/${id}/archive`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(forbidden.status).toBe(403);

    const archived = await request(app)
      .patch(`/api/projects/${id}/archive`)
      .set('Authorization', `Bearer ${team.tokens.manager}`);
    expect(archived.status).toBe(200);
    expect(archived.body.data.project.archivedAt).not.toBeNull();

    const again = await request(app)
      .patch(`/api/projects/${id}/archive`)
      .set('Authorization', `Bearer ${team.tokens.manager}`);
    expect(again.status).toBe(200);

    const get = (qs: string) =>
      request(app).get(`/api/projects?${qs}`).set('Authorization', `Bearer ${team.tokens.admin}`);
    expect((await get('')).body.data).toHaveLength(0);
    expect((await get('includeArchived=true')).body.data).toHaveLength(1);
    expect((await get('archived=true')).body.data).toHaveLength(1);

    const edit = await request(app)
      .patch(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ title: 'Edit archived' });
    expect(edit.status).toBe(409);

    const milestone = await request(app)
      .post(`/api/projects/${id}/milestones`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ title: 'Blocked milestone', startDate: dayAt(0), dueDate: dayAt(5) });
    expect(milestone.status).toBe(409);

    const restored = await request(app)
      .patch(`/api/projects/${id}/restore`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(restored.status).toBe(200);
    expect(restored.body.data.project.archivedAt).toBeNull();
    expect((await get('')).body.data).toHaveLength(1);
  });
});

describe('Project team and employee access', () => {
  it('sets and replaces the project manager and members', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const created = await createProject(team.tokens.admin, clientId);
    const id = created.body.data.project.id as string;

    const put = (token: string, body: Record<string, unknown>) =>
      request(app).put(`/api/projects/${id}/team`).set('Authorization', `Bearer ${token}`).send(body);

    const saved = await put(team.tokens.manager, {
      projectManagerId: team.manager.id,
      memberIds: [team.employee.id, team.other.id],
    });
    expect(saved.status).toBe(200);
    expect(saved.body.data.projectManager.id).toBe(team.manager.id);
    expect(saved.body.data.members).toHaveLength(2);
    expect(saved.body.data.members[0].assignedBy.id).toBe(team.manager.id);

    const teamGet = await request(app)
      .get(`/api/projects/${id}/team`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(teamGet.status).toBe(200);
    expect(teamGet.body.data.projectManager.id).toBe(team.manager.id);

    // Replace: remove one member, add the manager as a member, clear the manager field.
    const replaced = await put(team.tokens.admin, {
      projectManagerId: null,
      memberIds: [team.manager.id],
    });
    expect(replaced.status).toBe(200);
    expect(replaced.body.data.projectManager).toBeNull();
    expect(replaced.body.data.members.map((m: { userId: string }) => m.userId)).toEqual([
      team.manager.id,
    ]);

    // Validation and permissions.
    const inactive = await seedUser({ email: 'gone@example.com', isActive: false });
    expect((await put(team.tokens.admin, { memberIds: [inactive.id] })).status).toBe(400);
    expect((await put(team.tokens.admin, { memberIds: ['00000000-0000-0000-0000-000000000000'] })).status).toBe(400);
    expect((await put(team.tokens.admin, { memberIds: 'nope' })).status).toBe(400);
    expect((await put(team.tokens.employee, { memberIds: [team.employee.id] })).status).toBe(403);

    // A member sees the project, a non-member does not.
    const memberView = await request(app)
      .get(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${team.tokens.manager}`);
    expect(memberView.status).toBe(200);
    const outsider = await request(app)
      .get(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(outsider.status).toBe(403);
    const outsiderTeam = await request(app)
      .get(`/api/projects/${id}/team`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(outsiderTeam.status).toBe(403);
  });

  it('gives an employee project manager access to the project', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const created = await createProject(team.tokens.admin, clientId, {
      projectManagerId: team.employee.id,
    });
    const id = created.body.data.project.id as string;

    const detail = await request(app)
      .get(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.project.projectManager.id).toBe(team.employee.id);

    const list = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(list.body.data).toHaveLength(1);
  });
});

describe('Milestones', () => {
  it('creates, orders, reorders and validates milestones', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const created = await createProject(team.tokens.admin, clientId, {
      projectManagerId: team.employee.id,
    });
    const id = created.body.data.project.id as string;

    const post = (body: Record<string, unknown>, token = team.tokens.admin) =>
      request(app)
        .post(`/api/projects/${id}/milestones`)
        .set('Authorization', `Bearer ${token}`)
        .send(body);

    const m1 = await post({ title: 'Discovery', startDate: dayAt(0), dueDate: dayAt(5) });
    expect(m1.status).toBe(201);
    expect(m1.body.data.milestone.sequence).toBe(1);
    expect(m1.body.data.milestone.status).toBe('NOT_STARTED');
    expect(m1.body.data.milestone.progress).toEqual({
      totalTasks: 0,
      completedTasks: 0,
      overdueTasks: 0,
      progress: null,
    });
    const m2 = await post({ title: 'Design', startDate: dayAt(5), dueDate: dayAt(10) });
    const m3 = await post({ title: 'Build', startDate: dayAt(10), dueDate: dayAt(20) });
    expect(m2.body.data.milestone.sequence).toBe(2);
    expect(m3.body.data.milestone.sequence).toBe(3);
    const m1Id = m1.body.data.milestone.id as string;
    const m2Id = m2.body.data.milestone.id as string;
    const m3Id = m3.body.data.milestone.id as string;

    // Move Build (sequence 3) to the front.
    const reordered = await request(app)
      .patch(`/api/milestones/${m3Id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ sequence: 1 });
    expect(reordered.status).toBe(200);
    expect(reordered.body.data.milestone.sequence).toBe(1);

    const list = await request(app)
      .get(`/api/projects/${id}/milestones`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(list.status).toBe(200);
    expect(
      list.body.data.milestones.map((m: { title: string; sequence: number }) => `${m.sequence}:${m.title}`),
    ).toEqual(['1:Build', '2:Discovery', '3:Design']);

    // Date validation.
    expect((await post({ title: 'Bad dates', startDate: dayAt(5), dueDate: dayAt(1) })).status).toBe(400);
    expect((await post({ title: 'x', startDate: dayAt(0), dueDate: dayAt(1) })).status).toBe(400);
    expect((await post({ title: 'No dates' })).status).toBe(400);
    expect(
      (
        await request(app)
          .patch(`/api/milestones/${m1Id}`)
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ dueDate: dayAt(-3) })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(`/api/milestones/${m1Id}`)
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ title: 'Discovery phase' })
      ).status,
    ).toBe(200);

    // Employees cannot manage milestones or see other teams' milestones.
    expect((await post({ title: 'Employee milestone', startDate: dayAt(0), dueDate: dayAt(2) }, team.tokens.other)).status).toBe(403);
    const otherList = await request(app)
      .get(`/api/projects/${id}/milestones`)
      .set('Authorization', `Bearer ${team.tokens.other}`);
    expect(otherList.status).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/milestones/${m2Id}`)
          .set('Authorization', `Bearer ${team.tokens.other}`)
          .send({ title: 'Not mine' })
      ).status,
    ).toBe(403);
  });

  it('enforces milestone status transitions and completion timestamp', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const created = await createProject(team.tokens.admin, clientId);
    const id = created.body.data.project.id as string;
    const milestone = await request(app)
      .post(`/api/projects/${id}/milestones`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ title: 'Launch', startDate: dayAt(0), dueDate: dayAt(5) });
    const milestoneId = milestone.body.data.milestone.id as string;

    const patch = (status: string) =>
      request(app)
        .patch(`/api/milestones/${milestoneId}/status`)
        .set('Authorization', `Bearer ${team.tokens.admin}`)
        .send({ status });

    expect((await patch('IN_PROGRESS')).status).toBe(200);
    expect((await patch('IN_PROGRESS')).status).toBe(200);

    const blocked = await patch('BLOCKED');
    expect(blocked.status).toBe(200);
    expect(blocked.body.data.milestone.completedAt).toBeNull();

    const invalid = await patch('NOT_STARTED');
    expect(invalid.status).toBe(200);

    const completed = await patch('COMPLETED');
    expect(completed.status).toBe(200);
    expect(completed.body.data.milestone.completedAt).not.toBeNull();

    const invalidFromCompleted = await patch('BLOCKED');
    expect(invalidFromCompleted.status).toBe(400);
    expect(invalidFromCompleted.body.error.code).toBe('INVALID_TRANSITION');

    expect((await patch('DONE')).status).toBe(400);
  });
});

describe('Project progress and dashboard', () => {
  it('calculates project and milestone progress from tasks', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const created = await createProject(team.tokens.admin, clientId);
    const projectId = created.body.data.project.id as string;
    const milestone = await request(app)
      .post(`/api/projects/${projectId}/milestones`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ title: 'Phase 1', startDate: dayAt(0), dueDate: dayAt(10) });
    const milestoneId = milestone.body.data.milestone.id as string;

    const taskA = await createTask(team.tokens.admin, projectId, { milestoneId, title: 'Task A' });
    const taskB = await createTask(team.tokens.admin, projectId, { milestoneId, title: 'Task B' });
    await createTask(team.tokens.admin, projectId, { title: 'No milestone task' });

    const detailBefore = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(detailBefore.body.data.project.progress).toMatchObject({
      totalTasks: 3,
      completedTasks: 0,
      progress: 0,
    });
    expect(detailBefore.body.data.project.milestones[0].progress).toMatchObject({
      totalTasks: 2,
      completedTasks: 0,
      progress: 0,
    });

    // Complete task A through the status endpoint.
    const done = await request(app)
      .patch(`/api/tasks/${taskA.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'COMPLETED' });
    expect(done.status).toBe(400); // TODO -> COMPLETED is not allowed directly.
    expect(done.body.error.code).toBe('INVALID_TRANSITION');

    await request(app)
      .patch(`/api/tasks/${taskA.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'IN_PROGRESS' });
    await request(app)
      .patch(`/api/tasks/${taskA.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'IN_REVIEW' });
    await request(app)
      .patch(`/api/tasks/${taskA.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'COMPLETED' });

    const detailAfter = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(detailAfter.body.data.project.progress).toMatchObject({
      totalTasks: 3,
      completedTasks: 1,
      progress: 33,
    });
    expect(detailAfter.body.data.project.milestones[0].progress).toMatchObject({
      totalTasks: 2,
      completedTasks: 1,
      progress: 50,
    });

    await request(app)
      .patch(`/api/tasks/${taskB.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'IN_PROGRESS' });
    await request(app)
      .patch(`/api/tasks/${taskB.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'COMPLETED' });
    const detailDone = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(detailDone.body.data.project.milestones[0].progress).toMatchObject({
      totalTasks: 2,
      completedTasks: 2,
      progress: 100,
    });
    expect(detailDone.body.data.project.milestones[0].status).toBe('NOT_STARTED');
  });

  it('adds project and task statistics to the dashboard with role scoping', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);

    const p1 = await createProject(team.tokens.admin, clientId, {
      projectCode: 'DASH-1',
      title: 'Active project',
      status: 'IN_PROGRESS',
      projectManagerId: team.employee.id,
      deadline: dayAt(3),
    });
    await createProject(team.tokens.admin, clientId, {
      projectCode: 'DASH-2',
      title: 'Review project',
      status: 'UNDER_REVIEW',
    });
    await createProject(team.tokens.admin, clientId, {
      projectCode: 'DASH-3',
      title: 'Completed project',
      status: 'COMPLETED',
    });
    await createProject(team.tokens.admin, clientId, {
      projectCode: 'DASH-4',
      title: 'On hold project',
      status: 'ON_HOLD',
    });
    await createProject(team.tokens.admin, clientId, {
      projectCode: 'DASH-5',
      title: 'Overdue project',
      status: 'IN_PROGRESS',
      startDate: dayAt(-10),
      deadline: dayAt(-2),
    });

    const activeId = p1.body.data.project.id as string;
    await createTask(team.tokens.admin, activeId, {
      title: 'My overdue task',
      assignedToId: team.employee.id,
      dueDate: dayAt(-1),
    });
    const doneTask = await createTask(team.tokens.admin, activeId, {
      title: 'Done task',
      assignedToId: team.employee.id,
      dueDate: dayAt(4),
    });
    for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'COMPLETED']) {
      await request(app)
        .patch(`/api/tasks/${doneTask.id}/status`)
        .set('Authorization', `Bearer ${team.tokens.admin}`)
        .send({ status });
    }
    // A task in a project the employee cannot see.
    const hiddenProject = await createProject(team.tokens.admin, clientId, {
      projectCode: 'DASH-6',
      title: 'Hidden project',
      status: 'IN_PROGRESS',
    });
    await createTask(team.tokens.admin, hiddenProject.body.data.project.id as string, {
      title: 'Hidden task',
      dueDate: dayAt(-1),
    });

    const adminDash = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(adminDash.status).toBe(200);
    const admin = adminDash.body.data;
    expect(admin).toMatchObject({
      totalProjects: 6,
      activeProjects: 3,
      projectsUnderReview: 1,
      completedProjects: 1,
      onHoldProjects: 1,
      overdueProjects: 1,
      upcomingDeadlines: 1,
      totalTasks: 3,
      overdueTasks: 2,
      tasksAssignedToMe: 0,
      scope: 'all',
    });
    // Phase 1-3 fields stay in place.
    expect(typeof admin.totalClients).toBe('number');
    expect(typeof admin.followUpsOverdue).toBe('number');

    const employeeDash = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    const employee = employeeDash.body.data;
    expect(employee).toMatchObject({
      totalProjects: 1,
      activeProjects: 1,
      upcomingDeadlines: 1,
      totalTasks: 2,
      overdueTasks: 1,
      tasksAssignedToMe: 1,
      scope: 'assigned',
    });
  });
});
