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

function clientPayload(overrides: Record<string, unknown> = {}) {
  return {
    companyName: 'Harbor Dental',
    contactName: 'Lina Park',
    email: 'lina@harbordental.example',
    phone: '+1 555 0110',
    industry: 'Healthcare',
    ...overrides,
  };
}

async function createClient(token: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/clients')
    .set('Authorization', `Bearer ${token}`)
    .send(clientPayload(overrides));
  expect(res.status).toBe(201);
  return res.body.data.client.id as string;
}

async function createEnquiry(token: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/enquiries')
    .set('Authorization', `Bearer ${token}`)
    .send({
      title: 'Website redesign enquiry',
      companyName: 'Northwind Studio',
      contactName: 'Dana Reed',
      email: 'dana@northwind.example',
      phone: '+1 555 0120',
      requestedService: 'Website redesign',
      source: 'WEBSITE',
      description: 'They need a new marketing site.',
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data.enquiry.id as string;
}

/** A date offset from today at a given local hour. */
function dayAt(offsetDays: number, hour = 12, minute = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function followUpPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Call about proposal',
    description: 'Follow up on the proposal sent last week.',
    priority: 'HIGH',
    scheduledAt: dayAt(3),
    nextAction: 'Ask for a decision date',
    ...overrides,
  };
}

async function createFollowUp(token: string, overrides: Record<string, unknown> = {}) {
  return request(app)
    .post('/api/follow-ups')
    .set('Authorization', `Bearer ${token}`)
    .send(followUpPayload(overrides));
}

async function assignClient(clientId: string, userId: string) {
  await prisma.clientAssignment.create({ data: { clientId, userId } });
}

describe('Follow-up creation', () => {
  it('lets a MANAGER create a follow-up linked to a client and assigned to an employee', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);

    const res = await createFollowUp(team.tokens.manager, {
      clientId,
      assignedToId: team.employee.id,
      priority: 'URGENT',
    });

    expect(res.status).toBe(201);
    const followUp = res.body.data.followUp;
    expect(followUp.id).toBeDefined();
    expect(followUp.title).toBe('Call about proposal');
    expect(followUp.status).toBe('PENDING');
    expect(followUp.priority).toBe('URGENT');
    expect(followUp.client.id).toBe(clientId);
    expect(followUp.client.companyName).toBe('Harbor Dental');
    expect(followUp.enquiry).toBeNull();
    expect(followUp.assignedTo.id).toBe(team.employee.id);
    expect(followUp.assignedTo.name).toBe('Eve Employee');
    expect(followUp.createdBy.id).toBe(team.manager.id);
    expect(followUp.completedAt).toBeNull();
    expect(followUp.nextAction).toBe('Ask for a decision date');
  });

  it('accepts an enquiry as the only linked record', async () => {
    const team = await setupTeam();
    const enquiryId = await createEnquiry(team.tokens.manager);

    const res = await createFollowUp(team.tokens.admin, { enquiryId });
    expect(res.status).toBe(201);
    expect(res.body.data.followUp.enquiry.id).toBe(enquiryId);
    expect(res.body.data.followUp.client).toBeNull();
    expect(res.body.data.followUp.status).toBe('PENDING');
    expect(res.body.data.followUp.priority).toBe('HIGH');
  });

  it('requires a client or an enquiry', async () => {
    const team = await setupTeam();
    const res = await createFollowUp(team.tokens.admin, {});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await prisma.followUp.count()).toBe(0);
  });

  it('has a database check constraint for the client-or-enquiry rule', async () => {
    const team = await setupTeam();
    await expect(
      prisma.followUp.create({
        data: {
          title: 'No target',
          scheduledAt: new Date(),
          createdById: team.admin.id,
        },
      }),
    ).rejects.toThrow();
  });

  it('validates input', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const send = (body: Record<string, unknown>) =>
      request(app).post('/api/follow-ups').set('Authorization', `Bearer ${team.tokens.admin}`).send(body);

    expect((await send(followUpPayload({ clientId, title: 'x' }))).status).toBe(400);
    expect((await send(followUpPayload({ clientId, priority: 'CRITICAL' }))).status).toBe(400);
    expect((await send(followUpPayload({ clientId, scheduledAt: 'not-a-date' }))).status).toBe(400);
    expect((await send(followUpPayload({ clientId: '00000000-0000-0000-0000-000000000000' }))).status).toBe(400);
    expect((await send(followUpPayload({ clientId, assignedToId: '00000000-0000-0000-0000-000000000000' }))).status).toBe(400);
    expect((await send(followUpPayload({ clientId, extra: true }))).status).toBe(400);

    const missingDate = followUpPayload({ clientId });
    delete (missingDate as Record<string, unknown>).scheduledAt;
    expect((await send(missingDate)).status).toBe(400);

    expect(await prisma.followUp.count()).toBe(0);
  });

  it('rejects an inactive assignee', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const inactive = await seedUser({ email: 'gone@example.com', isActive: false });

    const res = await createFollowUp(team.tokens.admin, { clientId, assignedToId: inactive.id });
    expect(res.status).toBe(400);
  });

  it('requires authentication', async () => {
    const res = await request(app).post('/api/follow-ups').send(followUpPayload());
    expect(res.status).toBe(401);
  });
});

