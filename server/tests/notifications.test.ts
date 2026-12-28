import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/prisma.js';
import { runReminders } from '../src/modules/reminders/reminders.service.js';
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

function at(offset: { days?: number; hours?: number }): Date {
  const date = new Date();
  if (offset.days) date.setDate(date.getDate() + offset.days);
  if (offset.hours) date.setHours(date.getHours() + offset.hours);
  return date;
}

async function createClient(token: string, companyName = 'Harbor Dental') {
  const res = await request(app).post('/api/clients').set('Authorization', `Bearer ${token}`).send({
    companyName,
    contactName: 'Lina Park',
    email: `lina${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: '+1 555 0110',
  });
  expect(res.status).toBe(201);
  return res.body.data.client.id as string;
}

async function createProject(token: string, clientId: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/projects')
    .set('Authorization', `Bearer ${token}`)
    .send({
      title: 'Website rebuild',
      projectCode: `N-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      clientId,
      startDate: at({ days: -1 }).toISOString(),
      deadline: at({ days: 30 }).toISOString(),
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data.project.id as string;
}

async function createTask(token: string, projectId: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/tasks')
    .set('Authorization', `Bearer ${token}`)
    .send({
      projectId,
      title: 'Build home page',
      startDate: at({ days: -2 }).toISOString(),
      dueDate: at({ days: 5 }).toISOString(),
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data.task.id as string;
}

function uploadPdf(token: string, fields: Record<string, string>) {
  let req = request(app).post('/api/documents').set('Authorization', `Bearer ${token}`);
  for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
  return req.attach('file', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('doc')]), {
    filename: 'doc.pdf',
    contentType: 'application/pdf',
  });
}

function notificationsFor(userId: string) {
  return prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
}

describe('Notification events and deduplication', () => {
  it('notifies admins and managers when a client is created, but not the actor', async () => {
    const team = await setupTeam();
    await createClient(team.tokens.manager);
    const adminNotifications = await notificationsFor(team.admin.id);
    expect(adminNotifications).toHaveLength(1);
    expect(adminNotifications[0]).toMatchObject({
      type: 'CLIENT_CREATED',
      entityType: 'CLIENT',
      isRead: false,
    });
    expect(await notificationsFor(team.manager.id)).toHaveLength(0);
    expect(await notificationsFor(team.employee.id)).toHaveLength(0);
  });

  it('generates assignment and conversion notifications without duplicates', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);

    // Client assignment.
    await request(app)
      .put(`/api/clients/${clientId}/assignments`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ userIds: [team.employee.id] });
    expect((await notificationsFor(team.employee.id)).map((n) => n.type)).toContain('CLIENT_ASSIGNED');
    // Setting the same assignment again does not create another notification.
    await request(app)
      .put(`/api/clients/${clientId}/assignments`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ userIds: [team.employee.id] });
    expect(
      (await notificationsFor(team.employee.id)).filter((n) => n.type === 'CLIENT_ASSIGNED'),
    ).toHaveLength(1);

    // Enquiry created with an employee assignee, then reassigned.
    const enquiryRes = await request(app)
      .post('/api/enquiries')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({
        title: 'New storefront',
        companyName: 'Bluebird Cafe',
        contactName: 'Sam Lee',
        email: 'sam@example.com',
        phone: '+1 555 0199',
        requestedService: 'Website',
        source: 'WEBSITE',
        description: 'Needs a new site',
        assignedToId: team.employee.id,
      });
    expect(enquiryRes.status).toBe(201);
    const enquiryId = enquiryRes.body.data.enquiry.id as string;
    const employeeTypes = (await notificationsFor(team.employee.id)).map((n) => n.type);
    expect(employeeTypes).toContain('ENQUIRY_ASSIGNED');
    // The admin created the enquiry, so only the manager is notified.
    expect((await notificationsFor(team.manager.id)).map((n) => n.type)).toContain('ENQUIRY_CREATED');
    expect((await notificationsFor(team.admin.id)).map((n) => n.type)).not.toContain('ENQUIRY_CREATED');

    // Reassigning to another user notifies only the new assignee.
    const before = (await notificationsFor(team.other.id)).length;
    await request(app)
      .patch(`/api/enquiries/${enquiryId}`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({ assignedToId: team.other.id });
    const afterOther = await notificationsFor(team.other.id);
    expect(afterOther.length).toBe(before + 1);
    expect(afterOther.at(-1)?.type).toBe('ENQUIRY_ASSIGNED');
    // Same assignee update does not notify again.
    await request(app)
      .patch(`/api/enquiries/${enquiryId}`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({ assignedToId: team.other.id });
    expect((await notificationsFor(team.other.id)).length).toBe(before + 1);

    // Convert enquiry: qualified -> converted.
    await request(app)
      .patch(`/api/enquiries/${enquiryId}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'CONTACTED' });
    await request(app)
      .patch(`/api/enquiries/${enquiryId}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'QUALIFIED' });
    const converted = await request(app)
      .post(`/api/enquiries/${enquiryId}/convert`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({});
    expect(converted.status).toBe(201);
    expect((await notificationsFor(team.admin.id)).map((n) => n.type)).toContain('ENQUIRY_CONVERTED');
    expect((await notificationsFor(team.manager.id)).map((n) => n.type)).not.toContain('ENQUIRY_CONVERTED');
    expect((await notificationsFor(team.other.id)).map((n) => n.type)).toContain('ENQUIRY_CONVERTED');
  });

  it('notifies follow-up, project, milestone and task events with correct recipients', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);

    // Follow-up assigned to employee.
    const followUpRes = await request(app)
      .post('/api/follow-ups')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({
        title: 'Call about scope',
        clientId,
        assignedToId: team.employee.id,
        scheduledAt: at({ days: 2 }).toISOString(),
      });
    expect(followUpRes.status).toBe(201);
    expect((await notificationsFor(team.employee.id)).map((n) => n.type)).toContain('FOLLOW_UP_ASSIGNED');

    // Project created with employee as manager; employee also receives the assignment.
    const projectId = await createProject(team.tokens.admin, clientId, {
      projectManagerId: team.employee.id,
    });
    const employeeTypes = (await notificationsFor(team.employee.id)).map((n) => n.type);
    expect(employeeTypes).toContain('PROJECT_ASSIGNED');
    // The admin created the project, so only the manager is notified.
    expect((await notificationsFor(team.manager.id)).map((n) => n.type)).toContain('PROJECT_CREATED');
    expect((await notificationsFor(team.admin.id)).map((n) => n.type)).not.toContain('PROJECT_CREATED');

    // Add another member: only the new member is notified.
    await request(app)
      .put(`/api/projects/${projectId}/team`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ projectManagerId: team.employee.id, memberIds: [team.employee.id, team.other.id] });
    expect((await notificationsFor(team.other.id)).map((n) => n.type)).toContain('PROJECT_ASSIGNED');
    const otherAssignedCount = (await notificationsFor(team.other.id)).filter(
      (n) => n.type === 'PROJECT_ASSIGNED',
    ).length;
    // Saving the same team again does not notify the existing member.
    await request(app)
      .put(`/api/projects/${projectId}/team`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ projectManagerId: team.employee.id, memberIds: [team.employee.id, team.other.id] });
    expect(
      (await notificationsFor(team.other.id)).filter((n) => n.type === 'PROJECT_ASSIGNED').length,
    ).toBe(otherAssignedCount);

    // Manager change: old manager and new manager are notified.
    const beforeManager = (await notificationsFor(team.manager.id)).length;
    await request(app)
      .patch(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ projectManagerId: team.manager.id });
    const managerNotes = await notificationsFor(team.manager.id);
    expect(managerNotes.length).toBe(beforeManager + 1);
    expect(managerNotes.at(-1)?.type).toBe('PROJECT_MANAGER_CHANGED');
    expect(
      (await notificationsFor(team.employee.id)).filter((n) => n.type === 'PROJECT_MANAGER_CHANGED'),
    ).toHaveLength(1);

    // Milestone assigned (to project team), status changed and completed.
    const milestoneRes = await request(app)
      .post(`/api/projects/${projectId}/milestones`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ title: 'Phase 1', startDate: at({ days: 0 }).toISOString(), dueDate: at({ days: 10 }).toISOString() });
    expect(milestoneRes.status).toBe(201);
    const milestoneId = milestoneRes.body.data.milestone.id as string;
    expect((await notificationsFor(team.manager.id)).map((n) => n.type)).toContain('MILESTONE_ASSIGNED');
    await request(app)
      .patch(`/api/milestones/${milestoneId}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'IN_PROGRESS' });
    expect((await notificationsFor(team.manager.id)).map((n) => n.type)).toContain('MILESTONE_STATUS_CHANGED');
    await request(app)
      .patch(`/api/milestones/${milestoneId}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'COMPLETED' });
    expect((await notificationsFor(team.manager.id)).map((n) => n.type)).toContain('MILESTONE_COMPLETED');

    // Task assigned, then status changed by the assignee.
    const taskId = await createTask(team.tokens.admin, projectId, {
      assignedToId: team.other.id,
      milestoneId,
    });
    expect((await notificationsFor(team.other.id)).map((n) => n.type)).toContain('TASK_ASSIGNED');
    const adminBeforeStatus = (await notificationsFor(team.admin.id)).length;
    await request(app)
      .patch(`/api/tasks/${taskId}/status`)
      .set('Authorization', `Bearer ${team.tokens.other}`)
      .send({ status: 'IN_PROGRESS' });
    const adminAfterStatus = await notificationsFor(team.admin.id);
    expect(adminAfterStatus.length).toBe(adminBeforeStatus + 1);
    expect(adminAfterStatus.at(-1)?.type).toBe('TASK_STATUS_CHANGED');
    // The actor (assignee) does not get a notification for their own status change.
    expect(
      (await notificationsFor(team.other.id)).filter((n) => n.type === 'TASK_STATUS_CHANGED'),
    ).toHaveLength(0);
  });

  it('notifies the project team about new documents and new versions, not the uploader', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const projectId = await createProject(team.tokens.admin, clientId, {
      projectManagerId: team.employee.id,
    });

    const docRes = await uploadPdf(team.tokens.admin, { projectId, name: 'Design file' });
    expect(docRes.status).toBe(201);
    const documentId = docRes.body.data.document.id as string;
    expect((await notificationsFor(team.employee.id)).map((n) => n.type)).toContain('DOCUMENT_UPLOADED');
    expect((await notificationsFor(team.admin.id)).map((n) => n.type)).not.toContain('DOCUMENT_UPLOADED');

    // A new version notifies the team and the original uploader.
    let versionReq = request(app)
      .post(`/api/documents/${documentId}/versions`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    versionReq = versionReq.attach('file', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('v2')]), {
      filename: 'design-v2.pdf',
      contentType: 'application/pdf',
    });
    const versionRes = await versionReq;
    expect(versionRes.status).toBe(201);
    expect((await notificationsFor(team.admin.id)).map((n) => n.type)).toContain('DOCUMENT_VERSION_UPLOADED');
    // The employee uploaded this version, so they are not notified about it.
    expect(
      (await notificationsFor(team.employee.id)).filter((n) => n.type === 'DOCUMENT_VERSION_UPLOADED'),
    ).toHaveLength(0);
  });
});

