import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/prisma.js';
import { app, login, resetDb, seedUser } from './helpers.js';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

async function tokenFor(role: 'ADMIN' | 'MANAGER' | 'EMPLOYEE') {
  const email = `${role.toLowerCase()}@example.com`;
  await seedUser({ email, role });
  const { accessToken } = await login(email);
  return accessToken!;
}

function clientPayload(overrides: Record<string, unknown> = {}) {
  return {
    companyName: 'Northwind Studio',
    contactName: 'Dana Reed',
    email: 'dana@northwind.example',
    phone: '+1 555 0100',
    website: 'northwind.example',
    industry: 'Design',
    location: 'Austin, TX',
    address: '12 Oak Street, Austin, TX',
    serviceRequirements: 'Brand refresh and website',
    description: 'Referred by an existing client.',
    ...overrides,
  };
}

describe('Client creation', () => {
  it('lets a MANAGER create a client with normalised website and default ACTIVE status', async () => {
    const token = await tokenFor('MANAGER');
    const res = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${token}`)
      .send(clientPayload());

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const client = res.body.data.client;
    expect(client.id).toBeDefined();
    expect(client.companyName).toBe('Northwind Studio');
    expect(client.website).toBe('https://northwind.example');
    expect(client.status).toBe('ACTIVE');
    expect(client.archivedAt).toBeNull();
    expect(client.createdAt).toBeDefined();
  });

  it('rejects a duplicate company name, ignoring case and extra spaces', async () => {
    const token = await tokenFor('ADMIN');
    const first = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${token}`)
      .send(clientPayload());
    expect(first.status).toBe(201);

    const dup = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${token}`)
      .send(clientPayload({ companyName: '  northwind   STUDIO ', email: 'other@example.com' }));
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CONFLICT');

    expect(await prisma.client.count()).toBe(1);
  });

  it('has a database unique constraint on the normalised company name', async () => {
    await prisma.client.create({
      data: {
        companyName: 'Unique Co',
        companyNameNormalized: 'unique co',
        contactName: 'A B',
        email: 'a@unique.example',
        phone: '+1 555 0101',
      },
    });
    await expect(
      prisma.client.create({
        data: {
          companyName: 'UNIQUE CO',
          companyNameNormalized: 'unique co',
          contactName: 'C D',
          email: 'c@unique.example',
          phone: '+1 555 0102',
        },
      }),
    ).rejects.toThrow();
  });

  it('validates input', async () => {
    const token = await tokenFor('ADMIN');
    const send = (body: Record<string, unknown>) =>
      request(app).post('/api/clients').set('Authorization', `Bearer ${token}`).send(body);

    expect((await send(clientPayload({ email: 'not-an-email' }))).status).toBe(400);
    expect((await send(clientPayload({ phone: '12' }))).status).toBe(400);
    expect((await send(clientPayload({ companyName: 'A' }))).status).toBe(400);
    expect((await send(clientPayload({ website: 'http://not a url' }))).status).toBe(400);
    expect((await send(clientPayload({ status: 'ARCHIVED' }))).status).toBe(400);
    expect((await send(clientPayload({ unknownField: 'x' }))).status).toBe(400);

    const missing = await send({
      companyName: 'No Contact Co',
      email: 'x@example.com',
      phone: '+1 555 0103',
    });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(missing.body.error.details)).toBe(true);

    expect(await prisma.client.count()).toBe(0);
  });

  it('requires authentication', async () => {
    const res = await request(app).post('/api/clients').send(clientPayload());
    expect(res.status).toBe(401);
  });
});

describe('Client directory: search, filter, sort, pagination', () => {
  async function seedClients(token: string) {
    const rows = [
      { companyName: 'Alpha Builders', industry: 'Construction', status: 'ACTIVE', contactName: 'Ava Stone' },
      { companyName: 'Beta Cloud', industry: 'Software', status: 'INACTIVE', contactName: 'Ben Lake' },
      { companyName: 'Gamma Foods', industry: 'Retail', status: 'ACTIVE', contactName: 'Gina Moss' },
      { companyName: 'Delta Cloud', industry: 'Software', status: 'ACTIVE', contactName: 'Dan Reed' },
    ];
    for (const row of rows) {
      const res = await request(app)
        .post('/api/clients')
        .set('Authorization', `Bearer ${token}`)
        .send(clientPayload({ ...row, email: `${row.contactName.split(' ')[0]!.toLowerCase()}@example.com` }));
      expect(res.status).toBe(201);
    }
  }

  it('returns paginated results', async () => {
    const token = await tokenFor('ADMIN');
    await seedClients(token);

    const res = await request(app)
      .get('/api/clients?page=1&pageSize=2&sortBy=name&sortOrder=asc')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta).toMatchObject({ page: 1, pageSize: 2, total: 4, totalPages: 2 });
    expect(res.body.data[0].companyName).toBe('Alpha Builders');
    expect(res.body.data[1].companyName).toBe('Beta Cloud');

    const page2 = await request(app)
      .get('/api/clients?page=2&pageSize=2&sortBy=name&sortOrder=asc')
      .set('Authorization', `Bearer ${token}`);
    expect(page2.body.data.map((c: { companyName: string }) => c.companyName)).toEqual([
      'Delta Cloud',
      'Gamma Foods',
    ]);
  });

  it('sorts by creation date', async () => {
    const token = await tokenFor('ADMIN');
    await seedClients(token);

    const res = await request(app)
      .get('/api/clients?sortBy=createdAt&sortOrder=desc')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(4);
    const dates = res.body.data.map((c: { createdAt: string }) => new Date(c.createdAt).getTime());
    const sorted = [...dates].sort((a, b) => b - a);
    expect(dates).toEqual(sorted);
  });

  it('filters by industry and status and searches text', async () => {
    const token = await tokenFor('ADMIN');
    await seedClients(token);
    const get = (qs: string) =>
      request(app).get(`/api/clients?${qs}`).set('Authorization', `Bearer ${token}`);

    const software = await get('industry=software');
    expect(software.status).toBe(200);
    expect(software.body.data).toHaveLength(2);

    const inactive = await get('status=INACTIVE');
    expect(inactive.body.data).toHaveLength(1);
    expect(inactive.body.data[0].companyName).toBe('Beta Cloud');

    const search = await get('search=cloud');
    expect(search.body.data).toHaveLength(2);

    const contact = await get('search=gina');
    expect(contact.body.data).toHaveLength(1);
    expect(contact.body.data[0].companyName).toBe('Gamma Foods');

    const combined = await get('industry=Software&status=ACTIVE');
    expect(combined.body.data).toHaveLength(1);
    expect(combined.body.data[0].companyName).toBe('Delta Cloud');

    expect((await get('sortBy=unknown')).status).toBe(400);
  });

  it('lists distinct industries', async () => {
    const token = await tokenFor(' ADMIN'.trim());
    await seedClients(token);
    const res = await request(app)
      .get('/api/clients/industries')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.industries).toEqual(['Construction', 'Retail', 'Software']);
  });
});

describe('Client editing', () => {
  it('edits fields, clears optional fields and re-checks duplicates', async () => {
    const token = await tokenFor('MANAGER');
    const created = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${token}`)
      .send(clientPayload());
    const id = created.body.data.client.id as string;

    await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${token}`)
      .send(clientPayload({ companyName: 'Other Company', email: 'other@example.com' }));

    const res = await request(app)
      .patch(`/api/clients/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ contactName: 'Dana R. Reed', location: '', description: null, status: 'INACTIVE' });
    expect(res.status).toBe(200);
    expect(res.body.data.client.contactName).toBe('Dana R. Reed');
    expect(res.body.data.client.location).toBeNull();
    expect(res.body.data.client.description).toBeNull();
    expect(res.body.data.client.status).toBe('INACTIVE');

    const conflict = await request(app)
      .patch(`/api/clients/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ companyName: 'other company' });
    expect(conflict.status).toBe(409);

    const empty = await request(app)
      .patch(`/api/clients/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(empty.status).toBe(400);

    const badId = await request(app)
      .patch('/api/clients/not-a-uuid')
      .set('Authorization', `Bearer ${token}`)
      .send({ contactName: 'X Y' });
    expect(badId.status).toBe(400);

    const missing = await request(app)
      .patch('/api/clients/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${token}`)
      .send({ contactName: 'X Y' });
    expect(missing.status).toBe(404);
  });

  it('shows client details with the converted enquiry link', async () => {
    const token = await tokenFor('ADMIN');
    const created = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${token}`)
      .send(clientPayload());
    const id = created.body.data.client.id as string;

    const res = await request(app)
      .get(`/api/clients/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.client.companyName).toBe('Northwind Studio');
    expect(res.body.data.client.convertedEnquiry).toBeNull();

    const missing = await request(app)
      .get('/api/clients/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${token}`);
    expect(missing.status).toBe(404);
  });
});