describe('Employee follow-up creation and edit rules', () => {
  it('lets an EMPLOYEE create a follow-up for an assigned client, assigned to themselves', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);
    await assignClient(clientId, team.employee.id);

    const res = await createFollowUp(team.tokens.employee, { clientId, assignedToId: undefined });
    expect(res.status).toBe(201);
    expect(res.body.data.followUp.assignedTo.id).toBe(team.employee.id);
    expect(res.body.data.followUp.createdBy.id).toBe(team.employee.id);
  });

  it('lets an EMPLOYEE create a follow-up for an enquiry assigned to them', async () => {
    const team = await setupTeam();
    const enquiryId = await createEnquiry(team.tokens.manager, { assignedToId: team.employee.id });

    const res = await createFollowUp(team.tokens.employee, { enquiryId });
    expect(res.status).toBe(201);
    expect(res.body.data.followUp.assignedTo.id).toBe(team.employee.id);
  });

  it('blocks an EMPLOYEE from creating follow-ups for records not assigned to them', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);
    const enquiryId = await createEnquiry(team.tokens.manager, { assignedToId: team.other.id });

    const forClient = await createFollowUp(team.tokens.employee, { clientId });
    expect(forClient.status).toBe(403);

    const forEnquiry = await createFollowUp(team.tokens.employee, { enquiryId });
    expect(forEnquiry.status).toBe(403);

    expect(await prisma.followUp.count()).toBe(0);
  });

  it('blocks an EMPLOYEE from assigning a follow-up to another person', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);
    await assignClient(clientId, team.employee.id);

    const res = await createFollowUp(team.tokens.employee, { clientId, assignedToId: team.other.id });
    expect(res.status).toBe(403);
  });

  it('lets an assigned EMPLOYEE update only the next action, not other fields', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);
    const created = await createFollowUp(team.tokens.manager, {
      clientId,
      assignedToId: team.employee.id,
    });
    const id = created.body.data.followUp.id as string;

    const next = await request(app)
      .patch(`/api/follow-ups/${id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ nextAction: 'Send revised proposal' });
    expect(next.status).toBe(200);
    expect(next.body.data.followUp.nextAction).toBe('Send revised proposal');

    const title = await request(app)
      .patch(`/api/follow-ups/${id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ title: 'Employee changed the title' });
    expect(title.status).toBe(403);

    const reschedule = await request(app)
      .patch(`/api/follow-ups/${id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ scheduledAt: dayAt(5) });
    expect(reschedule.status).toBe(403);

    const other = await request(app)
      .patch(`/api/follow-ups/${id}`)
      .set('Authorization', `Bearer ${team.tokens.other}`)
      .send({ nextAction: 'Not mine' });
    expect(other.status).toBe(403);
  });
});

describe('Follow-up editing, rescheduling and assignment', () => {
  it('lets a MANAGER edit fields, reschedule, reassign and unassign', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);
    const created = await createFollowUp(team.tokens.manager, { clientId });
    const id = created.body.data.followUp.id as string;

    const newDate = dayAt(7, 15, 30);
    const res = await request(app)
      .patch(`/api/follow-ups/${id}`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({
        title: 'Rescheduled demo call',
        description: '',
        priority: 'LOW',
        scheduledAt: newDate,
        nextAction: 'Prepare demo',
        assignedToId: team.employee.id,
      });
    expect(res.status).toBe(200);
    expect(res.body.data.followUp.title).toBe('Rescheduled demo call');
    expect(res.body.data.followUp.description).toBeNull();
    expect(res.body.data.followUp.priority).toBe('LOW');
    expect(new Date(res.body.data.followUp.scheduledAt).toISOString()).toBe(newDate);
    expect(res.body.data.followUp.assignedTo.id).toBe(team.employee.id);

    const unassign = await request(app)
      .patch(`/api/follow-ups/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ assignedToId: null });
    expect(unassign.status).toBe(200);
    expect(unassign.body.data.followUp.assignedTo).toBeNull();
  });

  it('switches the linked client to an enquiry and refuses to remove both', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const enquiryId = await createEnquiry(team.tokens.admin);
    const created = await createFollowUp(team.tokens.admin, { clientId });
    const id = created.body.data.followUp.id as string;

    const swap = await request(app)
      .patch(`/api/follow-ups/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ clientId: null, enquiryId });
    expect(swap.status).toBe(200);
    expect(swap.body.data.followUp.client).toBeNull();
    expect(swap.body.data.followUp.enquiry.id).toBe(enquiryId);

    const none = await request(app)
      .patch(`/api/follow-ups/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ enquiryId: null });
    expect(none.status).toBe(400);
  });

  it('rejects empty updates, invalid ids and missing records', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const created = await createFollowUp(team.tokens.admin, { clientId });
    const id = created.body.data.followUp.id as string;

    expect(
      (await request(app).patch(`/api/follow-ups/${id}`).set('Authorization', `Bearer ${team.tokens.admin}`).send({}))
        .status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch('/api/follow-ups/not-a-uuid')
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ title: 'Bad id' })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch('/api/follow-ups/00000000-0000-0000-0000-000000000000')
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ title: 'Missing' })
      ).status,
    ).toBe(404);
  });
});

