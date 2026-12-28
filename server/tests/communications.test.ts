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

async function createEnquiry(token: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/enquiries')
    .set('Authorization', `Bearer ${token}`)
    .send({
      title: 'New website and booking system',
      companyName: 'Northwind Studio',
      contactName: 'Dana Reed',
      email: 'dana@northwind.example',
      phone: '+1 555 0120',
      requestedService: 'Website redesign',
      source: 'WEBSITE',
      description: 'They need a new site with a booking flow.',
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data.enquiry.id as string;
}

function communicationPayload(overrides: Record<string, unknown> = {}) {
  return {
    type: 'PHONE_CALL',
    subject: 'Intro call about the website',
    description: 'Discussed scope, timeline and budget range.',
    durationMinutes: 30,
    participants: 'Dana Reed, Max Manager',
    outcome: 'Positive, proposal requested',
    nextAction: 'Send proposal by Friday',
    ...overrides,
  };
}

async function createCommunication(token: string, payload: Record<string, unknown>) {
  return request(app)
    .post('/api/communications')
    .set('Authorization', `Bearer ${token}`)
    .send(payload);
}

async function assignClient(clientId: string, userId: string) {
  await prisma.clientAssignment.create({ data: { clientId, userId } });
}

describe('Communication record creation', () => {
  it('lets a MANAGER record a phone call on a client', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);
    const communicatedAt = '2026-12-20T09:30:00.000Z';

    const res = await createCommunication(team.tokens.manager, {
      ...communicationPayload(),
      clientId,
      communicatedAt,
    });

    expect(res.status).toBe(201);
    const record = res.body.data.communication;
    expect(record.id).toBeDefined();
    expect(record.type).toBe('PHONE_CALL');
    expect(record.subject).toBe('Intro call about the website');
    expect(record.description).toContain('Discussed scope');
    expect(record.communicatedAt).toBe(communicatedAt);
    expect(record.durationMinutes).toBe(30);
    expect(record.participants).toBe('Dana Reed, Max Manager');
    expect(record.outcome).toBe('Positive, proposal requested');
    expect(record.nextAction).toBe('Send proposal by Friday');
    expect(record.client.id).toBe(clientId);
    expect(record.enquiry).toBeNull();
    expect(record.createdBy.id).toBe(team.manager.id);
  });

  it('records an interaction on an enquiry when there is no client yet', async () => {
    const team = await setupTeam();
    const enquiryId = await createEnquiry(team.tokens.manager);

    const res = await createCommunication(team.tokens.manager, {
      type: 'MEETING',
      subject: 'Discovery meeting',
      description: 'Walked through the requirements.',
      enquiryId,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.communication.enquiry.id).toBe(enquiryId);
    expect(res.body.data.communication.client).toBeNull();
    expect(res.body.data.communication.durationMinutes).toBeNull();
  });

  it('validates input', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const send = (payload: Record<string, unknown>) =>
      createCommunication(team.tokens.admin, payload);

    expect((await send({ ...communicationPayload({ type: 'CARRIER_PIGEON' }), clientId })).status).toBe(400);
    expect((await send({ ...communicationPayload({ subject: 'x' }), clientId })).status).toBe(400);
    expect((await send({ ...communicationPayload({ description: 'x' }), clientId })).status).toBe(400);
    expect((await send({ ...communicationPayload({ durationMinutes: 0 }), clientId })).status).toBe(400);
    expect((await send({ ...communicationPayload({ durationMinutes: 2000 }), clientId })).status).toBe(400);
    expect((await send({ ...communicationPayload({ durationMinutes: 1.5 }), clientId })).status).toBe(400);
    expect((await send({ ...communicationPayload({ extra: true }), clientId })).status).toBe(400);
    expect(
      (await send({ ...communicationPayload(), clientId: '00000000-0000-0000-0000-000000000000' })).status,
    ).toBe(400);

    // Neither a client nor an enquiry.
    expect((await send(communicationPayload())).status).toBe(400);

    expect(await prisma.communication.count()).toBe(0);
  });

  it('has a database check constraint for the client-or-enquiry rule', async () => {
    const team = await setupTeam();
    await expect(
      prisma.communication.create({
        data: {
          type: 'EMAIL',
          subject: 'No target',
          description: 'No target',
          createdById: team.admin.id,
        },
      }),
    ).rejects.toThrow();
  });

  it('requires authentication', async () => {
    const res = await request(app).post('/api/communications').send(communicationPayload());
    expect(res.status).toBe(401);
  });
});

