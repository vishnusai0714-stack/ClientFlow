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

async function setupProject(team: Team, overrides: Record<string, unknown> = {}) {
  const clientRes = await request(app)
    .post('/api/clients')
    .set('Authorization', `Bearer ${team.tokens.admin}`)
    .send({
      companyName: `Client ${Math.random().toString(36).slice(2, 8)}`,
      contactName: 'Lina Park',
      email: `lina${Math.random().toString(36).slice(2, 8)}@example.com`,
      phone: '+1 555 0110',
    });
  expect(clientRes.status).toBe(201);
  const clientId = clientRes.body.data.client.id as string;

  const projectRes = await request(app)
    .post('/api/projects')
    .set('Authorization', `Bearer ${team.tokens.admin}`)
    .send({
      title: 'Build project',
      projectCode: `T-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      clientId,
      startDate: dayAt(0),
      deadline: dayAt(30),
      ...overrides,
    });
  expect(projectRes.status).toBe(201);
  return { clientId, projectId: projectRes.body.data.project.id as string };
}

async function addMilestone(token: string, projectId: string, title = 'Phase 1') {
  const res = await request(app)
    .post(`/api/projects/${projectId}/milestones`)
    .set('Authorization', `Bearer ${token}`)
    .send({ title, startDate: dayAt(0), dueDate: dayAt(10) });
  expect(res.status).toBe(201);
  return res.body.data.milestone.id as string;
}

function taskPayload(projectId: string, overrides: Record<string, unknown> = {}) {
  return {
    projectId,
    title: 'Build landing page',
    description: 'Hero, features and contact form.',
    startDate: dayAt(-2),
    dueDate: dayAt(5),
    estimatedHours: 12,
    priority: 'HIGH',
    ...overrides,
  };
}

async function createTask(
  token: string,
  projectId: string,
  overrides: Record<string, unknown> = {},
) {
  const res = await request(app)
    .post('/api/tasks')
    .set('Authorization', `Bearer ${token}`)
    .send(taskPayload(projectId, overrides));
  return res;
}

describe('Task creation and validation', () => {
  it('creates a task with a project, milestone and assignee', async () => {
    const team = await setupTeam();
    const { projectId } = await setupProject(team);
    const milestoneId = await addMilestone(team.tokens.admin, projectId);

    const res = await createTask(team.tokens.manager, projectId, {
      milestoneId,
      assignedToId: team.employee.id,
      estimatedHours: '8.5',
      actualHours: 2,
    });
    expect(res.status).toBe(201);
    const task = res.body.data.task;
    expect(task.title).toBe('Build landing page');
    expect(task.project.id).toBe(projectId);
    expect(task.milestone.id).toBe(milestoneId);
    expect(task.assignedTo.id).toBe(team.employee.id);
    expect(task.createdBy.id).toBe(team.manager.id);
    expect(task.status).toBe('TODO');
    expect(task.priority).toBe('HIGH');
    expect(task.estimatedHours).toBe('8.5');
    expect(task.actualHours).toBe('2');
    expect(task.completedAt).toBeNull();
    expect(task.isOverdue).toBe(false);

    // A task without a milestone is valid.
    const noMilestone = await createTask(team.tokens.admin, projectId, { milestoneId: null });
    expect(noMilestone.status).toBe(201);
    expect(noMilestone.body.data.task.milestone).toBeNull();
    expect(noMilestone.body.data.task.assignedTo).toBeNull();
  });

  it('validates task input, relations and roles', async () => {
    const team = await setupTeam();
    const { projectId } = await setupProject(team);
    const otherProject = await setupProject(team);
    const foreignMilestone = await addMilestone(team.tokens.admin, otherProject.projectId);
    const inactive = await seedUser({ email: 'gone@example.com', isActive: false });

    const send = (token: string, body: Record<string, unknown>) =>
      request(app).post('/api/tasks').set('Authorization', `Bearer ${token}`).send(body);

    expect((await send(team.tokens.admin, taskPayload(projectId, { title: 'x' }))).status).toBe(400);
    expect(
      (await send(team.tokens.admin, taskPayload(projectId, { startDate: dayAt(0), dueDate: dayAt(-1) })))
        .status,
    ).toBe(400);
    expect((await send(team.tokens.admin, taskPayload(projectId, { estimatedHours: -1 }))).status).toBe(400);
    expect((await send(team.tokens.admin, taskPayload(projectId, { priority: 'CRITICAL' }))).status).toBe(400);
    expect((await send(team.tokens.admin, taskPayload(projectId, { extra: true }))).status).toBe(400);
    expect((await send(team.tokens.admin, taskPayload(projectId, { milestoneId: foreignMilestone }))).status).toBe(400);
    expect((await send(team.tokens.admin, taskPayload(projectId, { assignedToId: inactive.id }))).status).toBe(400);
    expect(
      (await send(team.tokens.admin, taskPayload('00000000-0000-0000-0000-000000000000'))).status,
    ).toBe(400);
    const missingProject = taskPayload(projectId);
    delete (missingProject as Record<string, unknown>).projectId;
    expect((await send(team.tokens.admin, missingProject)).status).toBe(400);

    // Employees cannot create tasks.
    expect((await send(team.tokens.employee, taskPayload(projectId))).status).toBe(403);
    expect((await send('', taskPayload(projectId))).status).toBe(401);
    expect(await prisma.task.count()).toBe(0);

    // Archived projects refuse new tasks.
    await request(app)
      .patch(`/api/projects/${projectId}/archive`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    const archived = await createTask(team.tokens.admin, projectId);
    expect(archived.status).toBe(409);
  });
});

describe('Task editing and assignment', () => {
  it('edits fields, reassigns, moves milestone and updates actual hours', async () => {
    const team = await setupTeam();
    const { projectId } = await setupProject(team);
    const milestoneId = await addMilestone(team.tokens.admin, projectId);
    const created = await createTask(team.tokens.admin, projectId);
    const id = created.body.data.task.id as string;

    const edited = await request(app)
      .patch(`/api/tasks/${id}`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({
        title: 'Build landing page and blog',
        description: '',
        priority: 'LOW',
        assignedToId: team.employee.id,
        milestoneId,
        dueDate: dayAt(9),
        estimatedHours: 20,
        actualHours: 4.5,
      });
    expect(edited.status).toBe(200);
    const task = edited.body.data.task;
    expect(task.title).toBe('Build landing page and blog');
    expect(task.description).toBeNull();
    expect(task.priority).toBe('LOW');
    expect(task.assignedTo.id).toBe(team.employee.id);
    expect(task.milestone.id).toBe(milestoneId);
    expect(new Date(task.dueDate).toISOString()).toBe(dayAt(9));
    expect(task.estimatedHours).toBe('20');
    expect(task.actualHours).toBe('4.5');

    // Unassign and remove the milestone.
    const cleared = await request(app)
      .patch(`/api/tasks/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ assignedToId: null, milestoneId: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.task.assignedTo).toBeNull();
    expect(cleared.body.data.task.milestone).toBeNull();

    // Invalid dates, empty update and bad ids.
    expect(
      (
        await request(app)
          .patch(`/api/tasks/${id}`)
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ startDate: dayAt(10), dueDate: dayAt(2) })
      ).status,
    ).toBe(400);
    expect(
      (await request(app).patch(`/api/tasks/${id}`).set('Authorization', `Bearer ${team.tokens.admin}`).send({}))
        .status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch('/api/tasks/00000000-0000-0000-0000-000000000000')
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ title: 'Missing task' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch('/api/tasks/not-a-uuid')
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ title: 'Bad id' })
      ).status,
    ).toBe(400);
  });

  it('limits employee edits to actual hours on their own tasks', async () => {
    const team = await setupTeam();
    const { projectId } = await setupProject(team, { projectManagerId: team.manager.id });
    await request(app)
      .put(`/api/projects/${projectId}/team`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ memberIds: [team.employee.id] });
    const mine = await createTask(team.tokens.admin, projectId, { assignedToId: team.employee.id });
    const theirs = await createTask(team.tokens.admin, projectId, { assignedToId: team.other.id });

    const hours = await request(app)
      .patch(`/api/tasks/${mine.body.data.task.id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ actualHours: 3 });
    expect(hours.status).toBe(200);
    expect(hours.body.data.task.actualHours).toBe('3');

    const title = await request(app)
      .patch(`/api/tasks/${mine.body.data.task.id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ title: 'Employee title change' });
    expect(title.status).toBe(403);

    const notMine = await request(app)
      .patch(`/api/tasks/${theirs.body.data.task.id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ actualHours: 1 });
    expect(notMine.status).toBe(403);
  });
});

describe('Task status transitions', () => {
  it('enforces the transition table and committed timestamp', async () => {
    const team = await setupTeam();
    const { projectId } = await setupProject(team);
    const created = await createTask(team.tokens.admin, projectId);
    const id = created.body.data.task.id as string;

    const patch = (status: string, token = team.tokens.admin) =>
      request(app)
        .patch(`/api/tasks/${id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status });

    const direct = await patch('COMPLETED');
    expect(direct.status).toBe(400);
    expect(direct.body.error.code).toBe('INVALID_TRANSITION');

    expect((await patch('IN_PROGRESS')).status).toBe(200);
    expect((await patch('IN_PROGRESS')).status).toBe(200);
    expect((await patch('IN_REVIEW')).status).toBe(200);
    const completed = await patch('COMPLETED');
    expect(completed.status).toBe(200);
    expect(completed.body.data.task.completedAt).not.toBeNull();

    const reopen = await patch('IN_PROGRESS');
    expect(reopen.status).toBe(200);
    expect(reopen.body.data.task.completedAt).toBeNull();

    expect((await patch('DONE')).status).toBe(400);
    expect((await patch('BLOCKED')).status).toBe(200);
    expect((await patch('TODO')).status).toBe(200);
  });

  it('lets an assigned employee or project manager move the task, not other employees', async () => {
    const team = await setupTeam();
    const { projectId } = await setupProject(team, { projectManagerId: team.employee.id });
    const task = await createTask(team.tokens.admin, projectId, { assignedToId: team.employee.id });
    const taskId = task.body.data.task.id as string;

    // The employee is the project manager and the assignee.
    const pmMove = await request(app)
      .patch(`/api/tasks/${taskId}/status`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ status: 'IN_PROGRESS' });
    expect(pmMove.status).toBe(200);

    const outsider = await request(app)
      .patch(`/api/tasks/${taskId}/status`)
      .set('Authorization', `Bearer ${team.tokens.other}`)
      .send({ status: 'BLOCKED' });
    expect(outsider.status).toBe(403);

    // An assigned employee can move the task even when they are not the manager.
    const { projectId: otherProject } = await setupProject(team);
    const assigned = await createTask(team.tokens.admin, otherProject, {
      assignedToId: team.other.id,
    });
    await request(app)
      .put(`/api/projects/${otherProject}/team`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ memberIds: [team.other.id] });
    const ok = await request(app)
      .patch(`/api/tasks/${assigned.body.data.task.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.other}`)
      .send({ status: 'IN_PROGRESS' });
    expect(ok.status).toBe(200);

    // Archived projects refuse status changes.
    await request(app)
      .patch(`/api/projects/${otherProject}/archive`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    const archived = await request(app)
      .patch(`/api/tasks/${assigned.body.data.task.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.other}`)
      .send({ status: 'BLOCKED' });
    expect(archived.status).toBe(409);
  });
});

