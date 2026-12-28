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

describe('Client assignments', () => {
  it('lets a MANAGER assign a client to an employee and the employee then sees it', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);

    // Before assignment the employee has no access.
    const before = await request(app)
      .get(`/api/clients/${clientId}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(before.status).toBe(403);

    const put = await request(app)
      .put(`/api/clients/${clientId}/assignments`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({ userIds: [team.employee.id] });
    expect(put.status).toBe(200);
    expect(put.body.data.assignments).toHaveLength(1);
    expect(put.body.data.assignments[0].userId).toBe(team.employee.id);
    expect(put.body.data.assignments[0].user.name).toBe('Eve Employee');
    expect(put.body.data.assignments[0].assignedBy.id).toBe(team.manager.id);

    const list = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].id).toBe(clientId);

    const detail = await request(app)
      .get(`/api/clients/${clientId}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.client.assignments).toHaveLength(1);

    // The other employee still cannot see it.
    const otherList = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.other}`);
    expect(otherList.body.data).toHaveLength(0);
    const otherDetail = await request(app)
      .get(`/api/clients/${clientId}`)
      .set('Authorization', `Bearer ${team.tokens.other}`);
    expect(otherDetail.status).toBe(403);

    const assignments = await request(app)
      .get(`/api/clients/${clientId}/assignments`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(assignments.status).toBe(200);
    expect(assignments.body.data.assignments).toHaveLength(1);
  });

  it('replaces assignments, is idempotent and handles duplicates and removal', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const put = (userIds: string[], token = team.tokens.admin) =>
      request(app)
        .put(`/api/clients/${clientId}/assignments`)
        .set('Authorization', `Bearer ${token}`)
        .send({ userIds });

    // Duplicate ids in the body become one assignment.
    const first = await put([team.employee.id, team.employee.id]);
    expect(first.status).toBe(200);
    expect(first.body.data.assignments).toHaveLength(1);

    // Sending the same set again is harmless.
    const again = await put([team.employee.id]);
    expect(again.status).toBe(200);
    expect(again.body.data.assignments).toHaveLength(1);
    expect(await prisma.clientAssignment.count()).toBe(1);

    // Replace with another employee.
    const replaced = await put([team.other.id], team.tokens.manager);
    expect(replaced.status).toBe(200);
    expect(replaced.body.data.assignments.map((a: { userId: string }) => a.userId)).toEqual([team.other.id]);

    const eveList = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(eveList.body.data).toHaveLength(0);
    const omarList = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.other}`);
    expect(omarList.body.data).toHaveLength(1);

    // Empty list removes everyone.
    const cleared = await put([]);
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.assignments).toHaveLength(0);
    expect(await prisma.clientAssignment.count()).toBe(0);
  });

  it('allows both ADMIN and MANAGER to assign, but not EMPLOYEE', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);

    const adminPut = await request(app)
      .put(`/api/clients/${clientId}/assignments`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ userIds: [team.employee.id] });
    expect(adminPut.status).toBe(200);

    const employeePut = await request(app)
      .put(`/api/clients/${clientId}/assignments`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ userIds: [] });
    expect(employeePut.status).toBe(403);

    const managerPut = await request(app)
      .put(`/api/clients/${clientId}/assignments`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({ userIds: [team.employee.id, team.other.id] });
    expect(managerPut.status).toBe(200);
    expect(managerPut.body.data.assignments).toHaveLength(2);
  });

  it('validates the assignment request', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const inactive = await seedUser({ email: 'gone@example.com', isActive: false });

    const put = (body: Record<string, unknown>, id = clientId) =>
      request(app)
        .put(`/api/clients/${id}/assignments`)
        .set('Authorization', `Bearer ${team.tokens.admin}`)
        .send(body);

    const unknown = await put({ userIds: ['00000000-0000-0000-0000-000000000000'] });
    expect(unknown.status).toBe(400);

    const inactiveUser = await put({ userIds: [inactive.id] });
    expect(inactiveUser.status).toBe(400);

    const badId = await put({ userIds: ['not-a-uuid'] });
    expect(badId.status).toBe(400);

    const badShape = await put({ userIds: 'not-an-array' });
    expect(badShape.status).toBe(400);

    const extra = await put({ userIds: [], role: 'ADMIN' });
    expect(extra.status).toBe(400);

    const missingClient = await put({ userIds: [] }, '00000000-0000-0000-0000-000000000000');
    expect(missingClient.status).toBe(404);

    const missingAssignments = await request(app)
      .get('/api/clients/00000000-0000-0000-0000-000000000000/assignments')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(missingAssignments.status).toBe(404);

    const unauth = await request(app).put(`/api/clients/${clientId}/assignments`).send({ userIds: [] });
    expect(unauth.status).toBe(401);
  });

  it('scopes the client directory, industry filter and dashboard for EMPLOYEE', async () => {
    const team = await setupTeam();
    const assigned = await createClient(team.tokens.admin, {
      companyName: 'Assigned Co',
      email: 'assigned@example.com',
      industry: 'Healthcare',
    });
    await createClient(team.tokens.admin, {
      companyName: 'Hidden Co',
      email: 'hidden@example.com',
      industry: 'Retail',
    });

    await request(app)
      .put(`/api/clients/${assigned}/assignments`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({ userIds: [team.employee.id] });

    const list = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].companyName).toBe('Assigned Co');
    expect(list.body.meta.total).toBe(1);

    const search = await request(app)
      .get('/api/clients?search=hidden')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(search.body.data).toHaveLength(0);

    const industries = await request(app)
      .get('/api/clients/industries')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(industries.body.data.industries).toEqual(['Healthcare']);

    const adminList = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(adminList.body.data).toHaveLength(2);

    const managerList = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.manager}`);
    expect(managerList.body.data).toHaveLength(2);

    const dashboard = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.totalClients).toBe(1);
    expect(dashboard.body.data.activeClients).toBe(1);
    expect(dashboard.body.data.scope).toBe('assigned');
  });
});
