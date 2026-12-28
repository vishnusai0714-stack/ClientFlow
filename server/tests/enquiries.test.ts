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

function enquiryPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: 'New website and booking system',
    companyName: 'Harbor Dental',
    contactName: 'Dr. Lina Park',
    email: 'lina@harbordental.example',
    phone: '+1 555 0110',
    requestedService: 'Website redesign',
    source: 'WEBSITE',
    description: 'They need a new site with an online booking flow.',
    estimatedBudget: '12500.50',
    expectedTimeline: '6 weeks',
    internalNotes: 'Warm lead from the website form.',
    ...overrides,
  };
}

async function createEnquiry(token: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/enquiries')
    .set('Authorization', `Bearer ${token}`)
    .send(enquiryPayload(overrides));
  return res;
}

async function moveToStatus(token: string, id: string, steps: string[]) {
  for (const status of steps) {
    const res = await request(app)
      .patch(`/api/enquiries/${id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status });
    expect(res.status).toBe(200);
  }
}

describe('Enquiry creation', () => {
  it('lets a MANAGER create an enquiry with all fields and an assignee', async () => {
    const team = await setupTeam();
    const res = await createEnquiry(team.tokens.manager, {
      assignedToId: team.employee.id,
      receivedAt: '2026-12-01T10:00:00.000Z',
    });

    expect(res.status).toBe(201);
    const enquiry = res.body.data.enquiry;
    expect(enquiry.id).toBeDefined();
    expect(enquiry.status).toBe('NEW');
    expect(enquiry.source).toBe('WEBSITE');
    expect(Number(enquiry.estimatedBudget)).toBe(12500.5);
    expect(enquiry.expectedTimeline).toBe('6 weeks');
    expect(enquiry.assignedTo.id).toBe(team.employee.id);
    expect(enquiry.assignedTo.name).toBe('Eve Employee');
    expect(enquiry.receivedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(enquiry.convertedAt).toBeNull();
    expect(enquiry.convertedClientId).toBeNull();
  });

  it('defaults receivedAt to now and source to OTHER', async () => {
    const team = await setupTeam();
    const before = Date.now();
    const res = await createEnquiry(team.tokens.admin, { source: undefined, estimatedBudget: undefined });
    expect(res.status).toBe(201);
    expect(res.body.data.enquiry.source).toBe('OTHER');
    expect(res.body.data.enquiry.estimatedBudget).toBeNull();
    expect(new Date(res.body.data.enquiry.receivedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it('rejects invalid input', async () => {
    const team = await setupTeam();
    const send = (body: Record<string, unknown>) =>
      request(app).post('/api/enquiries').set('Authorization', `Bearer ${team.tokens.admin}`).send(body);

    expect((await send(enquiryPayload({ title: 'x' }))).status).toBe(400);
    expect((await send(enquiryPayload({ email: 'bad' }))).status).toBe(400);
    expect((await send(enquiryPayload({ source: 'CARRIER_PIGEON' }))).status).toBe(400);
    expect((await send(enquiryPayload({ estimatedBudget: '-50' }))).status).toBe(400);
    expect((await send(enquiryPayload({ estimatedBudget: '12.345' }))).status).toBe(400);
    expect((await send(enquiryPayload({ assignedToId: 'not-a-uuid' }))).status).toBe(400);
    expect((await send(enquiryPayload({ extra: true }))).status).toBe(400);
    expect((await send(enquiryPayload({ status: 'QUALIFIED' }))).status).toBe(400);

    const { phone: _phone, ...missingPhone } = enquiryPayload();
    expect((await send(missingPhone)).status).toBe(400);

    expect(await prisma.enquiry.count()).toBe(0);
  });

  it('rejects an unknown or inactive assignee', async () => {
    const team = await setupTeam();
    const inactive = await seedUser({ email: 'inactive@example.com', isActive: false });

    const unknown = await createEnquiry(team.tokens.admin, {
      assignedToId: '00000000-0000-0000-0000-000000000000',
    });
    expect(unknown.status).toBe(400);

    const disabled = await createEnquiry(team.tokens.admin, { assignedToId: inactive.id });
    expect(disabled.status).toBe(400);
  });

  it('denies EMPLOYEE the ability to create enquiries', async () => {
    const team = await setupTeam();
    const res = await createEnquiry(team.tokens.employee);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('requires authentication', async () => {
    const res = await request(app).post('/api/enquiries').send(enquiryPayload());
    expect(res.status).toBe(401);
  });
});

describe('Enquiry directory', () => {
  it('scopes the list for EMPLOYEE to assigned enquiries only', async () => {
    const team = await setupTeam();
    await createEnquiry(team.tokens.manager, { title: 'Assigned to Eve', assignedToId: team.employee.id });
    await createEnquiry(team.tokens.manager, { title: 'Assigned to Omar', assignedToId: team.other.id });
    await createEnquiry(team.tokens.manager, { title: 'Unassigned lead' });

    const all = await request(app)
      .get('/api/enquiries')
      .set('Authorization', `Bearer ${team.tokens.manager}`);
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(3);

    const eve = await request(app)
      .get('/api/enquiries')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(eve.status).toBe(200);
    expect(eve.body.data).toHaveLength(1);
    expect(eve.body.data[0].title).toBe('Assigned to Eve');

    const admin = await request(app)
      .get('/api/enquiries')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(admin.body.data).toHaveLength(3);
  });

  it('filters by status, source, assignee and search, and sorts by received date', async () => {
    const team = await setupTeam();
    const a = await createEnquiry(team.tokens.admin, {
      title: 'Alpha referral',
      source: 'REFERRAL',
      assignedToId: team.employee.id,
      receivedAt: '2026-11-01T09:00:00.000Z',
    });
    const b = await createEnquiry(team.tokens.admin, {
      title: 'Beta website',
      source: 'WEBSITE',
      receivedAt: '2026-12-05T09:00:00.000Z',
    });
    await createEnquiry(team.tokens.admin, {
      title: 'Gamma phone',
      source: 'PHONE',
      assignedToId: team.other.id,
      receivedAt: '2026-10-20T09:00:00.000Z',
    });
    await moveToStatus(team.tokens.admin, a.body.data.enquiry.id, ['CONTACTED']);

    const get = (qs: string) =>
      request(app).get(`/api/enquiries?${qs}`).set('Authorization', `Bearer ${team.tokens.admin}`);

    const contacted = await get('status=CONTACTED');
    expect(contacted.body.data).toHaveLength(1);
    expect(contacted.body.data[0].title).toBe('Alpha referral');

    const phone = await get('source=PHONE');
    expect(phone.body.data).toHaveLength(1);
    expect(phone.body.data[0].title).toBe('Gamma phone');

    const unassigned = await get('assignedToId=unassigned');
    expect(unassigned.body.data).toHaveLength(1);
    expect(unassigned.body.data[0].title).toBe('Beta website');

    const byEmployee = await get(`assignedToId=${team.employee.id}`);
    expect(byEmployee.body.data).toHaveLength(1);

    const search = await get('search=beta');
    expect(search.body.data).toHaveLength(1);

    const asc = await get('sortBy=receivedAt&sortOrder=asc');
    expect(asc.body.data.map((e: { title: string }) => e.title)).toEqual([
      'Gamma phone',
      'Alpha referral',
      'Beta website',
    ]);

    const desc = await get('sortBy=receivedAt&sortOrder=desc');
    expect(desc.body.data[0].title).toBe('Beta website');

    const page = await get('page=1&pageSize=2');
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta).toMatchObject({ total: 3, totalPages: 2 });

    expect((await get('status=BOGUS')).status).toBe(400);
    expect((await get('assignedToId=nobody')).status).toBe(400);
    expect(b.body.data.enquiry.id).toBeDefined();
  });

  it('shows details only to authorised users', async () => {
    const team = await setupTeam();
    const created = await createEnquiry(team.tokens.manager, { assignedToId: team.employee.id });
    const id = created.body.data.enquiry.id as string;

    const eve = await request(app)
      .get(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(eve.status).toBe(200);
    expect(eve.body.data.enquiry.id).toBe(id);

    const omar = await request(app)
      .get(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.other}`);
    expect(omar.status).toBe(403);

    const unassigned = await createEnquiry(team.tokens.manager, { title: 'Nobody owns this' });
    const omarUnassigned = await request(app)
      .get(`/api/enquiries/${unassigned.body.data.enquiry.id}`)
      .set('Authorization', `Bearer ${team.tokens.other}`);
    expect(omarUnassigned.status).toBe(403);

    const missing = await request(app)
      .get('/api/enquiries/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(missing.status).toBe(404);
  });
});