describe('Notification centre API', () => {
  it('lists, filters, marks read, marks all read and handles missing records', async () => {
    const team = await setupTeam();
    // Two clients created by the manager give the admin two notifications.
    const clientId = await createClient(team.tokens.manager);
    await createClient(team.tokens.manager, 'Bluebird Cafe');
    const allAdmin = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(allAdmin.status).toBe(200);
    expect(allAdmin.body.data).toHaveLength(2);
    expect(allAdmin.body.meta).toMatchObject({ page: 1, total: 2 });
    const first = allAdmin.body.data[0];
    expect(first).toMatchObject({ isRead: false, readAt: null, entityAvailable: true });
    expect(first.targetPath).toMatch(/^\/clients\//);
    expect(JSON.stringify(first)).not.toContain('dedupeKey');

    const countBefore = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(countBefore.body.data.unreadCount).toBe(2);

    // Another user cannot read or mark this notification.
    expect(
      (
        await request(app)
          .patch(`/api/notifications/${first.id}/read`)
          .set('Authorization', `Bearer ${team.tokens.manager}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get('/api/notifications')
          .set('Authorization', `Bearer ${team.tokens.manager}`)
      ).body.data,
    ).toHaveLength(0);

    // Mark one as read (idempotent).
    const read = await request(app)
      .patch(`/api/notifications/${first.id}/read`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(read.status).toBe(200);
    expect(read.body.data.notification.isRead).toBe(true);
    expect(read.body.data.notification.readAt).not.toBeNull();
    const readAgain = await request(app)
      .patch(`/api/notifications/${first.id}/read`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(readAgain.status).toBe(200);
    expect(readAgain.body.data.notification.readAt).toBe(read.body.data.notification.readAt);

    const unread = await request(app)
      .get('/api/notifications?filter=unread')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(unread.body.data).toHaveLength(1);
    const readList = await request(app)
      .get('/api/notifications?filter=read')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(readList.body.data).toHaveLength(1);
    expect(readList.body.data[0].id).toBe(first.id);
    const unreadCount = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(unreadCount.body.data.unreadCount).toBe(1);

    // Mark all as read.
    const readAll = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(readAll.status).toBe(200);
    expect(readAll.body.data).toEqual({ updated: 1, unreadCount: 0 });
    const finalCount = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(finalCount.body.data.unreadCount).toBe(0);

    // Deleted related records are reported as unavailable without breaking the list.
    await prisma.client.delete({ where: { id: clientId } });
    const afterDelete = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(afterDelete.status).toBe(200);
    const orphan = (afterDelete.body.data as { entityAvailable: boolean; targetPath: string | null }[]).find(
      (item) => item.entityAvailable === false,
    );
    expect(orphan).toBeDefined();
    expect(orphan?.targetPath).toBeNull();

    // Bad ids and auth.
    expect(
      (
        await request(app)
          .patch('/api/notifications/not-a-uuid/read')
          .set('Authorization', `Bearer ${team.tokens.admin}`)
      ).status,
    ).toBe(400);
    expect((await request(app).get('/api/notifications')).status).toBe(401);
    expect((await request(app).get('/api/notifications/unread-count')).status).toBe(401);
  });

  it('includes dashboard notification and document data', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const projectId = await createProject(team.tokens.manager, clientId);
    await request(app)
      .put(`/api/projects/${projectId}/team`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ memberIds: [team.admin.id] });
    await uploadPdf(team.tokens.manager, { projectId, name: 'Dashboard doc' });

    const summary = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.unreadNotifications).toBeGreaterThan(0);
    expect(Array.isArray(summary.body.data.recentNotifications)).toBe(true);
    expect(summary.body.data.recentNotifications.length).toBeGreaterThan(0);
    expect(summary.body.data.recentDocuments).toHaveLength(1);
    expect(summary.body.data.recentDocuments[0].name).toBe('Dashboard doc');
  });
});

describe('Reminder processing', () => {
  it('creates follow-up, project and task reminders once without changing record status', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);

    // Follow-ups: one due soon, one overdue, one completed (ignored).
    const dueFollowUp = await request(app)
      .post('/api/follow-ups')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({
        title: 'Due follow-up',
        clientId,
        assignedToId: team.employee.id,
        scheduledAt: at({ hours: 3 }).toISOString(),
      });
    const overdueFollowUp = await request(app)
      .post('/api/follow-ups')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({
        title: 'Overdue follow-up',
        clientId,
        assignedToId: team.employee.id,
        scheduledAt: at({ hours: -2 }).toISOString(),
      });
    const completedFollowUp = await request(app)
      .post('/api/follow-ups')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({
        title: 'Completed follow-up',
        clientId,
        assignedToId: team.employee.id,
        scheduledAt: at({ hours: -2 }).toISOString(),
      });
    await request(app)
      .patch(`/api/follow-ups/${completedFollowUp.body.data.followUp.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ status: 'COMPLETED' });

    // Project deadline within 7 days, managed by employee.
    const projectId = await createProject(team.tokens.admin, clientId, {
      projectManagerId: team.employee.id,
      deadline: at({ days: 3 }).toISOString(),
    });

    // Tasks: one upcoming, one overdue, one completed (ignored).
    const upcomingTask = await createTask(team.tokens.admin, projectId, {
      title: 'Upcoming task',
      assignedToId: team.employee.id,
      dueDate: at({ days: 2 }).toISOString(),
    });
    const overdueTask = await createTask(team.tokens.admin, projectId, {
      title: 'Overdue task',
      assignedToId: team.employee.id,
      dueDate: at({ days: -1 }).toISOString(),
    });
    const completedTask = await createTask(team.tokens.admin, projectId, {
      title: 'Completed task',
      assignedToId: team.employee.id,
      dueDate: at({ days: -1 }).toISOString(),
    });
    await request(app)
      .patch(`/api/tasks/${completedTask}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'IN_PROGRESS' });
    await request(app)
      .patch(`/api/tasks/${completedTask}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'IN_REVIEW' });
    await request(app)
      .patch(`/api/tasks/${completedTask}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'COMPLETED' });

    const first = await runReminders();
    expect(first).toEqual({
      followUpsDue: 1,
      followUpsOverdue: 1,
      projectsUpcoming: 1,
      tasksUpcoming: 1,
      tasksOverdue: 1,
    });

    const reminders = await prisma.notification.findMany({
      where: { userId: team.employee.id, type: { in: ['FOLLOW_UP_DUE', 'FOLLOW_UP_OVERDUE', 'PROJECT_DEADLINE_APPROACHING', 'TASK_DEADLINE_APPROACHING', 'TASK_OVERDUE'] } },
    });
    expect(reminders.map((n) => n.type).sort()).toEqual(
      ['FOLLOW_UP_DUE', 'FOLLOW_UP_OVERDUE', 'PROJECT_DEADLINE_APPROACHING', 'TASK_DEADLINE_APPROACHING', 'TASK_OVERDUE'].sort(),
    );
    // Dedupe keys are set and unique per recipient.
    expect(reminders.every((n) => n.dedupeKey?.includes(team.employee.id))).toBe(true);
    expect(new Set(reminders.map((n) => n.dedupeKey)).size).toBe(5);
    expect(reminders.every((n) => n.isRead === false)).toBe(true);

    // Second run: no duplicates.
    const second = await runReminders();
    expect(second).toEqual({
      followUpsDue: 0,
      followUpsOverdue: 0,
      projectsUpcoming: 0,
      tasksUpcoming: 0,
      tasksOverdue: 0,
    });
    expect(
      await prisma.notification.count({
        where: { userId: team.employee.id, type: { in: ['FOLLOW_UP_DUE', 'FOLLOW_UP_OVERDUE', 'PROJECT_DEADLINE_APPROACHING', 'TASK_DEADLINE_APPROACHING', 'TASK_OVERDUE'] } },
      }),
    ).toBe(5);

    // Statuses were not changed by the reminder processor.
    expect((await prisma.followUp.findUniqueOrThrow({ where: { id: dueFollowUp.body.data.followUp.id } })).status).toBe('PENDING');
    expect((await prisma.followUp.findUniqueOrThrow({ where: { id: overdueFollowUp.body.data.followUp.id } })).status).toBe('PENDING');
    expect((await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).status).toBe('PLANNING');
    expect((await prisma.task.findUniqueOrThrow({ where: { id: upcomingTask } })).status).toBe('TODO');
    expect((await prisma.task.findUniqueOrThrow({ where: { id: overdueTask } })).status).toBe('TODO');

    // The employee can see reminders in the notification centre and navigate to the task.
    const list = await request(app)
      .get('/api/notifications?pageSize=50')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(list.status).toBe(200);
    const taskReminder = (list.body.data as { type: string; entityAvailable: boolean; targetPath: string }[]).find(
      (item) => item.type === 'TASK_OVERDUE',
    );
    expect(taskReminder).toMatchObject({
      entityAvailable: true,
      targetPath: `/tasks?task=${overdueTask}`,
    });
  });

  it('uses a fallback recipient when a project has no manager', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    await createProject(team.tokens.admin, clientId, { deadline: at({ days: 2 }).toISOString() });
    const result = await runReminders();
    expect(result.projectsUpcoming).toBe(2); // admin and manager
    const adminNotes = await prisma.notification.findMany({
      where: { userId: team.admin.id, type: 'PROJECT_DEADLINE_APPROACHING' },
    });
    expect(adminNotes).toHaveLength(1);
  });
});
