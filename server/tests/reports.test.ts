import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Prisma } from '@prisma/client';
import { prisma } from '../src/config/prisma.js';
import { app, login, resetDb, seedUser } from './helpers.js';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

function dayAgo(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(12, 0, 0, 0);
  return date;
}

function dayAhead(days: number): Date {
  return dayAgo(-days);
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
  return {
    admin,
    manager,
    employee,
    other,
    tokens: {
      admin: (await login('admin@example.com')).accessToken!,
      manager: (await login('manager@example.com')).accessToken!,
      employee: (await login('employee@example.com')).accessToken!,
      other: (await login('other@example.com')).accessToken!,
    },
  };
}

async function createClientRow(overrides: Partial<Prisma.ClientUncheckedCreateInput> & { companyName: string }) {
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
      status: 'IN_PROGRESS',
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
      startDate: dayAgo(2),
      dueDate: dayAhead(5),
      status: 'TODO',
      priority: 'MEDIUM',
      ...overrides,
    },
  });
}

function createDocumentRow(
  overrides: Partial<Prisma.DocumentUncheckedCreateInput> & {
    name: string;
    uploadedById: string;
  },
) {
  return prisma.document.create({
    data: {
      category: 'PROPOSAL',
      ...overrides,
    },
  });
}

interface Seed {
  team: Team;
  ids: Record<string, string>;
}