describe('Communication directory and history', () => {
  it('filters by client, enquiry, type, search, date range, and paginates', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const enquiryId = await createEnquiry(team.tokens.admin);

    await createCommunication(team.tokens.admin, {
      ...communicationPayload({
        type: 'EMAIL',
        subject: 'Proposal email',
        communicatedAt: '2026-12-01T10:00:00.000Z',
      }),
      clientId,
    });
    await createCommunication(team.tokens.admin, {
      ...communicationPayload({
        type: 'WHATSAPP',
        subject: 'Quick WhatsApp check-in',
        communicatedAt: '2026-12-10T10:00:00.000Z',
      }),
      clientId,
    });
    await createCommunication(team.tokens.admin, {
      ...communicationPayload({
        type: 'VIDEO_CALL',
        subject: 'Kickoff video call',
        communicatedAt: '2026-12-15T10:00:00.000Z',
      }),
      enquiryId,
    });

    const get = (qs: string) =>
      request(app).get(`/api/communications?${qs}`).set('Authorization', `Bearer ${team.tokens.admin}`);

    const all = await get('');
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(3);
    expect(all.body.data[0].subject).toBe('Kickoff video call');

    const byClient = await get(`clientId=${clientId}`);
    expect(byClient.body.data).toHaveLength(2);

    const byEnquiry = await get(`enquiryId=${enquiryId}`);
    expect(byEnquiry.body.data).toHaveLength(1);

    const email = await get('type=EMAIL');
    expect(email.body.data).toHaveLength(1);

    const search = await get('search=whatsapp');
    expect(search.body.data).toHaveLength(1);

    const range = await get(
      `dateFrom=${encodeURIComponent('2026-12-05T00:00:00.000Z')}&dateTo=${encodeURIComponent('2026-12-31T00:00:00.000Z')}`,
    );
    expect(range.body.data).toHaveLength(2);

    const paged = await get('page=1&pageSize=2&sortOrder=asc');
    expect(paged.body.data).toHaveLength(2);
    expect(paged.body.meta).toMatchObject({ total: 3, totalPages: 2 });

    const missingClient = await get('clientId=00000000-0000-0000-0000-000000000000');
    expect(missingClient.status).toBe(404);
    expect((await get('type=BOGUS')).status).toBe(400);
    expect((await get('clientId=bad')).status).toBe(400);
  });

  it('keeps enquiry history available from the linked client after conversion', async () => {
    const team = await setupTeam();
    const enquiryId = await createEnquiry(team.tokens.manager, { companyName: 'Convert Co' });

    // Log two touch points on the enquiry before conversion.
    await createCommunication(team.tokens.manager, { ...communicationPayload({ subject: 'First enquiry call' }), enquiryId });
    await createCommunication(team.tokens.manager, { ...communicationPayload({ type: 'EMAIL', subject: 'Enquiry follow-up email' }), enquiryId });

    // Move the enquiry to QUALIFIED and convert it.
    for (const status of ['CONTACTED', 'QUALIFIED']) {
      const res = await request(app)
        .patch(`/api/enquiries/${enquiryId}/status`)
        .set('Authorization', `Bearer ${team.tokens.manager}`)
        .send({ status });
      expect(res.status).toBe(200);
    }
    const converted = await request(app)
      .post(`/api/enquiries/${enquiryId}/convert`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({});
    expect(converted.status).toBe(201);
    const clientId = converted.body.data.client.id as string;

    // A new interaction is logged on the client.
    await createCommunication(team.tokens.manager, {
      ...communicationPayload({ type: 'MEETING', subject: 'Client kickoff meeting' }),
      clientId,
    });

    // The client history shows the enquiry records plus the new client record.
    const clientHistory = await request(app)
      .get(`/api/communications?clientId=${clientId}&sortOrder=asc`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(clientHistory.status).toBe(200);
    const subjects = clientHistory.body.data.map((c: { subject: string }) => c.subject);
    expect(subjects).toContain('First enquiry call');
    expect(subjects).toContain('Enquiry follow-up email');
    expect(subjects).toContain('Client kickoff meeting');
    const fromEnquiry = clientHistory.body.data.find((c: { subject: string }) => c.subject === 'First enquiry call');
    expect(fromEnquiry.enquiry.id).toBe(enquiryId);

    // The enquiry still shows its own two records and stays linked to the client.
    const enquiryHistory = await request(app)
      .get(`/api/communications?enquiryId=${enquiryId}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(enquiryHistory.body.data).toHaveLength(2);

    // Historical enquiry records are still stored after conversion.
    expect(await prisma.communication.count({ where: { enquiryId } })).toBe(2);
    const stored = await prisma.enquiry.findUniqueOrThrow({ where: { id: enquiryId } });
    expect(stored.status).toBe('CONVERTED');
    expect(stored.convertedClientId).toBe(clientId);
  });

  it('lets an EMPLOYEE see and log history for assigned clients and enquiries only', async () => {
    const team = await setupTeam();
    const clientA = await createClient(team.tokens.manager, { companyName: 'Client A', email: 'a@example.com' });
    const clientB = await createClient(team.tokens.manager, { companyName: 'Client B', email: 'b@example.com' });
    await assignClient(clientA, team.employee.id);
    const myEnquiry = await createEnquiry(team.tokens.manager, { assignedToId: team.employee.id });
    const otherEnquiry = await createEnquiry(team.tokens.manager, {
      title: 'Someone else enquiry',
      assignedToId: team.other.id,
    });

    const onA = await createCommunication(team.tokens.manager, { ...communicationPayload(), clientId: clientA });
    const onB = await createCommunication(team.tokens.manager, { ...communicationPayload({ subject: 'On B' }), clientId: clientB });
    const onMyEnquiry = await createCommunication(team.tokens.manager, { ...communicationPayload({ subject: 'On my enquiry' }), enquiryId: myEnquiry });
    const onOtherEnquiry = await createCommunication(team.tokens.manager, { ...communicationPayload({ subject: 'On other enquiry' }), enquiryId: otherEnquiry });

    // List is scoped to what the employee may see.
    const list = await request(app)
      .get('/api/communications')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(list.status).toBe(200);
    expect(list.body.data.map((c: { subject: string }) => c.subject).sort()).toEqual([
      'Intro call about the website',
      'On my enquiry',
    ]);

    // Direct access to hidden records is refused.
    expect(
      (await request(app).get(`/api/communications/${onB.body.data.communication.id}`).set('Authorization', `Bearer ${team.tokens.employee}`)).status,
    ).toBe(403);
    expect(
      (await request(app).get(`/api/communications/${onOtherEnquiry.body.data.communication.id}`).set('Authorization', `Bearer ${team.tokens.employee}`)).status,
    ).toBe(403);

    // Client filter for a client that is not assigned.
    expect(
      (await request(app).get(`/api/communications?clientId=${clientB}`).set('Authorization', `Bearer ${team.tokens.employee}`)).status,
    ).toBe(403);
    expect(
      (await request(app).get(`/api/communications?clientId=${clientA}`).set('Authorization', `Bearer ${team.tokens.employee}`)).status,
    ).toBe(200);

    // Creating on a hidden target is refused.
    expect(
      (await createCommunication(team.tokens.employee, { ...communicationPayload(), clientId: clientB })).status,
    ).toBe(403);
    expect(
      (await createCommunication(team.tokens.employee, { ...communicationPayload(), enquiryId: otherEnquiry })).status,
    ).toBe(403);

    // Creating on an allowed target works.
    const own = await createCommunication(team.tokens.employee, {
      ...communicationPayload({ subject: 'Employee note on Client A' }),
      clientId: clientA,
    });
    expect(own.status).toBe(201);
    expect(own.body.data.communication.createdBy.id).toBe(team.employee.id);

    const ownOnEnquiry = await createCommunication(team.tokens.employee, {
      ...communicationPayload({ subject: 'Employee note on my enquiry' }),
      enquiryId: myEnquiry,
    });
    expect(ownOnEnquiry.status).toBe(201);
    expect(onA.body.data.communication.id).toBeDefined();
    expect(onMyEnquiry.body.data.communication.id).toBeDefined();
  });
});

describe('Communication editing', () => {
  it('lets a MANAGER edit any record and lets an EMPLOYEE edit only their own', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.manager);
    await assignClient(clientId, team.employee.id);

    const created = await createCommunication(team.tokens.manager, {
      ...communicationPayload(),
      clientId,
    });
    const id = created.body.data.communication.id as string;

    const managerEdit = await request(app)
      .patch(`/api/communications/${id}`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({ outcome: 'Updated outcome', durationMinutes: 45, participants: 'Dana Reed' });
    expect(managerEdit.status).toBe(200);
    expect(managerEdit.body.data.communication.outcome).toBe('Updated outcome');
    expect(managerEdit.body.data.communication.durationMinutes).toBe(45);

    // The employee did not create this record.
    const employeeEditOther = await request(app)
      .patch(`/api/communications/${id}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ outcome: 'Employee tries to edit' });
    expect(employeeEditOther.status).toBe(403);

    // The employee creates their own record and edits it.
    const own = await createCommunication(team.tokens.employee, {
      ...communicationPayload({ subject: 'Employee logged email', type: 'EMAIL' }),
      clientId,
    });
    const ownId = own.body.data.communication.id as string;
    const ownEdit = await request(app)
      .patch(`/api/communications/${ownId}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`)
      .send({ nextAction: 'Wait for the client reply', outcome: '' });
    expect(ownEdit.status).toBe(200);
    expect(ownEdit.body.data.communication.nextAction).toBe('Wait for the client reply');
    expect(ownEdit.body.data.communication.outcome).toBeNull();

    // Another employee cannot edit it.
    const otherEdit = await request(app)
      .patch(`/api/communications/${ownId}`)
      .set('Authorization', `Bearer ${team.tokens.other}`)
      .send({ nextAction: 'Not mine' });
    expect(otherEdit.status).toBe(403);

    const empty = await request(app)
      .patch(`/api/communications/${ownId}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({});
    expect(empty.status).toBe(400);

    const badId = await request(app)
      .patch('/api/communications/not-a-uuid')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ subject: 'Bad id' });
    expect(badId.status).toBe(400);

    const missing = await request(app)
      .patch('/api/communications/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ subject: 'Missing' });
    expect(missing.status).toBe(404);
  });
});