describe('Follow-up status transitions', () => {
  it('enforces the transition rules and keeps completedAt', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const created = await createFollowUp(team.tokens.admin, { clientId });
    const id = created.body.data.followUp.id as string;
    const patch = (status: string) =>
      request(app)
        .patch(`/api/follow-ups/${id}/status`)
        .set('Authorization', `Bearer ${team.tokens.admin}`)
        .send({ status });

    expect((await patch('IN_PROGRESS')).status).toBe(200);
    const back = await patch('PENDING');
    expect(back.status).toBe(400);
    expect(back.body.error.code).toBe('INVALID_TRANSITION');

    const same = await patch('IN_PROGRESS');
    expect(same.status).toBe(200);

    const completed = await patch('COMPLETED');
    expect(completed.status).toBe(200);
    expect(completed.body.data.followUp.completedAt).not.toBeNull();

    const reopen = await patch('IN_PROGRESS');
    expect(reopen.status).toBe(400);

    // Completed follow-ups cannot be edited.
    const edit = await request(app)
      .patch(`/api/follow-ups/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ title: 'Edit completed follow-up' });
    expect(edit.status).toBe(409);

    const bogus = await patch('DONE');
    expect(bogus.status).toBe(400);
    expect(bogus.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('allows PENDING -> COMPLETED directly and PENDING -> CANCELLED, then blocks changes', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);

    const a = await createFollowUp(team.tokens.admin, { clientId });
    const done = await request(app)
      .patch(`/api/follow-ups/${a.body.data.followUp.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'COMPLETED' });
    expect(done.status).toBe(200);
    expect(done.body.data.followUp.completedAt).not.toBeNull();

    const b = await createFollowUp(team.tokens.admin, { clientId });
    const idB = b.body.data.followUp.id as string;
    const cancelled = await request(app)
      .patch(`/api/follow-ups/${idB}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'CANCELLED' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.followUp.completedAt).toBeNull();

    const revive = await request(app)
      .patch(`/api/follow-ups/${idB}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'PENDING' });
    expect(revive.status).toBe(400);
  });

  it('lets an assigned EMPLOYEE complete a follow-up but not someone else’s', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);
    const created = await createFollowUp(team.tokens.manager, {
      clientId,
      assignedToId: team.employee.id,
    });
    const id = created.body.data.followUp.id as string;

    const other = await request(app)
      .patch(`/api/follow-ups/${id}/status`)
      .set('Authorization', `Bearer ${team.tokens.other}`)
      .send({ status: 'IN_PROGRESS' });
    expect(other.status).toBe(403);

    const ok = await request(app)
      .patch(`/api/follow-ups/${id}/status`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ status: 'COMPLETED' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.followUp.completedAt).not.toBeNull();
  });
});

