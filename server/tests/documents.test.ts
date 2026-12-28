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

function dayAt(offsetDays: number, hour = 12): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

async function createClient(token: string, companyName = 'Harbor Dental') {
  const res = await request(app)
    .post('/api/clients')
    .set('Authorization', `Bearer ${token}`)
    .send({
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
      projectCode: `D-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      clientId,
      startDate: dayAt(0),
      deadline: dayAt(30),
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
      startDate: dayAt(0),
      dueDate: dayAt(5),
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data.task.id as string;
}

function pdf(content = 'hello'): Buffer {
  return Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from(content)]);
}

interface UploadFile {
  buffer: Buffer;
  filename: string;
  contentType: string;
}

function upload(
  token: string,
  path: string,
  fields: Record<string, string> = {},
  file?: UploadFile,
) {
  let req = request(app).post(path);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
  if (file) req = req.attach('file', file.buffer, { filename: file.filename, contentType: file.contentType });
  return req;
}

const samplePdf = (content = 'hello'): UploadFile => ({
  buffer: pdf(content),
  filename: 'contract.pdf',
  contentType: 'application/pdf',
});

describe('Document upload and validation', () => {
  it('uploads a document, stores it privately and downloads and previews it', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);

    const res = await upload(
      team.tokens.admin,
      '/api/documents',
      { name: 'Signed contract', description: 'Signed by both parties', category: 'CONTRACT', clientId },
      samplePdf('signed'),
    );
    expect(res.status).toBe(201);
    const document = res.body.data.document;
    expect(document.name).toBe('Signed contract');
    expect(document.category).toBe('CONTRACT');
    expect(document.client.id).toBe(clientId);
    expect(document.uploadedBy.id).toBe(team.admin.id);
    expect(document.description).toBe('Signed by both parties');
    expect(document.versionCount).toBe(1);
    expect(document.latestVersionNumber).toBe(1);
    expect(document.fileExtension).toBe('pdf');
    expect(document.mimeType).toBe('application/pdf');
    expect(document.fileSize).toBe(pdf('signed').length);
    expect(document.previewable).toBe(true);
    expect(document.latestVersion.originalFilename).toBe('contract.pdf');
    expect(document.versions).toHaveLength(1);
    expect(document.versions[0].versionNumber).toBe(1);
    // No storage key or physical path is exposed anywhere in the response.
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('storageKey');
    expect(body).not.toContain('storage/documents');
    expect(body).not.toContain('test-documents');

    // Download returns the original bytes and an attachment disposition.
    const download = await request(app)
      .get(`/api/documents/${document.id}/download`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain('application/pdf');
    expect(download.headers['content-disposition']).toContain('attachment');
    expect(download.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(download.body as Buffer, pdf('signed'))).toBe(0);

    // PDF is safe to preview inline.
    const preview = await upload(team.tokens.admin, '/api/documents', { clientId }, {
      ...samplePdf(),
      filename: 'preview.pdf',
    });
    expect(preview.status).toBe(201);
    const previewRes = await request(app)
      .get(`/api/documents/${preview.body.data.document.id}/preview`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers['content-disposition']).toContain('inline');

    // Name defaults to the filename when omitted.
    const noName = await upload(
      team.tokens.admin,
      '/api/documents',
      { clientId },
      { buffer: Buffer.from('plain text report'), filename: 'notes.txt', contentType: 'text/plain' },
    );
    expect(noName.status).toBe(201);
    expect(noName.body.data.document.name).toBe('notes');
    expect(noName.body.data.document.mimeType).toBe('text/plain');

    // Documents linked to business records; the stored file exists outside the client folder.
    const versions = await prisma.documentVersion.findMany();
    expect(versions).toHaveLength(3);
    expect(versions.every((version) => /^[0-9a-f-]{36}\.[a-z0-9]+$/.test(version.storageKey))).toBe(true);
  });

  it('rejects bad files, sizes, roles, associations and inactive access', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);

    // No file, no association, bad extension, bad signature, bad MIME, empty file.
    expect((await upload(team.tokens.admin, '/api/documents', { clientId })).status).toBe(400);
    expect((await upload(team.tokens.admin, '/api/documents', {}, samplePdf())).status).toBe(400);
    expect(
      (
        await upload(team.tokens.admin, '/api/documents', { clientId }, {
          buffer: Buffer.from('MZ executable'),
          filename: 'virus.exe',
          contentType: 'application/octet-stream',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await upload(team.tokens.admin, '/api/documents', { clientId }, {
          buffer: Buffer.from('not a pdf'),
          filename: 'fake.pdf',
          contentType: 'application/pdf',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await upload(team.tokens.admin, '/api/documents', { clientId }, {
          buffer: pdf(),
          filename: 'contract.pdf',
          contentType: 'image/png',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await upload(team.tokens.admin, '/api/documents', { clientId }, {
          buffer: Buffer.alloc(0),
          filename: 'empty.pdf',
          contentType: 'application/pdf',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await upload(team.tokens.admin, '/api/documents', { clientId }, {
          buffer: Buffer.from('text with null\0inside'),
          filename: 'notes.txt',
          contentType: 'text/plain',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await upload(team.tokens.admin, '/api/documents', { clientId }, {
          buffer: Buffer.from('PK\u0003\u0004 zip content'),
          filename: 'archive.zip',
          contentType: 'application/zip',
        })
      ).status,
    ).toBe(201);

    // Bad associations.
    expect(
      (
        await upload(team.tokens.admin, '/api/documents', {
          clientId: '00000000-0000-0000-0000-000000000000',
        }, samplePdf())
      ).status,
    ).toBe(400);
    expect(
      (await upload(team.tokens.admin, '/api/documents', { clientId: 'not-a-uuid' }, samplePdf())).status,
    ).toBe(400);
    const projectId = await createProject(team.tokens.admin, clientId);
    const otherProjectId = await createProject(team.tokens.admin, clientId);
    const taskId = await createTask(team.tokens.admin, projectId);
    expect(
      (
        await upload(team.tokens.admin, '/api/documents', { projectId, taskId }, samplePdf())
      ).status,
    ).toBe(201);
    expect(
      (
        await upload(team.tokens.admin, '/api/documents', { projectId: otherProjectId, taskId }, samplePdf())
      ).status,
    ).toBe(400);

    // Auth and roles.
    expect((await upload('', '/api/documents', { clientId }, samplePdf())).status).toBe(401);
    // Employee can upload only to records they can access.
    expect((await upload(team.tokens.employee, '/api/documents', { clientId }, samplePdf())).status).toBe(403);
    expect(
      (await upload(team.tokens.employee, '/api/documents', { projectId }, samplePdf())).status,
    ).toBe(403);
    await request(app)
      .put(`/api/projects/${projectId}/team`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ memberIds: [team.employee.id] });
    const employeeUpload = await upload(
      team.tokens.employee,
      '/api/documents',
      { projectId, name: 'Design brief' },
      samplePdf(),
    );
    expect(employeeUpload.status).toBe(201);
    expect(employeeUpload.body.data.document.uploadedBy.id).toBe(team.employee.id);

    // Unknown api route still returns 404.
    expect((await request(app).get('/api/does-not-exist')).status).toBe(404);

    // Upload size limit: 25 MB + 1 byte.
    const ids = await prisma.document.count();
    expect(ids).toBeGreaterThan(0);
  });

  it('rejects a file over the configured size limit', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const big = Buffer.alloc(25 * 1024 * 1024 + 16);
    big.write('%PDF-1.4\n', 0, 'latin1');
    const res = await upload(team.tokens.admin, '/api/documents', { clientId }, {
      buffer: big,
      filename: 'big.pdf',
      contentType: 'application/pdf',
    });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(await prisma.document.count()).toBe(0);
  });

  it('supports all listed file types including legacy office and zip signatures', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const files: UploadFile[] = [
      { buffer: pdf(), filename: 'a.pdf', contentType: 'application/pdf' },
      { buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]), filename: 'b.doc', contentType: 'application/msword' },
      { buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]), filename: 'c.xls', contentType: 'application/vnd.ms-excel' },
      { buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]), filename: 'd.ppt', contentType: 'application/vnd.ms-powerpoint' },
      { buffer: Buffer.from('PK\u0003\u0004docx'), filename: 'e.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
      { buffer: Buffer.from('PK\u0003\u0004xlsx'), filename: 'f.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { buffer: Buffer.from('PK\u0003\u0004pptx'), filename: 'g.pptx', contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
      { buffer: Buffer.from('PK\u0003\u0004zip'), filename: 'h.zip', contentType: 'application/zip' },
      { buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]), filename: 'i.png', contentType: 'image/png' },
      { buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]), filename: 'j.jpg', contentType: 'image/jpeg' },
      { buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]), filename: 'k.jpeg', contentType: 'image/jpeg' },
      { buffer: Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8'), filename: 'l.webp', contentType: 'image/webp' },
      { buffer: Buffer.from('plain text'), filename: 'm.txt', contentType: 'text/plain' },
      { buffer: Buffer.from('a,b\n1,2'), filename: 'n.csv', contentType: 'text/csv' },
    ];
    for (const file of files) {
      const res = await upload(team.tokens.admin, '/api/documents', { clientId }, file);
      expect(res.status, file.filename).toBe(201);
    }
    // DOCX cannot be previewed inline.
    const docx = await prisma.document.findFirstOrThrow({
      where: { versions: { some: { originalFilename: 'e.docx' } } },
    });
    const preview = await request(app)
      .get(`/api/documents/${docx.id}/preview`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(preview.status).toBe(400);
  });
});

describe('Document access control and association', () => {
  it('limits employee access to documents linked to records they can access', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const projectId = await createProject(team.tokens.admin, clientId);
    const taskId = await createTask(team.tokens.admin, projectId);
    await request(app)
      .put(`/api/projects/${projectId}/team`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ memberIds: [team.employee.id] });

    const clientDoc = await upload(team.tokens.admin, '/api/documents', { clientId }, samplePdf());
    const projectDoc = await upload(team.tokens.admin, '/api/documents', { projectId }, samplePdf());
    const taskDoc = await upload(team.tokens.admin, '/api/documents', { taskId }, samplePdf());
    const clientDocId = clientDoc.body.data.document.id as string;
    const projectDocId = projectDoc.body.data.document.id as string;
    const taskDocId = taskDoc.body.data.document.id as string;

    // Employee is a project member, not a client assignee.
    const employeeList = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(employeeList.status).toBe(200);
    const visibleIds = (employeeList.body.data as { id: string }[]).map((doc) => doc.id).sort();
    expect(visibleIds).toEqual([projectDocId, taskDocId].sort());

    // Knowing the id does not grant access.
    expect(
      (
        await request(app)
          .get(`/api/documents/${clientDocId}`)
          .set('Authorization', `Bearer ${team.tokens.employee}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/documents/${clientDocId}/download`)
          .set('Authorization', `Bearer ${team.tokens.employee}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/documents/${projectDocId}`)
          .set('Authorization', `Bearer ${team.tokens.employee}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/documents/${projectDocId}/download`)
          .set('Authorization', `Bearer ${team.tokens.employee}`)
      ).status,
    ).toBe(200);

    // Another employee with no access cannot see or download anything.
    const otherList = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${team.tokens.other}`);
    expect(otherList.status).toBe(200);
    expect(otherList.body.data).toHaveLength(0);
    expect(
      (
        await request(app)
          .get(`/api/documents/${projectDocId}`)
          .set('Authorization', `Bearer ${team.tokens.other}`)
      ).status,
    ).toBe(403);

    // Project document linked to the task is found by task filter.
    const byTask = await request(app)
      .get(`/api/documents?taskId=${taskId}`)
      .set('Authorization', `Bearer ${team.tokens.employee}`);
    expect(byTask.status).toBe(200);
    expect(byTask.body.data).toHaveLength(1);
    expect(byTask.body.data[0].id).toBe(taskDocId);

    // Assigning the client also exposes the client document.
    await request(app)
      .put(`/api/clients/${clientId}/assignments`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ userIds: [team.employee.id] });
    expect(
      (
        await request(app)
          .get(`/api/documents/${clientDocId}`)
          .set('Authorization', `Bearer ${team.tokens.employee}`)
      ).status,
    ).toBe(200);

    // Unknown ids.
    expect(
      (
        await request(app)
          .get('/api/documents/00000000-0000-0000-0000-000000000000')
          .set('Authorization', `Bearer ${team.tokens.admin}`)
      ).status,
    ).toBe(404);
    expect(
      (await request(app).get('/api/documents/not-a-uuid').set('Authorization', `Bearer ${team.tokens.admin}`)).status,
    ).toBe(400);
  });
});