async function seedReportsData(): Promise<Seed> {
  const team = await setupTeam();

  const visibleClient = await createClientRow({
    companyName: 'Visible Ventures',
    contactName: 'Vera Visible',
    industry: 'Healthcare',
    createdAt: new Date(),
  });
  const hiddenClient = await createClientRow({
    companyName: 'Hidden Holdings',
    contactName: 'Hank Hidden',
    industry: 'Retail',
    createdAt: new Date(),
  });
  const oldClient = await createClientRow({
    companyName: 'Old Client Co',
    createdAt: dayAgo(40),
  });
  await prisma.clientAssignment.create({
    data: { clientId: visibleClient.id, userId: team.employee.id, assignedById: team.admin.id },
  });
  const archivedClient = await createClientRow({
    companyName: 'Archived Client Co',
    status: 'ARCHIVED',
    archivedAt: dayAgo(1),
  });

  const visibleProject = await createProjectRow({
    projectCode: 'RP-1',
    title: 'Visible project',
    clientId: visibleClient.id,
    createdById: team.admin.id,
    projectManagerId: team.employee.id,
    serviceCategory: 'Web development',
    estimatedBudget: 123456.78,
    actualCost: 50000,
    createdAt: dayAgo(2),
  });
  const hiddenProject = await createProjectRow({
    projectCode: 'RP-2',
    title: 'Hidden project',
    clientId: hiddenClient.id,
    createdById: team.admin.id,
    projectManagerId: team.other.id,
    serviceCategory: 'Branding',
    estimatedBudget: 900000,
    actualCost: 10000,
    createdAt: dayAgo(2),
  });
  await prisma.projectMember.create({
    data: { projectId: visibleProject.id, userId: team.employee.id, assignedById: team.admin.id },
  });

  const milestone1 = await prisma.milestone.create({
    data: {
      projectId: visibleProject.id,
      title: 'Discovery',
      sequence: 1,
      startDate: dayAgo(5),
      dueDate: dayAhead(2),
      status: 'COMPLETED',
      completedAt: dayAgo(1),
    },
  });
  await prisma.milestone.create({
    data: {
      projectId: visibleProject.id,
      title: 'Build',
      sequence: 2,
      startDate: dayAhead(1),
      dueDate: dayAhead(10),
      status: 'NOT_STARTED',
    },
  });

  await createTaskRow({
    projectId: visibleProject.id,
    milestoneId: milestone1.id,
    title: 'Visible done task',
    createdById: team.admin.id,
    assignedToId: team.employee.id,
    status: 'COMPLETED',
    completedAt: dayAgo(1),
    dueDate: dayAhead(1),
  });
  await createTaskRow({
    projectId: visibleProject.id,
    title: 'Visible open task',
    createdById: team.admin.id,
    assignedToId: team.employee.id,
    status: 'IN_PROGRESS',
  });
  await createTaskRow({
    projectId: hiddenProject.id,
    title: 'Hidden task',
    createdById: team.admin.id,
    assignedToId: team.other.id,
    status: 'TODO',
  });

  const visibleEnquiry = await prisma.enquiry.create({
    data: {
      title: 'Visible enquiry',
      companyName: 'Visible Ventures',
      contactName: 'Vera Visible',
      email: 'visible@example.com',
      phone: '+1 555 0102',
      requestedService: 'Website',
      source: 'REFERRAL',
      description: 'Visible enquiry description',
      status: 'QUALIFIED',
      assignedToId: team.employee.id,
      estimatedBudget: 200000,
      receivedAt: dayAgo(2),
      createdAt: dayAgo(2),
    },
  });
  await prisma.enquiry.create({
    data: {
      title: 'Hidden enquiry',
      companyName: 'Hidden Holdings',
      contactName: 'Hank Hidden',
      email: 'hidden@example.com',
      phone: '+1 555 0103',
      requestedService: 'Branding',
      source: 'WEBSITE',
      description: 'Hidden enquiry description',
      status: 'NEW',
      assignedToId: team.other.id,
      receivedAt: dayAgo(2),
      createdAt: dayAgo(2),
    },
  });

  await prisma.followUp.create({
    data: {
      title: 'Visible follow-up',
      clientId: visibleClient.id,
      assignedToId: team.employee.id,
      createdById: team.admin.id,
      status: 'PENDING',
      scheduledAt: dayAhead(1),
      createdAt: dayAgo(2),
    },
  });
  await prisma.followUp.create({
    data: {
      title: 'Hidden follow-up',
      clientId: hiddenClient.id,
      assignedToId: team.other.id,
      createdById: team.admin.id,
      status: 'PENDING',
      scheduledAt: dayAhead(1),
      createdAt: dayAgo(2),
    },
  });

  const visibleDoc = await createDocumentRow({
    name: 'Visible proposal',
    projectId: visibleProject.id,
    uploadedById: team.admin.id,
    createdAt: dayAgo(2),
  });
  await prisma.documentVersion.create({
    data: {
      documentId: visibleDoc.id,
      versionNumber: 1,
      originalFilename: 'visible-proposal.pdf',
      storageKey: `${randomUUID()}.pdf`,
      mimeType: 'application/pdf',
      fileSize: 2048,
      uploadedById: team.admin.id,
      createdAt: dayAgo(2),
    },
  });
  const hiddenDoc = await createDocumentRow({
    name: 'Hidden contract',
    projectId: hiddenProject.id,
    uploadedById: team.admin.id,
    createdAt: dayAgo(2),
  });
  await prisma.documentVersion.create({
    data: {
      documentId: hiddenDoc.id,
      versionNumber: 1,
      originalFilename: 'hidden-contract.pdf',
      storageKey: `${randomUUID()}.pdf`,
      mimeType: 'application/pdf',
      fileSize: 4096,
      uploadedById: team.admin.id,
      createdAt: dayAgo(2),
    },
  });
  const archivedDoc = await createDocumentRow({
    name: 'Archived proposal',
    projectId: visibleProject.id,
    uploadedById: team.admin.id,
    archivedAt: dayAgo(1),
    createdAt: dayAgo(2),
  });
  await prisma.documentVersion.create({
    data: {
      documentId: archivedDoc.id,
      versionNumber: 1,
      originalFilename: 'archived-proposal.pdf',
      storageKey: `${randomUUID()}.pdf`,
      mimeType: 'application/pdf',
      fileSize: 1024,
      uploadedById: team.admin.id,
      createdAt: dayAgo(2),
    },
  });

  return {
    team,
    ids: {
      visibleClient: visibleClient.id,
      hiddenClient: hiddenClient.id,
      oldClient: oldClient.id,
      archivedClient: archivedClient.id,
      visibleProject: visibleProject.id,
      hiddenProject: hiddenProject.id,
      visibleEnquiry: visibleEnquiry.id,
      visibleDoc: visibleDoc.id,
      hiddenDoc: hiddenDoc.id,
    },
  };
}

