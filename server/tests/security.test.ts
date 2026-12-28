import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/prisma.js';
import {
  acquireJobLock,
  newLockOwner,
  releaseJobLock,
  withJobLock,
} from '../src/services/jobLock.js';
import { app, getRefreshCookie, login, resetDb, seedUser } from './helpers.js';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

function authGet(path: string, token: string) {
  return request(app).get(path).set('Authorization', `Bearer ${token}`);
}

describe('Reminder job lock', () => {
  it('lets only one owner hold a lock and ignores releases from other owners', async () => {
    const ownerA = newLockOwner();
    const ownerB = newLockOwner();

    expect(await acquireJobLock('test-lock', ownerA, 60_000)).toBe(true);
    expect(await acquireJobLock('test-lock', ownerB, 60_000)).toBe(false);

    // A different owner cannot release the lock.
    await releaseJobLock('test-lock', ownerB);
    expect(await acquireJobLock('test-lock', ownerB, 60_000)).toBe(false);

    await releaseJobLock('test-lock', ownerA);
    expect(await acquireJobLock('test-lock', ownerB, 60_000)).toBe(true);
    await releaseJobLock('test-lock', ownerB);
  });

  it('takes over a lock whose lease has expired', async () => {
    expect(await acquireJobLock('lease-lock', 'owner-a', -1_000)).toBe(true);
    expect(await acquireJobLock('lease-lock', 'owner-b', 60_000)).toBe(true);
    expect(await acquireJobLock('lease-lock', 'owner-a', 60_000)).toBe(false);
    await releaseJobLock('lease-lock', 'owner-b');
  });

  it('runs a job once when two workers race and always releases the lock', async () => {
    let runs = 0;
    const work = async () => {
      runs += 1;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return 'done';
    };

    const [first, second] = await Promise.all([
      withJobLock('race-lock', newLockOwner(), 60_000, work),
      withJobLock('race-lock', newLockOwner(), 60_000, work),
    ]);
    expect(runs).toBe(1);
    expect([first.acquired, second.acquired].filter(Boolean)).toHaveLength(1);
    expect(first.result ?? second.result).toBe('done');

    // The lock is free again after the run.
    const third = await withJobLock('race-lock', newLockOwner(), 60_000, async () => 'again');
    expect(third).toEqual({ acquired: true, result: 'again' });

    // A failing job also releases the lock.
    await expect(
      withJobLock('race-lock', newLockOwner(), 60_000, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const afterFailure = await withJobLock('race-lock', newLockOwner(), 60_000, async () => 'ok');
    expect(afterFailure.acquired).toBe(true);
  });
});

describe('Authentication security', () => {
  it('allows only one of two concurrent refreshes with the same token', async () => {
    await seedUser({ email: 'admin@example.com', role: 'ADMIN' });
    const session = await login('admin@example.com');
    expect(session.cookie).toBeDefined();

    const [first, second] = await Promise.all([
      request(app).post('/api/auth/refresh').set('Cookie', session.cookie!),
      request(app).post('/api/auth/refresh').set('Cookie', session.cookie!),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 401]);
    expect(getRefreshCookie(first) ?? getRefreshCookie(second)).toBeDefined();
    expect([first.body, second.body].some((b) => b?.success === false)).toBe(true);

    // Reusing the rotated token again still fails.
    const reuse = await request(app).post('/api/auth/refresh').set('Cookie', session.cookie!);
    expect(reuse.status).toBe(401);
    // Only the one rotated session remains active.
    expect(await prisma.session.count()).toBe(1);
  });

  it('returns 413 for oversized bodies and 400 for malformed JSON', async () => {
    const oversized = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@b.example', password: 'x'.repeat(150_000) }));
    expect(oversized.status).toBe(413);
    expect(oversized.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    const malformed = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "broken"');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('sets security headers and refuses unknown CORS origins', async () => {
    const health = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(health.status).toBe(200);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(health.headers['content-security-policy']).toBeDefined();
    expect(health.headers['x-powered-by']).toBeUndefined();
    expect(health.headers['access-control-allow-origin']).toBeUndefined();

    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
  });
});

describe('Document and notification access control', () => {
  async function seedAccessData() {
    const admin = await seedUser({ email: 'admin@example.com', role: 'ADMIN', name: 'Ada Admin' });
    const employee = await seedUser({ email: 'employee@example.com', role: 'EMPLOYEE', name: 'Eve Employee' });
    const adminToken = (await login('admin@example.com')).accessToken!;
    const employeeToken = (await login('employee@example.com')).accessToken!;

    const client = await prisma.client.create({
      data: {
        companyName: 'Access Co',
        companyNameNormalized: 'access co',
        contactName: 'Ann Access',
        email: 'ann@access.example',
        phone: '+1 555 0120',
        status: 'ACTIVE',
      },
    });
    const visibleProject = await prisma.project.create({
      data: {
        projectCode: 'AC-1',
        title: 'Visible access project',
        clientId: client.id,
        createdById: admin.id,
        projectManagerId: employee.id,
        startDate: new Date(),
        deadline: new Date(Date.now() + 86_400_000),
        status: 'IN_PROGRESS',
        priority: 'MEDIUM',
      },
    });
    const hiddenProject = await prisma.project.create({
      data: {
        projectCode: 'AC-2',
        title: 'Hidden access project',
        clientId: client.id,
        createdById: admin.id,
        startDate: new Date(),
        deadline: new Date(Date.now() + 86_400_000),
        status: 'IN_PROGRESS',
        priority: 'MEDIUM',
      },
    });

    async function createDocument(projectId: string, name: string) {
      const document = await prisma.document.create({
        data: { name, projectId, category: 'PROPOSAL', uploadedById: admin.id },
      });
      await prisma.documentVersion.create({
        data: {
          documentId: document.id,
          versionNumber: 1,
          originalFilename: `${name.toLowerCase().replace(/\s+/g, '-')}.pdf`,
          storageKey: `${randomUUID()}.pdf`,
          mimeType: 'application/pdf',
          fileSize: 1024,
          uploadedById: admin.id,
        },
      });
      return document;
    }

    const visibleDoc = await createDocument(visibleProject.id, 'Visible brief');
    const hiddenDoc = await createDocument(hiddenProject.id, 'Hidden brief');

    return { admin, employee, adminToken, employeeToken, visibleProject, hiddenProject, visibleDoc, hiddenDoc };
  }

  it('blocks employees from reading, downloading or previewing hidden documents', async () => {
    const { employeeToken, hiddenProject, visibleDoc, hiddenDoc } = await seedAccessData();

    for (const path of [
      `/api/documents/${hiddenDoc.id}`,
      `/api/documents/${hiddenDoc.id}/download`,
      `/api/documents/${hiddenDoc.id}/preview`,
      `/api/documents/${hiddenDoc.id}/versions`,
    ]) {
      const res = await authGet(path, employeeToken);
      expect(res.status, path).toBe(403);
    }
    expect((await request(app).get(`/api/documents/${hiddenDoc.id}/download`)).status).toBe(401);

    const list = await authGet('/api/documents', employeeToken);
    expect(list.status).toBe(200);
    const listedIds = (list.body.data as Array<{ id: string }>).map((item) => item.id);
    expect(listedIds).toContain(visibleDoc.id);
    expect(listedIds).not.toContain(hiddenDoc.id);

    // A hidden project cannot be opened either.
    expect((await authGet(`/api/projects/${hiddenProject.id}`, employeeToken)).status).toBe(403);
  });

  it('keeps notifications private to their owner', async () => {
    const { admin, employee, adminToken, employeeToken, visibleProject, hiddenProject, hiddenDoc } =
      await seedAccessData();

    const adminNotification = await prisma.notification.create({
      data: {
        userId: admin.id,
        type: 'DOCUMENT_UPLOADED',
        title: 'Admin only notification',
        message: 'Private to admin',
        entityType: 'DOCUMENT',
        entityId: hiddenDoc.id,
      },
    });
    const employeeNotification = await prisma.notification.create({
      data: {
        userId: employee.id,
        type: 'TASK_ASSIGNED',
        title: 'Employee notification',
        message: 'For the employee',
        entityType: 'PROJECT',
        entityId: visibleProject.id,
      },
    });

    const list = await authGet('/api/notifications', employeeToken);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].id).toBe(employeeNotification.id);
    expect(list.body.data[0].entityAvailable).toBe(true);
    expect(list.body.data[0].targetPath).toBe(`/projects/${visibleProject.id}`);

    const unread = await authGet('/api/notifications/unread-count', employeeToken);
    expect(unread.body.data.unreadCount).toBe(1);

    // Cannot mark another user's notification as read.
    const cross = await request(app)
      .patch(`/api/notifications/${adminNotification.id}/read`)
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(cross.status).toBe(404);
    const adminRow = await prisma.notification.findUnique({ where: { id: adminNotification.id } });
    expect(adminRow?.isRead).toBe(false);

    // Marking all as read only touches the caller's notifications.
    const readAll = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(readAll.status).toBe(200);
    expect((await prisma.notification.findUnique({ where: { id: employeeNotification.id } }))?.isRead).toBe(true);
    expect((await prisma.notification.findUnique({ where: { id: adminNotification.id } }))?.isRead).toBe(false);

    const adminList = await authGet('/api/notifications', adminToken);
    expect(adminList.body.data).toHaveLength(1);
    expect(adminList.body.data[0].id).toBe(adminNotification.id);
    // Both projects are admin-visible, so the notification target stays available.
    expect(adminList.body.data[0].entityAvailable).toBe(true);
    expect(employee.id).toBeDefined();
    expect(hiddenProject.id).toBeDefined();
  });
});