describe('Task directory: filters, search, overdue and visibility', () => {
  it('filters, searches, sorts and flags overdue tasks without changing status', async () => {
    const team = await setupTeam();
    const { projectId } = await setupProject(team);
    const other = await setupProject(team);
    const milestoneId = await addMilestone(team.tokens.admin, projectId);

    const overdue = await createTask(team.tokens.admin, projectId, {
      title: 'Overdue design',
      dueDate: dayAt(-1),
      assignedToId: team.employee.id,
      milestoneId,
    });
    await createTask(team.tokens.admin, projectId, {
      title: 'Future build',
      priority: 'LOW',
      dueDate: dayAt(4),
      assignedToId: team.employee.id,
    });
    const done = await createTask(team.tokens.admin, other.projectId, {
      title: 'Done task',
      priority: 'URGENT',
      dueDate: dayAt(6),
    });
    for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'COMPLETED']) {
      await request(app)
        .patch(`/api/tasks/${done.body.data.task.id}/status`)
        .set('Authorization', `Bearer ${team.tokens.admin}`)
        .send({ status });
    }

    const get = (qs: string, token = team.tokens.admin) =>
      request(app).get(`/api/tasks?${qs}`).set('Authorization', `Bearer ${token}`);

    const all = await get('sortBy=dueDate&sortOrder=asc');
    expect(all.status).toBe(200);
    expect(all.body.meta.total).toBe(3);
    expect(all.body.data.map((t: { title: string }) => t.title)).toEqual([
      'Overdue design',
      'Future build',
      'Done task',
    ]);
    expect(all.body.data[0].isOverdue).toBe(true);
    expect(all.body.data[0].status).toBe('TODO');

    const overdueScope = await get('scope=overdue');
    expect(overdueScope.body.data.map((t: { title: string }) => t.title)).toEqual(['Overdue design']);
    expect(overdueScope.body.data[0].status).toBe('TODO');
    expect((await get('scope=completed')).body.data[0].title).toBe('Done task');
    expect((await get('scope=open')).body.data).toHaveLength(2);

    expect((await get(`projectId=${projectId}`)).body.data).toHaveLength(2);
    expect((await get(`milestoneId=${milestoneId}`)).body.data).toHaveLength(1);
    expect((await get(`clientId=${other.clientId}`)).body.data).toHaveLength(1);
    expect((await get('priority=LOW')).body.data[0].title).toBe('Future build');
    expect((await get(`assignedToId=${team.employee.id}`)).body.data).toHaveLength(2);
    expect((await get('assignedToId=unassigned')).body.data).toHaveLength(1);
    expect((await get('search=overdue')).body.data).toHaveLength(1);
    expect((await get('search=Build project')).body.data.length).toBeGreaterThan(0);
    expect((await get('sortBy=priority&sortOrder=desc')).body.data[0].priority).toBe('URGENT');
    const paged = await get('page=1&pageSize=2&sortBy=dueDate&sortOrder=asc');
    expect(paged.body.data).toHaveLength(2);
    expect(paged.body.meta).toMatchObject({ total: 3, totalPages: 2 });

    expect((await get('scope=someday')).status).toBe(400);
    expect((await get('status=DONE')).status).toBe(400);

    // GET /api/tasks/:id returns details and the overdue flag.
    const detail = await request(app)
      .get(`/api/tasks/${overdue.body.data.task.id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.task.isOverdue).toBe(true);
    expect(detail.body.data.task.project.title).toBe('Build project');

    // Overdue task status is never changed automatically.
    const stored = await prisma.task.findUniqueOrThrow({
      where: { id: overdue.body.data.task.id },
    });
    expect(stored.status).toBe('TODO');
  });

  it('hides tasks in projects an employee cannot access', async () => {
    const team = await setupTeam();
    const { projectId } = await setupProject(team);
    const visible = await createTask(team.tokens.admin, projectId);
    await request(app)
      .put(`/api/projects/${projectId}/team`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ memberIds: [team.employee.id] });

    const hiddenProject = await setupProject(team);
    const hidden = await createTask(team.tokens.admin, hiddenProject.projectId);

    const list = await request(app)
      .get('/api/tasks')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(list.status).toBe(200);
    expect(list.body.data.map((t: { id: string }) => t.id)).toEqual([visible.body.data.task.id]);

    const denied = await request(app)
      .get(`/api/tasks/${hidden.body.data.task.id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(denied.status).toBe(403);

    const otherList = await request(app)
      .get('/api/tasks')
      .set('Authorization', `Bearer ${team.tokens.other}`);
    expect(otherList.body.data).toHaveLength(0);

    // Not authenticated.
    const anon = await request(app).get('/api/tasks');
    expect(anon.status).toBe(401);
  });
});
