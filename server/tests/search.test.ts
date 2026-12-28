import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/prisma.js';
import { app, login, resetDb, seedUser } from './helpers.js';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

function dayAgo(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

async function setup() {
  const admin = await seedUser({ email: 'admin@example.com', role: 'ADMIN', name: 'Ada Admin' });
  const employee = await seedUser({ email: 'employee@example.com', role: 'EMPLOYEE', name: 'Eve Employee' });
  const other = await seedUser({ email: 'other@example.com', role: 'EMPLOYEE', name: 'Omar Other' });
  const tokens = {
    admin: (await login('admin@example.com')).accessToken!,
    employee: (await login('employee@example.com')).accessToken!,
    other: (await login('other@example.com')).accessToken!,
  };

  const client = await prisma.client.create({
    data: {
      companyName: 'Zephyr Labs',
      companyNameNormalized: 'zephyr labs',
      contactName: 'Zara Zephyr',
      email: 'zara@zephyr.example',
      phone: '+1 555 0110',
      status: 'ACTIVE',
    },
  });
  const hiddenClient = await prisma.client.create({
    data: {
      companyName: 'Zephyr Hidden Co',
      companyNameNormalized: 'zephyr hidden co',
      contactName: 'Hank Hidden',
      email: 'hank@hidden.example',
      phone: '+1 555 0111',
      status: 'ACTIVE',
    },
  });
  await prisma.client.create({
    data: {
      companyName: 'Zephyr Archived Co',
      companyNameNormalized: 'zephyr archived co',
      contactName: 'Ari Archived',
      email: 'ari@archived.example',
      phone: '+1 555 0112',
      status: 'ARCHIVED',
      archivedAt: dayAgo(1),
    },
  });
  await prisma.clientAssignment.create({
    data: { clientId: client.id, userId: employee.id, assignedById: admin.id },
  });

  await prisma.enquiry.create({
    data: {
      title: 'Zephyr website',
      companyName: 'Zephyr Labs',
      contactName: 'Zara Zephyr',
      email: 'zara@zephyr.example',
      phone: '+1 555 0110',
      requestedService: 'Website',
      source: 'REFERRAL',
      description: 'Zephyr enquiry',
      status: 'NEW',
      assignedToId: employee.id,
    },
  });
  await prisma.enquiry.create({
    data: {
      title: 'Zephyr secret pitch',
      companyName: 'Zephyr Hidden Co',
      contactName: 'Hank Hidden',
      email: 'hank@hidden.example',
      phone: '+1 555 0111',
      requestedService: 'Branding',
      source: 'WEBSITE',
      description: 'Hidden enquiry',
      status: 'NEW',
      assignedToId: other.id,
    },
  });

  const project = await prisma.project.create({
    data: {
      projectCode: 'ZP-1',
      title: 'Zephyr portal',
      clientId: client.id,
      createdById: admin.id,
      projectManagerId: employee.id,
      startDate: dayAgo(5),
      deadline: dayAgo(-10),
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
    },
  });
  await prisma.projectMember.create({
    data: { projectId: project.id, userId: employee.id, assignedById: admin.id },
  });
  const hiddenProject = await prisma.project.create({
    data: {
      projectCode: 'ZP-2',
      title: 'Zephyr internal',
      clientId: hiddenClient.id,
      createdById: admin.id,
      projectManagerId: admin.id,
      startDate: dayAgo(5),
      deadline: dayAgo(-10),
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
    },
  });
  await prisma.project.create({
    data: {
      projectCode: 'ZP-3',
      title: 'Zephyr archived project',
      clientId: client.id,
      createdById: admin.id,
      startDate: dayAgo(5),
      deadline: dayAgo(-10),
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      archivedAt: dayAgo(1),
    },
  });

  await prisma.task.create({
    data: {
      projectId: project.id,
      title: 'Zephyr wireframe',
      createdById: admin.id,
      assignedToId: employee.id,
      startDate: dayAgo(1),
      dueDate: dayAgo(-3),
      status: 'TODO',
      priority: 'MEDIUM',
    },
  });
  await prisma.task.create({
    data: {
      projectId: hiddenProject.id,
      title: 'Zephyr hidden task',
      createdById: admin.id,
      assignedToId: admin.id,
      startDate: dayAgo(1),
      dueDate: dayAgo(-3),
      status: 'TODO',
      priority: 'MEDIUM',
    },
  });

  await prisma.followUp.create({
    data: {
      title: 'Zephyr call',
      clientId: client.id,
      assignedToId: employee.id,
      createdById: admin.id,
      status: 'PENDING',
      scheduledAt: dayAgo(-1),
    },
  });
  await prisma.followUp.create({
    data: {
      title: 'Zephyr hidden call',
      clientId: hiddenClient.id,
      assignedToId: other.id,
      createdById: admin.id,
      status: 'PENDING',
      scheduledAt: dayAgo(-1),
    },
  });

  const document = await prisma.document.create({
    data: {
      name: 'Zephyr proposal',
      projectId: project.id,
      category: 'PROPOSAL',
      uploadedById: admin.id,
    },
  });
  await prisma.documentVersion.create({
    data: {
      documentId: document.id,
      versionNumber: 1,
      originalFilename: 'zephyr-proposal.pdf',
      storageKey: `${randomUUID()}.pdf`,
      mimeType: 'application/pdf',
      fileSize: 1024,
      uploadedById: admin.id,
    },
  });
  const hiddenDocument = await prisma.document.create({
    data: {
      name: 'Zephyr secret brief',
      projectId: hiddenProject.id,
      category: 'PROPOSAL',
      uploadedById: admin.id,
    },
  });
  await prisma.documentVersion.create({
    data: {
      documentId: hiddenDocument.id,
      versionNumber: 1,
      originalFilename: 'zephyr-secret.pdf',
      storageKey: `${randomUUID()}.pdf`,
      mimeType: 'application/pdf',
      fileSize: 1024,
      uploadedById: admin.id,
    },
  });
  const archivedDocument = await prisma.document.create({
    data: {
      name: 'Zephyr archived file',
      projectId: project.id,
      category: 'OTHER',
      uploadedById: admin.id,
      archivedAt: dayAgo(1),
    },
  });
  await prisma.documentVersion.create({
    data: {
      documentId: archivedDocument.id,
      versionNumber: 1,
      originalFilename: 'zephyr-archived.pdf',
      storageKey: `${randomUUID()}.pdf`,
      mimeType: 'application/pdf',
      fileSize: 1024,
      uploadedById: admin.id,
    },
  });

  return { tokens, ids: { client: client.id, hiddenClient: hiddenClient.id, project: project.id, hiddenProject: hiddenProject.id } };
}

function search(token: string, qs: string) {
  return request(app).get(`/api/search?${qs}`).set('Authorization', `Bearer ${token}`);
}

function group(result: request.Response, type: string) {
  return result.body.data.groups.find((g: { type: string }) => g.type === type) as {
    total: number;
    items: Array<{ id: string; title: string; subtitle: string; targetPath: string }>;
  };
}

describe('Unified global search', () => {
  it('returns matches across all six modules for an ADMIN', async () => {
    const { tokens, ids } = await setup();
    const res = await search(tokens.admin, 'q=zephyr');
    expect(res.status).toBe(200);
    expect(res.body.data.query).toBe('zephyr');
    expect(res.body.data.total).toBe(12);
    expect(res.body.data.groups.map((g: { type: string }) => g.type)).toEqual([
      'clients',
      'enquiries',
      'projects',
      'tasks',
      'follow-ups',
      'documents',
    ]);
    expect(group(res, 'clients').total).toBe(2);
    expect(group(res, 'clients').items.find((i) => i.id === ids.client)).toMatchObject({
      title: 'Zephyr Labs',
      targetPath: `/clients/${ids.client}`,
    });
    expect(group(res, 'enquiries').total).toBe(2);
    expect(group(res, 'projects').total).toBe(2);
    expect(group(res, 'tasks').total).toBe(2);
    expect(group(res, 'follow-ups').total).toBe(2);
    expect(group(res, 'documents').total).toBe(2);
    expect(group(res, 'tasks').items[0].targetPath).toMatch(/^\/tasks\?task=/);
    expect(group(res, 'documents').items[0].targetPath).toMatch(/^\/documents\?document=/);
    // Archived records never appear.
    const titles = res.body.data.groups.flatMap((g: { items: Array<{ title: string }> }) =>
      g.items.map((i) => i.title),
    );
    expect(titles.some((title: string) => title.includes('archived'))).toBe(false);

    // Matches on another field and is case-insensitive.
    const byTask = await search(tokens.admin, 'q=WIREFRAME');
    expect(byTask.status).toBe(200);
    expect(group(byTask, 'tasks').items.map((i) => i.title)).toEqual(['Zephyr wireframe']);
    expect(byTask.body.data.total).toBe(1);
  });

  it('applies each role visibility rule so search cannot reveal hidden records', async () => {
    const { tokens } = await setup();

    const employee = await search(tokens.employee, 'q=zephyr');
    expect(employee.status).toBe(200);
    expect(employee.body.data.total).toBe(6);
    expect(group(employee, 'clients').items.map((i) => i.title)).toEqual(['Zephyr Labs']);
    expect(group(employee, 'enquiries').items.map((i) => i.title)).toEqual(['Zephyr website']);
    expect(group(employee, 'projects').items.map((i) => i.title)).toEqual(['Zephyr portal']);
    expect(group(employee, 'tasks').items.map((i) => i.title)).toEqual(['Zephyr wireframe']);
    expect(group(employee, 'follow-ups').items.map((i) => i.title)).toEqual(['Zephyr call']);
    expect(group(employee, 'documents').items.map((i) => i.title)).toEqual(['Zephyr proposal']);
    expect(JSON.stringify(employee.body)).not.toContain('Hidden');
    expect(JSON.stringify(employee.body)).not.toContain('secret');

    const other = await search(tokens.other, 'q=zephyr');
    expect(other.status).toBe(200);
    expect(group(other, 'clients').total).toBe(0);
    expect(group(other, 'enquiries').items.map((i) => i.title)).toEqual(['Zephyr secret pitch']);
    expect(group(other, 'projects').total).toBe(0);
    expect(group(other, 'tasks').total).toBe(0);
    expect(group(other, 'follow-ups').items.map((i) => i.title)).toEqual(['Zephyr hidden call']);
    expect(group(other, 'documents').total).toBe(0);
  });

  it('limits items per group while reporting full totals', async () => {
    const { tokens } = await setup();
    const res = await search(tokens.admin, 'q=zephyr&limit=1');
    expect(res.status).toBe(200);
    expect(group(res, 'clients').total).toBe(2);
    expect(group(res, 'clients').items).toHaveLength(1);
    expect(res.body.data.total).toBe(12);
  });

  it('validates the query and treats special characters literally', async () => {
    const { tokens } = await setup();
    expect((await search(tokens.admin, 'q=')).status).toBe(400);
    expect((await search(tokens.admin, 'q=z')).status).toBe(400);
    expect((await search(tokens.admin, `q=${'a'.repeat(101)}`)).status).toBe(400);
    expect((await search(tokens.admin, 'q=zephyr&limit=0')).status).toBe(400);
    expect((await search(tokens.admin, 'q=zephyr&limit=11')).status).toBe(400);
    expect((await search(tokens.admin, 'q=zephyr&extra=1')).status).toBe(400);
    expect((await request(app).get('/api/search?q=zephyr')).status).toBe(401);
    expect((await search(tokens.admin, 'q=zephyr&q=labs')).status).toBe(400);

    const injected = await search(tokens.admin, "q=' OR 1=1 --");
    expect(injected.status).toBe(200);
    expect(injected.body.data.total).toBe(0);
    expect(injected.body.data.groups.every((g: { total: number }) => g.total === 0)).toBe(true);

    const wildcard = await search(tokens.admin, 'q=%25_');
    expect(wildcard.status).toBe(200);
    expect(wildcard.body.data.total).toBe(0);
  });
});