describe('Client archive and restore', () => {
  it('lets an ADMIN archive and restore a client', async () => {
    const token = await tokenFor('ADMIN');
    const created = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${token}`)
      .send(clientPayload());
    const id = created.body.data.client.id as string;

    const archived = await request(app)
      .patch(`/api/clients/${id}/archive`)
      .set('Authorization', `Bearer ${token}`);
    expect(archived.status).toBe(200);
    expect(archived.body.data.client.status).toBe('ARCHIVED');
    expect(archived.body.data.client.archivedAt).not.toBeNull();

    // Hidden from the default list.
    const defaultList = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${token}`);
    expect(defaultList.body.data).toHaveLength(0);

    // Visible with includeArchived or status=ARCHIVED.
    const withArchived = await request(app)
      .get('/api/clients?includeArchived=true')
      .set('Authorization', `Bearer ${token}`);
    expect(withArchived.body.data).toHaveLength(1);

    const onlyArchived = await request(app)
      .get('/api/clients?status=ARCHIVED')
      .set('Authorization', `Bearer ${token}`);
    expect(onlyArchived.body.data).toHaveLength(1);

    // Cannot change status directly while archived.
    const direct = await request(app)
      .patch(`/api/clients/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'ACTIVE' });
    expect(direct.status).toBe(409);

    const restored = await request(app)
      .patch(`/api/clients/${id}/restore`)
      .set('Authorization', `Bearer ${token}`);
    expect(restored.status).toBe(200);
    expect(restored.body.data.client.status).toBe('ACTIVE');
    expect(restored.body.data.client.archivedAt).toBeNull();

    const listAfter = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${token}`);
    expect(listAfter.body.data).toHaveLength(1);
  });

  it('rejects archive and restore for non-admin roles', async () => {
    const adminToken = await tokenFor('ADMIN');
    const created = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(clientPayload());
    const id = created.body.data.client.id as string;

    const managerToken = await tokenFor('MANAGER');
    const employeeToken = await tokenFor('EMPLOYEE');

    for (const token of [managerToken, employeeToken]) {
      const archive = await request(app)
        .patch(`/api/clients/${id}/archive`)
        .set('Authorization', `Bearer ${token}`);
      expect(archive.status).toBe(403);
    }

    await request(app).patch(`/api/clients/${id}/archive`).set('Authorization', `Bearer ${adminToken}`);
    for (const token of [managerToken, employeeToken]) {
      const restore = await request(app)
        .patch(`/api/clients/${id}/restore`)
        .set('Authorization', `Bearer ${token}`);
      expect(restore.status).toBe(403);
    }
  });
});

describe('Client role permissions', () => {
  it('lets an EMPLOYEE read assigned clients but not create or edit them', async () => {
    const adminToken = await tokenFor('ADMIN');
    const created = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(clientPayload());
    const id = created.body.data.client.id as string;

    const employeeToken = await tokenFor('EMPLOYEE');
    const employee = await prisma.user.findUniqueOrThrow({ where: { email: 'employee@example.com' } });

    // Phase 3: an employee does not see a client that is not assigned to them.
    const hiddenList = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(hiddenList.status).toBe(200);
    expect(hiddenList.body.data).toHaveLength(0);
    const hiddenDetail = await request(app)
      .get(`/api/clients/${id}`)
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(hiddenDetail.status).toBe(403);

    // After assignment the client is visible to the employee.
    await prisma.clientAssignment.create({ data: { clientId: id, userId: employee.id } });

    const list = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);

    const detail = await request(app)
      .get(`/api/clients/${id}`)
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(detail.status).toBe(200);

    const create = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send(clientPayload({ companyName: 'Blocked Co' }));
    expect(create.status).toBe(403);

    const edit = await request(app)
      .patch(`/api/clients/${id}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ contactName: 'Nope Nope' });
    expect(edit.status).toBe(403);
  });
});