describe('Follow-up directory: scopes, filters, search and role visibility', () => {
  it('filters by priority, status, assignee, client, enquiry, search and sorts', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const otherClientId = await createClient(team.tokens.admin, {
      companyName: 'Northwind Studio',
      email: 'dana@northwind.example',
    });
    const enquiryId = await createEnquiry(team.tokens.admin);

    await createFollowUp(team.tokens.admin, {
      title: 'Alpha urgent call',
      clientId,
      priority: 'URGENT',
      assignedToId: team.employee.id,
      scheduledAt: dayAt(5),
    });
    await createFollowUp(team.tokens.admin, {
      title: 'Beta low email',
      clientId: otherClientId,
      priority: 'LOW',
      scheduledAt: dayAt(2),
    });
    const completed = await createFollowUp(team.tokens.admin, {
      title: 'Gamma enquiry visit',
      enquiryId,
      priority: 'MEDIUM',
      scheduledAt: dayAt(4),
    });
    await request(app)
      .patch(`/api/follow-ups/${completed.body.data.followUp.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'COMPLETED' });

    const get = (qs: string, token = team.tokens.admin) =>
      request(app).get(`/api/follow-ups?${qs}`).set('Authorization', `Bearer ${token}`);

    const all = await get('');
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(3);
    expect(all.body.meta.total).toBe(3);

    const urgent = await get('priority=URGENT');
    expect(urgent.body.data).toHaveLength(1);
    expect(urgent.body.data[0].title).toBe('Alpha urgent call');

    const pending = await get('status=PENDING');
    expect(pending.body.data).toHaveLength(2);

    const byAssignee = await get(`assignedToId=${team.employee.id}`);
    expect(byAssignee.body.data).toHaveLength(1);

    const unassigned = await get('assignedToId=unassigned');
    expect(unassigned.body.data).toHaveLength(2);

    const byClient = await get(`clientId=${clientId}`);
    expect(byClient.body.data).toHaveLength(1);

    const byEnquiry = await get(`enquiryId=${enquiryId}`);
    expect(byEnquiry.body.data).toHaveLength(1);

    const search = await get('search=beta');
    expect(search.body.data).toHaveLength(1);
    expect(search.body.data[0].title).toBe('Beta low email');

    const searchClient = await get('search=northwind');
    expect(searchClient.body.data).toHaveLength(1);

    const byPriorityAsc = await get('sortBy=priority&sortOrder=asc');
    expect(byPriorityAsc.body.data.map((f: { priority: string }) => f.priority)).toEqual([
      'LOW',
      'MEDIUM',
      'URGENT',
    ]);

    const byDateAsc = await get('sortBy=scheduledAt&sortOrder=asc');
    expect(byDateAsc.body.data[0].title).toBe('Beta low email');

    const paged = await get('page=1&pageSize=2');
    expect(paged.body.data).toHaveLength(2);
    expect(paged.body.meta).toMatchObject({ total: 3, totalPages: 2 });

    const range = await get(
      `dateFrom=${encodeURIComponent(dayAt(3, 0))}&dateTo=${encodeURIComponent(dayAt(5, 23, 59))}`,
    );
    expect(range.body.data.map((f: { title: string }) => f.title).sort()).toEqual([
      'Alpha urgent call',
      'Gamma enquiry visit',
    ]);

    expect((await get('priority=CRITICAL')).status).toBe(400);
    expect((await get('scope=someday')).status).toBe(400);
  });

  it('separates today, upcoming, overdue and completed scopes', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);

    const overdueDate = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    await createFollowUp(team.tokens.admin, { title: 'Overdue task', clientId, scheduledAt: overdueDate });
    await createFollowUp(team.tokens.admin, { title: 'Today task', clientId, scheduledAt: dayAt(0, 23, 59) });
    await createFollowUp(team.tokens.admin, { title: 'Future task', clientId, scheduledAt: dayAt(4) });
    const done = await createFollowUp(team.tokens.admin, { title: 'Done task', clientId, scheduledAt: dayAt(4) });
    await request(app)
      .patch(`/api/follow-ups/${done.body.data.followUp.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'COMPLETED' });
    await createFollowUp(team.tokens.admin, { title: 'Cancelled task', clientId, scheduledAt: dayAt(4) });
    const cancelled = await request(app)
      .get('/api/follow-ups?search=cancelled')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    await request(app)
      .patch(`/api/follow-ups/${cancelled.body.data[0].id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'CANCELLED' });

    const get = (qs: string) =>
      request(app).get(`/api/follow-ups?${qs}`).set('Authorization', `Bearer ${team.tokens.admin}`);

    const overdue = await get('scope=overdue');
    expect(overdue.body.data.map((f: { title: string }) => f.title)).toEqual(['Overdue task']);
    // Overdue follow-ups keep their status: nothing is changed automatically.
    expect(overdue.body.data[0].status).toBe('PENDING');

    const today = await get('scope=today');
    expect(today.body.data.map((f: { title: string }) => f.title)).toContain('Today task');

    const upcoming = await get('scope=upcoming');
    expect(upcoming.body.data.map((f: { title: string }) => f.title)).toEqual(['Future task']);

    const completed = await get('scope=completed');
    expect(completed.body.data.map((f: { title: string }) => f.title)).toEqual(['Done task']);
  });

  it('limits an EMPLOYEE to assigned follow-ups and follow-ups of their records', async () => {
    const team = await setupTeam();
    const clientX = await createClient(team.tokens.manager, { companyName: 'Client X', email: 'x@example.com' });
    const clientY = await createClient(team.tokens.manager, { companyName: 'Client Y', email: 'y@example.com' });
    await assignClient(clientY, team.employee.id);
    const enquiry = await createEnquiry(team.tokens.manager, { assignedToId: team.employee.id });

    const assignedToMe = await createFollowUp(team.tokens.manager, {
      title: 'Mine on Client X',
      clientId: clientX,
      assignedToId: team.employee.id,
    });
    const onMyClient = await createFollowUp(team.tokens.manager, {
      title: 'On my client Y',
      clientId: clientY,
      assignedToId: team.other.id,
    });
    const hidden = await createFollowUp(team.tokens.manager, {
      title: 'Hidden on Client X',
      clientId: clientX,
      assignedToId: team.other.id,
    });
    const onMyEnquiry = await createFollowUp(team.tokens.manager, {
      title: 'On my enquiry',
      enquiryId: enquiry,
      assignedToId: team.other.id,
    });

    const list = await request(app)
      .get('/api/follow-ups')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(list.status).toBe(200);
    expect(list.body.data.map((f: { title: string }) => f.title).sort()).toEqual([
      'Mine on Client X',
      'On my client Y',
      'On my enquiry',
    ]);

    const adminList = await request(app)
      .get('/api/follow-ups')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(adminList.body.data).toHaveLength(4);

    const hiddenId = hidden.body.data.followUp.id as string;
    const getHidden = await request(app)
      .get(`/api/follow-ups/${hiddenId}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(getHidden.status).toBe(403);

    const statusHidden = await request(app)
      .patch(`/api/follow-ups/${hiddenId}/status`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ status: 'COMPLETED' });
    expect(statusHidden.status).toBe(403);

    // Visible because the client is assigned, but only the assignee may change its status.
    const notMine = await request(app)
      .patch(`/api/follow-ups/${onMyClient.body.data.followUp.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ status: 'COMPLETED' });
    expect(notMine.status).toBe(403);

    const mine = await request(app)
      .get(`/api/follow-ups/${assignedToMe.body.data.followUp.id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(mine.status).toBe(200);

    const onEnquiry = await request(app)
      .get(`/api/follow-ups/${onMyEnquiry.body.data.followUp.id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(onEnquiry.status).toBe(200);
  });

  it('returns a role-aware summary with due today, upcoming, overdue and completed counts', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    await assignClient(clientId, team.employee.id);

    // More than a day ago, so it is never counted as "due today".
    const overdueDate = new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString();
    await createFollowUp(team.tokens.admin, {
      title: 'Overdue',
      clientId,
      scheduledAt: overdueDate,
      assignedToId: team.employee.id,
    });
    await createFollowUp(team.tokens.admin, {
      title: 'Today',
      clientId,
      scheduledAt: dayAt(0, 23, 59),
      assignedToId: team.employee.id,
    });
    await createFollowUp(team.tokens.admin, { title: 'Upcoming', clientId, scheduledAt: dayAt(3) });
    const completed = await createFollowUp(team.tokens.admin, {
      title: 'Done',
      clientId,
      scheduledAt: dayAt(-1),
    });
    await request(app)
      .patch(`/api/follow-ups/${completed.body.data.followUp.id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'COMPLETED' });

    const admin = await request(app)
      .get('/api/follow-ups/summary')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(admin.status).toBe(200);
    expect(admin.body.data).toMatchObject({
      total: 4,
      pending: 3,
      completed: 1,
      cancelled: 0,
      overdue: 1,
      upcoming: 1,
      dueToday: 1,
    });
    expect(admin.body.data.assignedToMe).toBe(0);

    const employee = await request(app)
      .get('/api/follow-ups/summary')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(employee.status).toBe(200);
    expect(employee.body.data).toMatchObject({
      total: 4,
      overdue: 1,
      upcoming: 1,
      dueToday: 1,
      completed: 1,
      assignedToMe: 2,
    });

    const unauth = await request(app).get('/api/follow-ups/summary');
    expect(unauth.status).toBe(401);
  });
});