describe('Enquiry editing and assignment', () => {
  it('lets a MANAGER edit fields, clear optional values, assign and unassign', async () => {
    const team = await setupTeam();
    const created = await createEnquiry(team.tokens.manager);
    const id = created.body.data.enquiry.id as string;

    const edited = await request(app)
      .patch(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({
        title: 'Updated title',
        estimatedBudget: '20000',
        expectedTimeline: '',
        source: 'REFERRAL',
        assignedToId: team.employee.id,
      });
    expect(edited.status).toBe(200);
    expect(edited.body.data.enquiry.title).toBe('Updated title');
    expect(Number(edited.body.data.enquiry.estimatedBudget)).toBe(20000);
    expect(edited.body.data.enquiry.expectedTimeline).toBeNull();
    expect(edited.body.data.enquiry.source).toBe('REFERRAL');
    expect(edited.body.data.enquiry.assignedTo.id).toBe(team.employee.id);

    const unassigned = await request(app)
      .patch(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ assignedToId: null });
    expect(unassigned.status).toBe(200);
    expect(unassigned.body.data.enquiry.assignedTo).toBeNull();

    const inactive = await seedUser({ email: 'gone@example.com', isActive: false });
    const badAssignee = await request(app)
      .patch(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ assignedToId: inactive.id });
    expect(badAssignee.status).toBe(400);

    const empty = await request(app)
      .patch(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({});
    expect(empty.status).toBe(400);

    const statusHere = await request(app)
      .patch(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'QUALIFIED' });
    expect(statusHere.status).toBe(400);
  });

  it('lets an assigned EMPLOYEE update only internal notes and blocks other edits', async () => {
    const team = await setupTeam();
    const created = await createEnquiry(team.tokens.manager, { assignedToId: team.employee.id });
    const id = created.body.data.enquiry.id as string;

    const notes = await request(app)
      .patch(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ internalNotes: 'Called back, wants a demo next week.' });
    expect(notes.status).toBe(200);
    expect(notes.body.data.enquiry.internalNotes).toBe('Called back, wants a demo next week.');

    const title = await request(app)
      .patch(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ title: 'Employee changed the title' });
    expect(title.status).toBe(403);

    const assign = await request(app)
      .patch(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ internalNotes: 'ok', assignedToId: team.other.id });
    expect(assign.status).toBe(403);

    const other = await request(app)
      .patch(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.other}`)
      .send({ internalNotes: 'Not my enquiry' });
    expect(other.status).toBe(403);
  });
});

describe('Enquiry status transitions', () => {
  it('follows the allowed transitions and timestamps', async () => {
    const team = await setupTeam();
    const created = await createEnquiry(team.tokens.manager);
    const id = created.body.data.enquiry.id as string;
    const patch = (status: string) =>
      request(app)
        .patch(`/api/enquiries/${id}/status`)
        .set('Authorization', `Bearer ${team.tokens.manager}`)
        .send({ status });

    // NEW -> QUALIFIED is not allowed.
    const skip = await patch('QUALIFIED');
    expect(skip.status).toBe(400);
    expect(skip.body.error.code).toBe('INVALID_TRANSITION');

    expect((await patch('CONTACTED')).status).toBe(200);
    expect((await patch('QUALIFIED')).status).toBe(200);
    expect((await patch('PROPOSAL_SENT')).status).toBe(200);

    // Same status again is a harmless no-op.
    const same = await patch('PROPOSAL_SENT');
    expect(same.status).toBe(200);
    expect(same.body.data.enquiry.status).toBe('PROPOSAL_SENT');

    // CONVERTED is only reachable through the convert endpoint.
    const directConvert = await patch('CONVERTED');
    expect(directConvert.status).toBe(400);
    expect(directConvert.body.error.code).toBe('INVALID_TRANSITION');

    expect((await patch('LOST')).status).toBe(200);
    const fromLost = await patch('NEW');
    expect(fromLost.status).toBe(400);

    const invalid = await patch('ARCHIVED');
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const stored = await prisma.enquiry.findUniqueOrThrow({ where: { id } });
    expect(stored.status).toBe('LOST');
    expect(stored.updatedAt.getTime()).toBeGreaterThanOrEqual(stored.createdAt.getTime());
  });

  it('lets an assigned EMPLOYEE move the status but not touch others’ enquiries', async () => {
    const team = await setupTeam();
    const created = await createEnquiry(team.tokens.manager, { assignedToId: team.employee.id });
    const id = created.body.data.enquiry.id as string;

    const ok = await request(app)
      .patch(`/api/enquiries/${id}/status`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ status: 'CONTACTED' });
    expect(ok.status).toBe(200);

    const other = await request(app)
      .patch(`/api/enquiries/${id}/status`)
      .set('Authorization', `Bearer ${team.tokens.other}`)
      .send({ status: 'QUALIFIED' });
    expect(other.status).toBe(403);
  });
});

describe('Enquiry archive and restore', () => {
  it('lets an ADMIN archive and restore, and blocks edits while archived', async () => {
    const team = await setupTeam();
    const created = await createEnquiry(team.tokens.admin);
    const id = created.body.data.enquiry.id as string;

    const archived = await request(app)
      .patch(`/api/enquiries/${id}/archive`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(archived.status).toBe(200);
    expect(archived.body.data.enquiry.archivedAt).not.toBeNull();

    const list = await request(app)
      .get('/api/enquiries')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(list.body.data).toHaveLength(0);

    const withArchived = await request(app)
      .get('/api/enquiries?includeArchived=true')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(withArchived.body.data).toHaveLength(1);

    const edit = await request(app)
      .patch(`/api/enquiries/${id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ title: 'Cannot edit archived' });
    expect(edit.status).toBe(409);

    const status = await request(app)
      .patch(`/api/enquiries/${id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'CONTACTED' });
    expect(status.status).toBe(409);

    const restored = await request(app)
      .patch(`/api/enquiries/${id}/restore`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(restored.status).toBe(200);
    expect(restored.body.data.enquiry.archivedAt).toBeNull();
  });

  it('denies archive to MANAGER and EMPLOYEE', async () => {
    const team = await setupTeam();
    const created = await createEnquiry(team.tokens.admin);
    const id = created.body.data.enquiry.id as string;

    for (const token of [team.tokens.manager, team.tokens.employee]) {
      const res = await request(app)
        .patch(`/api/enquiries/${id}/archive`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    }
  });
});

describe('Enquiry-to-client conversion', () => {
  async function qualifiedEnquiry(team: Team, overrides: Record<string, unknown> = {}) {
    const created = await createEnquiry(team.tokens.manager, overrides);
    const id = created.body.data.enquiry.id as string;
    await moveToStatus(team.tokens.manager, id, ['CONTACTED', 'QUALIFIED']);
    return id;
  }

  it('converts a qualified enquiry into a client and links both records', async () => {
    const team = await setupTeam();
    const id = await qualifiedEnquiry(team);

    const res = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({
        industry: 'Healthcare',
        location: 'Portland, OR',
        address: '88 River Road, Portland, OR',
        website: 'harbordental.example',
      });

    expect(res.status).toBe(201);
    const { client, enquiry } = res.body.data;

    // Client reuses the enquiry data and the reviewed additions.
    expect(client.companyName).toBe('Harbor Dental');
    expect(client.contactName).toBe('Dr. Lina Park');
    expect(client.email).toBe('lina@harbordental.example');
    expect(client.phone).toBe('+1 555 0110');
    expect(client.serviceRequirements).toBe('Website redesign');
    expect(client.description).toContain('online booking flow');
    expect(client.industry).toBe('Healthcare');
    expect(client.location).toBe('Portland, OR');
    expect(client.website).toBe('https://harbordental.example');
    expect(client.status).toBe('ACTIVE');

    // Enquiry is kept, marked CONVERTED and linked to the client.
    expect(enquiry.id).toBe(id);
    expect(enquiry.status).toBe('CONVERTED');
    expect(enquiry.convertedClientId).toBe(client.id);
    expect(enquiry.convertedAt).not.toBeNull();
    expect(enquiry.title).toBe('New website and booking system');
    expect(enquiry.convertedClient.companyName).toBe('Harbor Dental');

    const detail = await request(app)
      .get(`/api/clients/${client.id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.client.convertedEnquiry.id).toBe(id);
    expect(detail.body.data.client.convertedEnquiry.title).toBe('New website and booking system');

    // CONVERTED is a terminal status.
    const after = await request(app)
      .patch(`/api/enquiries/${id}/status`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ status: 'LOST' });
    expect(after.status).toBe(400);
  });

  it('applies reviewed overrides for the client fields', async () => {
    const team = await setupTeam();
    const id = await qualifiedEnquiry(team);

    const res = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({
        companyName: 'Harbor Dental Group',
        contactName: 'Lina Park',
        serviceRequirements: 'Website redesign and SEO',
        status: 'INACTIVE',
      });
    expect(res.status).toBe(201);
    expect(res.body.data.client.companyName).toBe('Harbor Dental Group');
    expect(res.body.data.client.contactName).toBe('Lina Park');
    expect(res.body.data.client.serviceRequirements).toBe('Website redesign and SEO');
    expect(res.body.data.client.status).toBe('INACTIVE');
  });

  it('converts a PROPOSAL_SENT enquiry', async () => {
    const team = await setupTeam();
    const created = await createEnquiry(team.tokens.manager, { title: 'Proposal stage lead' });
    const id = created.body.data.enquiry.id as string;
    await moveToStatus(team.tokens.manager, id, ['CONTACTED', 'QUALIFIED', 'PROPOSAL_SENT']);

    const res = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({});
    expect(res.status).toBe(201);
    expect(res.body.data.enquiry.status).toBe('CONVERTED');
  });

  it('refuses to convert an enquiry that is not qualified', async () => {
    const team = await setupTeam();
    const created = await createEnquiry(team.tokens.manager, { title: 'Fresh lead' });
    const id = created.body.data.enquiry.id as string;

    const res = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({});
    expect(res.status).toBe(409);
    expect(await prisma.client.count()).toBe(0);
    const stored = await prisma.enquiry.findUniqueOrThrow({ where: { id } });
    expect(stored.status).toBe('NEW');
    expect(stored.convertedAt).toBeNull();
  });

  it('prevents a second conversion of the same enquiry', async () => {
    const team = await setupTeam();
    const id = await qualifiedEnquiry(team);

    const first = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({});
    expect(first.status).toBe(201);

    const second = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({});
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('CONFLICT');

    expect(await prisma.client.count()).toBe(1);
    const stored = await prisma.enquiry.findUniqueOrThrow({ where: { id } });
    expect(stored.convertedClientId).toBe(first.body.data.client.id);
  });

  it('handles two conversion requests at the same time', async () => {
    const team = await setupTeam();
    const id = await qualifiedEnquiry(team);

    const [a, b] = await Promise.all([
      request(app).post(`/api/enquiries/${id}/convert`).set('Authorization', `Bearer ${team.tokens.manager}`).send({}),
      request(app).post(`/api/enquiries/${id}/convert`).set('Authorization', `Bearer ${team.tokens.admin}`).send({}),
    ]);
    const statuses = [a.status, b.status].sort((x, y) => x - y);
    expect(statuses).toEqual([201, 409]);
    expect(await prisma.client.count()).toBe(1);
  });

  it('rolls back the whole conversion when a client with the same name exists', async () => {
    const team = await setupTeam();
    await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({
        companyName: 'Harbor Dental',
        contactName: 'Existing Contact',
        email: 'existing@harbordental.example',
        phone: '+1 555 0199',
      });

    const id = await qualifiedEnquiry(team);
    const res = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');

    // Nothing changed: no second client, enquiry still QUALIFIED and unlinked.
    expect(await prisma.client.count()).toBe(1);
    const stored = await prisma.enquiry.findUniqueOrThrow({ where: { id } });
    expect(stored.status).toBe('QUALIFIED');
    expect(stored.convertedClientId).toBeNull();
    expect(stored.convertedAt).toBeNull();
  });

  it('rolls back when the reviewed company name matches an existing client', async () => {
    const team = await setupTeam();
    await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({
        companyName: 'Taken Name Ltd',
        contactName: 'Some One',
        email: 'some@taken.example',
        phone: '+1 555 0198',
      });
    const id = await qualifiedEnquiry(team);

    const res = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({ companyName: ' taken  name LTD ' });
    expect(res.status).toBe(409);
    expect(await prisma.client.count()).toBe(1);
    const stored = await prisma.enquiry.findUniqueOrThrow({ where: { id } });
    expect(stored.status).toBe('QUALIFIED');
    expect(stored.convertedAt).toBeNull();
  });

  it('denies conversion to EMPLOYEE and for archived enquiries', async () => {
    const team = await setupTeam();
    const id = await qualifiedEnquiry(team);

    const employee = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({});
    expect(employee.status).toBe(403);

    await request(app).patch(`/api/enquiries/${id}/archive`).set('Authorization', `Bearer ${team.tokens.admin}`);
    const archived = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({});
    expect(archived.status).toBe(409);
    expect(await prisma.client.count()).toBe(0);
  });

  it('rejects invalid conversion body data', async () => {
    const team = await setupTeam();
    const id = await qualifiedEnquiry(team);
    const res = await request(app)
      .post(`/api/enquiries/${id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({ email: 'not-an-email', status: 'ARCHIVED' });
    expect(res.status).toBe(400);
    const stored = await prisma.enquiry.findUniqueOrThrow({ where: { id } });
    expect(stored.status).toBe('QUALIFIED');
  });
});

describe('Dashboard summary', () => {
  it('returns real counts from the database, scoped for EMPLOYEE', async () => {
    const team = await setupTeam();

    const activeClient = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ companyName: 'Active One', contactName: 'A One', email: 'a1@example.com', phone: '+1 555 0201' });
    // Phase 3: employees see only clients assigned to them.
    await prisma.clientAssignment.create({
      data: { clientId: activeClient.body.data.client.id, userId: team.employee.id },
    });
    await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ companyName: 'Inactive One', contactName: 'A Two', email: 'a2@example.com', phone: '+1 555 0202', status: 'INACTIVE' });
    const archivedClient = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ companyName: 'Archived One', contactName: 'A Three', email: 'a3@example.com', phone: '+1 555 0203' });
    await request(app)
      .patch(`/api/clients/${archivedClient.body.data.client.id}/archive`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);

    // Two NEW enquiries (one assigned to Eve), one QUALIFIED (assigned to Eve), one CONVERTED (assigned to Eve).
    await createEnquiry(team.tokens.admin, { title: 'Lead 1', assignedToId: team.employee.id });
    await createEnquiry(team.tokens.admin, { title: 'Lead 2' });
    const qualified = await createEnquiry(team.tokens.admin, { title: 'Lead 3', assignedToId: team.employee.id });
    await moveToStatus(team.tokens.admin, qualified.body.data.enquiry.id, ['CONTACTED', 'QUALIFIED']);
    const converted = await createEnquiry(team.tokens.admin, { title: 'Lead 4', companyName: 'Converted Co', assignedToId: team.employee.id });
    await moveToStatus(team.tokens.admin, converted.body.data.enquiry.id, ['CONTACTED', 'QUALIFIED']);
    await request(app)
      .post(`/api/enquiries/${converted.body.data.enquiry.id}/convert`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({});

    const admin = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(admin.status).toBe(200);
    expect(admin.body.data).toMatchObject({
      totalClients: 3,
      activeClients: 2,
      newEnquiries: 2,
      qualifiedEnquiries: 1,
      convertedEnquiries: 1,
      scope: 'all',
    });
    expect(admin.body.data.recentEnquiries).toHaveLength(4);
    expect(admin.body.data.recentEnquiries.length).toBeLessThanOrEqual(5);

    const eve = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(eve.status).toBe(200);
    expect(eve.body.data).toMatchObject({
      totalClients: 1,
      activeClients: 1,
      newEnquiries: 1,
      qualifiedEnquiries: 1,
      convertedEnquiries: 1,
      scope: 'assigned',
    });
    expect(eve.body.data.recentEnquiries).toHaveLength(3);

    const unauth = await request(app).get('/api/dashboard/summary');
    expect(unauth.status).toBe(401);
  });
});