describe('Document versioning, metadata, archive and listing', () => {
  it('creates sequential versions, keeps old versions downloadable and blocks duplicates', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const created = await upload(
      team.tokens.admin,
      '/api/documents',
      { clientId, name: 'Proposal', description: 'First draft' },
      { ...samplePdf('version one'), filename: 'proposal-v1.pdf' },
    );
    const id = created.body.data.document.id as string;

    const v2 = await upload(
      team.tokens.manager,
      `/api/documents/${id}/versions`,
      { description: 'Updated pricing' },
      { ...samplePdf('version two'), filename: 'proposal-v2.pdf' },
    );
    expect(v2.status).toBe(201);
    const v3 = await upload(
      team.tokens.manager,
      `/api/documents/${id}/versions`,
      { description: 'Final' },
      { ...samplePdf('version three'), filename: 'proposal-v3.pdf' },
    );
    expect(v3.status).toBe(201);
    const document = v3.body.data.document;
    expect(document.versionCount).toBe(3);
    expect(document.latestVersionNumber).toBe(3);
    expect(document.latestVersion.versionNumber).toBe(3);
    expect(document.latestVersion.originalFilename).toBe('proposal-v3.pdf');
    expect(document.latestVersion.fileSize).toBe(pdf('version three').length);
    expect(document.latestVersion.mimeType).toBe('application/pdf');
    expect(document.latestVersion.uploadedBy.id).toBe(team.manager.id);
    expect(document.latestVersion.description).toBe('Final');
    expect(document.versions.map((v: { versionNumber: number }) => v.versionNumber)).toEqual([3, 2, 1]);
    expect(new Set(document.versions.map((v: { id: string }) => v.id)).size).toBe(3);

    const versionsList = await request(app)
      .get(`/api/documents/${id}/versions`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(versionsList.status).toBe(200);
    expect(versionsList.body.data.versions).toHaveLength(3);

    // Historical version remains accessible and returns its own bytes.
    const firstVersion = document.versions.find((v: { versionNumber: number }) => v.versionNumber === 1);
    const old = await request(app)
      .get(`/api/documents/${id}/download?versionId=${firstVersion.id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    expect(old.status).toBe(200);
    expect(Buffer.compare(old.body as Buffer, pdf('version one'))).toBe(0);
    expect(old.headers['content-disposition']).toContain('proposal-v1.pdf');

    // A version id from another document is rejected.
    const otherDoc = await upload(team.tokens.admin, '/api/documents', { clientId }, samplePdf());
    const badVersion = await request(app)
      .get(`/api/documents/${id}/download?versionId=${otherDoc.body.data.document.latestVersion.id}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(badVersion.status).toBe(404);

    // Version upload rejects a bad file and unknown document.
    expect(
      (
        await upload(team.tokens.admin, `/api/documents/${id}/versions`, {}, {
          buffer: Buffer.from('bad'),
          filename: 'bad.pdf',
          contentType: 'application/pdf',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await upload(
          team.tokens.admin,
          '/api/documents/00000000-0000-0000-0000-000000000000/versions',
          {},
          samplePdf(),
        )
      ).status,
    ).toBe(404);
    // Version count stayed 3 after the failed attempts.
    const afterFail = await prisma.documentVersion.count({ where: { documentId: id } });
    expect(afterFail).toBe(3);
  });

  it('edits metadata, filters, sorts, paginates, archives and restores', async () => {
    const team = await setupTeam();
    const clientId = await createClient(team.tokens.admin);
    const client2 = await createClient(team.tokens.admin, 'Northwind Labs');
    const projectId = await createProject(team.tokens.admin, clientId);
    const taskId = await createTask(team.tokens.admin, projectId);

    const a = await upload(
      team.tokens.admin,
      '/api/documents',
      { clientId, name: 'Alpha contract', category: 'CONTRACT' },
      samplePdf(),
    );
    const b = await upload(
      team.tokens.manager,
      '/api/documents',
      { clientId: client2, name: 'Beta report', category: 'REPORT' },
      samplePdf(),
    );
    const c = await upload(
      team.tokens.admin,
      '/api/documents',
      { projectId, taskId, name: 'Gamma design', category: 'DESIGN' },
      samplePdf(),
    );
    const aId = a.body.data.document.id as string;
    const bId = b.body.data.document.id as string;
    const cId = c.body.data.document.id as string;

    // Metadata edit (also clears and resets associations).
    const edited = await request(app)
      .patch(`/api/documents/${aId}`)
      .set('Authorization', `Bearer ${team.tokens.manager}`)
      .send({
        name: 'Alpha contract (revised)',
        description: 'Updated description',
        category: 'DELIVERABLE',
        clientId: null,
        projectId,
      });
    expect(edited.status).toBe(200);
    expect(edited.body.data.document.name).toBe('Alpha contract (revised)');
    expect(edited.body.data.document.category).toBe('DELIVERABLE');
    expect(edited.body.data.document.client).toBeNull();
    expect(edited.body.data.document.project.id).toBe(projectId);

    // Clearing the last association is rejected.
    const clearAll = await request(app)
      .patch(`/api/documents/${aId}`)
      .set('Authorization', `Bearer ${team.tokens.admin}`)
      .send({ projectId: null });
    expect(clearAll.status).toBe(400);
    // Empty update, extra fields and bad values.
    expect(
      (await request(app).patch(`/api/documents/${aId}`).set('Authorization', `Bearer ${team.tokens.admin}`).send({}))
        .status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(`/api/documents/${aId}`)
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ category: 'UNKNOWN' })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(`/api/documents/${aId}`)
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ uploadedById: team.employee.id })
      ).status,
    ).toBe(400);
    // Employees cannot edit metadata.
    expect(
      (
        await request(app)
          .patch(`/api/documents/${aId}`)
          .set('Authorization', `Bearer ${team.tokens.employee}`)
          .send({ name: 'Employee edit' })
      ).status,
    ).toBe(403);

    // Filters, search, sorting and pagination.
    const list = (query: string, token = team.tokens.admin) =>
      request(app).get(`/api/documents${query}`).set('Authorization', `Bearer ${token}`);
    expect((await list('?category=REPORT')).body.data.map((d: { id: string }) => d.id)).toEqual([bId]);
    expect((await list(`?clientId=${client2}`)).body.data.map((d: { id: string }) => d.id)).toEqual([bId]);
    expect((await list(`?projectId=${projectId}`)).body.data.map((d: { id: string }) => d.id).sort()).toEqual(
      [aId, cId].sort(),
    );
    expect((await list(`?taskId=${taskId}`)).body.data.map((d: { id: string }) => d.id)).toEqual([cId]);
    expect((await list('?uploadedById=me')).body.data.map((d: { id: string }) => d.id).sort()).toEqual(
      [aId, cId].sort(),
    );
    expect((await list(`?uploadedById=${team.manager.id}`)).body.data.map((d: { id: string }) => d.id)).toEqual([
      bId,
    ]);
    expect((await list('?search=Gamma')).body.data.map((d: { id: string }) => d.id)).toEqual([cId]);
    expect((await list('?search=Northwind')).body.data.map((d: { id: string }) => d.id)).toEqual([bId]);
    const sorted = await list('?sortBy=name&sortOrder=asc');
    expect(sorted.body.data.map((d: { name: string }) => d.name)).toEqual([
      'Alpha contract (revised)',
      'Beta report',
      'Gamma design',
    ]);
    const paged = await list('?pageSize=1&page=2&sortBy=name&sortOrder=asc');
    expect(paged.body.data).toHaveLength(1);
    expect(paged.body.meta).toMatchObject({ page: 2, pageSize: 1, total: 3, totalPages: 3 });

    // Archive and restore.
    const archived = await request(app)
      .patch(`/api/documents/${bId}/archive`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(archived.status).toBe(200);
    expect(archived.body.data.document.archivedAt).not.toBeNull();
    expect((await list('')).body.meta.total).toBe(2);
    expect((await list('?archived=true')).body.data.map((d: { id: string }) => d.id)).toEqual([bId]);
    expect((await list('?includeArchived=true')).body.meta.total).toBe(3);
    // Archived documents block edits and new versions.
    expect(
      (
        await request(app)
          .patch(`/api/documents/${bId}`)
          .set('Authorization', `Bearer ${team.tokens.admin}`)
          .send({ name: 'Should fail' })
      ).status,
    ).toBe(409);
    expect(
      (
        await upload(team.tokens.admin, `/api/documents/${bId}/versions`, {}, samplePdf())
      ).status,
    ).toBe(409);
    // Employee cannot archive or restore.
    expect(
      (
        await request(app)
          .patch(`/api/documents/${bId}/restore`)
          .set('Authorization', `Bearer ${team.tokens.employee}`)
      ).status,
    ).toBe(403);
    const restored = await request(app)
      .patch(`/api/documents/${bId}/restore`)
      .set('Authorization', `Bearer ${team.tokens.admin}`);
    expect(restored.status).toBe(200);
    expect(restored.body.data.document.archivedAt).toBeNull();
    expect((await list('')).body.meta.total).toBe(3);
  });
});