function getReport(token: string, path: string) {
  return request(app).get(path).set('Authorization', `Bearer ${token}`);
}

function binaryParser(res: NodeJS.ReadableStream, callback: (err: Error | null, body?: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

describe('Report catalogue, preview and exports', () => {
  it('lists all reports, returns a preview and exports CSV and PDF with metadata', async () => {
    const { team, ids } = await seedReportsData();

    const types = await getReport(team.tokens.admin, '/api/reports/types');
    expect(types.status).toBe(200);
    expect(types.body.data.types).toHaveLength(10);
    expect(types.body.data.types.map((t: { type: string }) => t.type)).toContain('financial-summary');

    const preview = await getReport(team.tokens.admin, '/api/reports/client-directory/preview');
    expect(preview.status).toBe(200);
    const report = preview.body.data.report;
    expect(report.title).toBe('Client directory');
    expect(Number.isNaN(Date.parse(report.generatedAt))).toBe(false);
    expect(report.filtersSummary).toContain('Dates: all time');
    expect(report.columns.map((c: { label: string }) => c.label)).toContain('Company');
    expect(report.rows).toHaveLength(3); // visible, hidden, old (archived excluded)
    expect(report.rows.map((r: { cells: { companyName: string } }) => r.cells.companyName)).toEqual([
      'Hidden Holdings',
      'Old Client Co',
      'Visible Ventures',
    ]);

    const csv = await getReport(team.tokens.admin, '/api/reports/client-directory/export?format=csv');
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toContain('attachment; filename="client-directory-report-');
    expect(csv.text.charCodeAt(0)).toBe(0xfeff); // UTF-8 BOM
    expect(csv.text).toContain('Report,Client directory');
    expect(csv.text).toContain('Generated,');
    expect(csv.text).toContain('Filters,Dates: all time');
    expect(csv.text).toContain('Company,Contact,Email,Phone,Industry,Location,Status,Created');
    expect(csv.text).toContain('Visible Ventures');
    expect(csv.text).not.toContain('Archived Client Co');
    expect(ids.visibleClient).toBeDefined();

    // PDF export uses the same report data.
    const pdf = await request(app)
      .get('/api/reports/financial-summary/export?format=pdf')
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .buffer(true)
      .parse(binaryParser);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('.pdf');
    const pdfBuffer = pdf.body as Buffer;
    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdfBuffer.length).toBeGreaterThan(1000);

    // Financial report formats money in INR and does not claim revenue.
    const financial = await getReport(team.tokens.admin, '/api/reports/financial-summary/preview');
    expect(financial.status).toBe(200);
    const financialReport = financial.body.data.report;
    expect(financialReport.rows.find((r: { id: string }) => r.id === ids.visibleProject).cells.estimatedBudget).toBe(
      'INR 1,23,456.78',
    );
    expect(financialReport.summary).toContainEqual({ label: 'Confirmed revenue', value: 'Not tracked' });
    expect(financialReport.notes.join(' ')).toContain('not revenue');

    const financialCsv = await getReport(team.tokens.admin, '/api/reports/financial-summary/export?format=csv');
    expect(financialCsv.text).toContain('INR 1,23,456.78');
    expect(financialCsv.text).toContain('Confirmed revenue,Not tracked');
  });

  it('escapes CSV cells and guards against spreadsheet formula injection', async () => {
    const team = await setupTeam();
    await createClientRow({
      companyName: 'Acme, "Best" Co',
      contactName: '=SUM(A1:A2)',
      phone: '+1 555 0100',
    });
    const csv = await getReport(team.tokens.admin, '/api/reports/client-directory/export?format=csv');
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('"Acme, ""Best"" Co"');
    expect(csv.text).toContain("'=SUM(A1:A2)");
    expect(csv.text).toContain("'+1 555 0100");
  });
});

describe('Report filters, selection and validation', () => {
  it('applies date, status, archive and record selection filters', async () => {
    const { team, ids } = await seedReportsData();
    const today = localDateKey(new Date());

    const todayClients = await getReport(
      team.tokens.admin,
      `/api/reports/client-directory/preview?from=${today}&to=${today}`,
    );
    expect(todayClients.status).toBe(200);
    expect(
      todayClients.body.data.report.rows.some((r: { id: string }) => r.id === ids.oldClient),
    ).toBe(false);

    const selected = await getReport(
      team.tokens.admin,
      `/api/reports/client-directory/preview?ids=${ids.visibleClient}`,
    );
    expect(selected.status).toBe(200);
    expect(selected.body.data.report.rows).toHaveLength(1);
    expect(selected.body.data.report.rows[0].cells.companyName).toBe('Visible Ventures');

    const selectedCsv = await getReport(
      team.tokens.admin,
      `/api/reports/client-directory/export?format=csv&ids=${ids.visibleClient}`,
    );
    expect(selectedCsv.text).toContain('Visible Ventures');
    expect(selectedCsv.text).not.toContain('Hidden Holdings');
    expect(selectedCsv.text).not.toContain('Old Client Co');
    expect(selectedCsv.text).toContain('Clients,1');

    const docsActive = await getReport(team.tokens.admin, '/api/reports/document-inventory/preview');
    expect(docsActive.body.data.report.rows).toHaveLength(2);
    const docsAll = await getReport(
      team.tokens.admin,
      '/api/reports/document-inventory/preview?includeArchived=true',
    );
    expect(docsAll.body.data.report.rows).toHaveLength(3);
    expect(
      docsAll.body.data.report.rows.some((r: { cells: { archived: string } }) => r.cells.archived === 'Yes'),
    ).toBe(true);

    const docsCategory = await getReport(
      team.tokens.admin,
      '/api/reports/document-inventory/preview?category=PROPOSAL',
    );
    expect(docsCategory.body.data.report.rows).toHaveLength(2);

    const progress = await getReport(team.tokens.admin, '/api/reports/project-progress/preview');
    const row = progress.body.data.report.rows.find((r: { id: string }) => r.id === ids.visibleProject);
    expect(row.cells).toMatchObject({
      milestonesCompleted: '1 / 2',
      milestoneCompletionRate: '50%',
      tasksCompleted: '1 / 2',
      taskProgress: '50%',
    });
  });

  it('rejects invalid filters, formats and parameters', async () => {
    const { team } = await seedReportsData();
    const admin = team.tokens.admin;

    expect((await getReport(admin, '/api/reports/nope/preview')).status).toBe(400);
    expect((await getReport(admin, '/api/reports/client-directory/preview?status=DONE')).status).toBe(400);
    expect((await getReport(admin, '/api/reports/client-directory/preview?category=CONTRACT')).status).toBe(400);
    expect(
      (await getReport(admin, '/api/reports/client-directory/preview?includeArchived=true')).status,
    ).toBe(200); // Supported for the client directory.
    expect((await getReport(admin, '/api/reports/task-status/preview?includeArchived=true')).status).toBe(400);
    expect(
      (await getReport(admin, '/api/reports/client-directory/preview?projectId=not-a-uuid')).status,
    ).toBe(400);
    expect((await getReport(admin, '/api/reports/client-directory/preview?ids=not-a-uuid')).status).toBe(400);
    expect(
      (await getReport(admin, '/api/reports/client-directory/preview?from=2026-12-10&to=2026-12-01')).status,
    ).toBe(400);
    expect((await getReport(admin, '/api/reports/client-directory/preview?from=2026-02-30')).status).toBe(400);
    expect((await getReport(admin, '/api/reports/client-directory/export?format=xml')).status).toBe(400);
    expect((await request(app).get('/api/reports/client-directory/preview')).status).toBe(401);
    expect((await request(app).get('/api/reports/client-directory/export?format=pdf')).status).toBe(401);
    expect((await request(app).get('/api/reports/types')).status).toBe(401);
  });
});

describe('Report access control across roles', () => {
  it('hides records the caller cannot access in previews and exports', async () => {
    const { team, ids } = await seedReportsData();
    const employee = team.tokens.employee;

    const clients = await getReport(employee, '/api/reports/client-directory/preview');
    expect(clients.body.data.report.rows.map((r: { cells: { companyName: string } }) => r.cells.companyName)).toEqual([
      'Visible Ventures',
    ]);

    const enquiries = await getReport(employee, '/api/reports/enquiry-summary/preview');
    expect(enquiries.body.data.report.rows.map((r: { cells: { title: string } }) => r.cells.title)).toEqual([
      'Visible enquiry',
    ]);

    const projects = await getReport(employee, '/api/reports/project-overview/preview');
    expect(projects.body.data.report.rows.map((r: { cells: { projectCode: string } }) => r.cells.projectCode)).toEqual([
      'RP-1',
    ]);

    const tasks = await getReport(employee, '/api/reports/task-status/preview');
    expect(tasks.body.data.report.rows.map((r: { cells: { title: string } }) => r.cells.title)).toEqual([
      'Visible done task',
      'Visible open task',
    ]);

    const followUps = await getReport(employee, '/api/reports/follow-up-summary/preview');
    expect(followUps.body.data.report.rows.map((r: { cells: { title: string } }) => r.cells.title)).toEqual([
      'Visible follow-up',
    ]);

    const documents = await getReport(employee, '/api/reports/document-inventory/preview');
    expect(documents.body.data.report.rows.map((r: { cells: { name: string } }) => r.cells.name)).toEqual([
      'Visible proposal',
    ]);

    const financial = await getReport(employee, '/api/reports/financial-summary/preview');
    expect(financial.body.data.report.rows).toHaveLength(1);
    expect(financial.body.data.report.rows[0].cells.estimatedBudget).toBe('INR 1,23,456.78');
    expect(financial.body.data.report.rows[0].cells.estimatedBudget).not.toContain('9,00,000');

    const teamReport = await getReport(employee, '/api/reports/team-workload/preview');
    expect(teamReport.status).toBe(200);
    expect(teamReport.body.data.report.rows).toHaveLength(1);
    expect(teamReport.body.data.report.rows[0].cells.member).toBe('Eve Employee');
    expect(teamReport.body.data.report.summary).toContainEqual({ label: 'Members', value: '1' });
    expect(teamReport.body.data.report.notes.join(' ')).toContain('only your own row');

    const adminTeam = await getReport(team.tokens.admin, '/api/reports/team-workload/preview');
    expect(adminTeam.body.data.report.rows).toHaveLength(4);

    // Trying to select a hidden record returns nothing.
    const hiddenSelection = await getReport(
      employee,
      `/api/reports/project-overview/export?format=csv&ids=${ids.hiddenProject}`,
    );
    expect(hiddenSelection.status).toBe(200);
    expect(hiddenSelection.text).not.toContain('Hidden project');
    expect(hiddenSelection.text).toContain('Projects,0');

    // CSV exports for the employee contain only accessible records.
    const csvPaths = [
      '/api/reports/enquiry-summary/export?format=csv',
      '/api/reports/project-overview/export?format=csv',
      '/api/reports/follow-up-summary/export?format=csv',
      '/api/reports/document-inventory/export?format=csv',
    ];
    for (const path of csvPaths) {
      const res = await getReport(employee, path);
      expect(res.status).toBe(200);
      expect(res.text).not.toContain('Hidden');
      expect(res.text).not.toContain('Omar Other');
    }
    const visibleCsv = await getReport(employee, '/api/reports/enquiry-summary/export?format=csv');
    expect(visibleCsv.text).toContain('Visible enquiry');
  });
});
