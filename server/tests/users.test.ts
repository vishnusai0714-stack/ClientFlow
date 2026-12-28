import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/prisma.js';
import { DEFAULT_PASSWORD, app, login, resetDb, seedUser } from './helpers.js';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

async function loginAs(role: 'ADMIN' | 'MANAGER' | 'EMPLOYEE', email = `${role.toLowerCase()}@example.com`) {
  await seedUser({ email, role });
  const { accessToken } = await login(email);
  return accessToken!;
}

describe('POST /api/users (user creation)', () => {
  it('lets an ADMIN create a user without exposing the password hash', async () => {
    const token = await loginAs('ADMIN');
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Nina New',
        email: 'Nina.New@Example.com',
        password: 'StrongPass123',
        role: 'MANAGER',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.id).toBeDefined();
    expect(res.body.data.user.email).toBe('nina.new@example.com');
    expect(res.body.data.user.role).toBe('MANAGER');
    expect(res.body.data.user.isActive).toBe(true);
    expect(res.body.data.user.passwordHash).toBeUndefined();

    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'nina.new@example.com' } });
    expect(stored.passwordHash).not.toBe('StrongPass123');
    expect(stored.passwordHash.length).toBeGreaterThan(30);

    // The new user can sign in with the given password.
    const signIn = await login('nina.new@example.com', 'StrongPass123');
    expect(signIn.res.status).toBe(200);
    expect(signIn.res.body.data.user.role).toBe('MANAGER');
  });

  it('rejects a duplicate email with 409', async () => {
    const token = await loginAs('ADMIN');
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Dup', email: 'admin@example.com', password: 'StrongPass123', role: 'EMPLOYEE' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('validates input: weak password, bad email, unknown role, extra fields', async () => {
    const token = await loginAs('ADMIN');
    const send = (body: Record<string, unknown>) =>
      request(app).post('/api/users').set('Authorization', `Bearer ${token}`).send(body);

    const weak = await send({ name: 'Weak', email: 'weak@example.com', password: 'short', role: 'EMPLOYEE' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');

    const noNumber = await send({ name: 'NoNum', email: 'nonum@example.com', password: 'onlyletters', role: 'EMPLOYEE' });
    expect(noNumber.status).toBe(400);

    const badEmail = await send({ name: 'Bad', email: 'not-an-email', password: 'StrongPass123', role: 'EMPLOYEE' });
    expect(badEmail.status).toBe(400);

    const badRole = await send({ name: 'Role', email: 'role@example.com', password: 'StrongPass123', role: 'SUPERUSER' });
    expect(badRole.status).toBe(400);

    const extra = await send({
      name: 'Extra',
      email: 'extra@example.com',
      password: 'StrongPass123',
      role: 'EMPLOYEE',
      isActive: true,
    });
    expect(extra.status).toBe(400);

    const count = await prisma.user.count();
    expect(count).toBe(1);
  });

  it('denies MANAGER and EMPLOYEE with 403', async () => {
    for (const role of ['MANAGER', 'EMPLOYEE'] as const) {
      const token = await loginAs(role);
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Blocked', email: `${role.toLowerCase()}.new@example.com`, password: 'StrongPass123', role: 'EMPLOYEE' });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ name: 'NoAuth', email: 'noauth@example.com', password: 'StrongPass123', role: 'EMPLOYEE' });
    expect(res.status).toBe(401);
  });
});

describe('Role permissions on user management', () => {
  it('allows only ADMIN to list and read users', async () => {
    const adminToken = await loginAs('ADMIN');
    const managerToken = await loginAs('MANAGER');
    const employeeToken = await loginAs('EMPLOYEE');

    const list = await request(app).get('/api/users').set('Authorization', `Bearer ${adminToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(3);
    expect(list.body.meta.total).toBe(3);
    expect(list.body.data[0].passwordHash).toBeUndefined();

    const managerList = await request(app).get('/api/users').set('Authorization', `Bearer ${managerToken}`);
    expect(managerList.status).toBe(403);

    const employeeList = await request(app).get('/api/users').set('Authorization', `Bearer ${employeeToken}`);
    expect(employeeList.status).toBe(403);

    const target = list.body.data[0].id as string;
    const managerRead = await request(app)
      .get(`/api/users/${target}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(managerRead.status).toBe(403);
  });

  it('filters and paginates the user list', async () => {
    const adminToken = await loginAs('ADMIN');
    await seedUser({ email: 'm1@example.com', role: 'MANAGER', name: 'Maya One' });
    await seedUser({ email: 'e1@example.com', role: 'EMPLOYEE', name: 'Evan One', isActive: false });

    const byRole = await request(app)
      .get('/api/users?role=MANAGER')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(byRole.status).toBe(200);
    expect(byRole.body.data).toHaveLength(1);
    expect(byRole.body.data[0].email).toBe('m1@example.com');

    const inactive = await request(app)
      .get('/api/users?isActive=false')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(inactive.status).toBe(200);
    expect(inactive.body.data).toHaveLength(1);
    expect(inactive.body.data[0].email).toBe('e1@example.com');

    const search = await request(app)
      .get('/api/users?search=maya')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(search.body.data).toHaveLength(1);

    const page = await request(app)
      .get('/api/users?page=1&pageSize=2')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta.totalPages).toBe(2);

    const badQuery = await request(app)
      .get('/api/users?role=SUPERUSER')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badQuery.status).toBe(400);
  });

  it('applies role changes immediately, even with an existing access token', async () => {
    const adminToken = await loginAs('ADMIN');
    const managerToken = await loginAs('MANAGER');
    const manager = await prisma.user.findUniqueOrThrow({ where: { email: 'manager@example.com' } });

    // Before the change, the manager can use manager permissions on their own profile.
    const before = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${managerToken}`);
    expect(before.body.data.permissions).toContain('clients:manage');

    const promote = await request(app)
      .patch(`/api/users/${manager.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'EMPLOYEE' });
    expect(promote.status).toBe(200);
    expect(promote.body.data.user.role).toBe('EMPLOYEE');

    const after = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${managerToken}`);
    expect(after.status).toBe(200);
    expect(after.body.data.user.role).toBe('EMPLOYEE');
    expect(after.body.data.permissions).not.toContain('clients:manage');
  });
});

describe('PATCH /api/users/:id and deactivation', () => {
  it('updates name, email and role', async () => {
    const adminToken = await loginAs('ADMIN');
    const target = await seedUser({ email: 'target@example.com', role: 'EMPLOYEE' });

    const res = await request(app)
      .patch(`/api/users/${target.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Updated Name', email: 'target.updated@example.com', role: 'MANAGER' });
    expect(res.status).toBe(200);
    expect(res.body.data.user.name).toBe('Updated Name');
    expect(res.body.data.user.email).toBe('target.updated@example.com');
    expect(res.body.data.user.role).toBe('MANAGER');
    expect(res.body.data.user.passwordHash).toBeUndefined();
  });

  it('rejects an empty update and an invalid id', async () => {
    const adminToken = await loginAs('ADMIN');
    const target = await seedUser({ email: 'target@example.com' });

    const empty = await request(app)
      .patch(`/api/users/${target.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(empty.status).toBe(400);

    const badId = await request(app)
      .patch('/api/users/not-a-uuid')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'X Y' });
    expect(badId.status).toBe(400);

    const missing = await request(app)
      .patch('/api/users/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'X Y' });
    expect(missing.status).toBe(404);
  });

  it('deactivates a user and revokes their sessions', async () => {
    const adminToken = await loginAs('ADMIN');
    const target = await seedUser({ email: 'target@example.com', role: 'EMPLOYEE' });
    const targetLogin = await login('target@example.com');
    expect(targetLogin.res.status).toBe(200);

    const res = await request(app)
      .post(`/api/users/${target.id}/deactivate`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.isActive).toBe(false);

    // Existing access token no longer works.
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${targetLogin.accessToken}`);
    expect(me.status).toBe(401);

    // The refresh token no longer works.
    const refresh = await request(app).post('/api/auth/refresh').set('Cookie', targetLogin.cookie!);
    expect(refresh.status).toBe(401);

    // The user cannot log in again.
    const relogin = await login('target@example.com');
    expect(relogin.res.status).toBe(403);

    // Reactivating allows login again.
    const reactivate = await request(app)
      .post(`/api/users/${target.id}/activate`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(reactivate.status).toBe(200);
    const again = await login('target@example.com');
    expect(again.res.status).toBe(200);
  });

  it('revokes sessions when an admin resets the password', async () => {
    const adminToken = await loginAs('ADMIN');
    const target = await seedUser({ email: 'target@example.com' });
    const targetLogin = await login('target@example.com');

    const res = await request(app)
      .patch(`/api/users/${target.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ password: 'NewPassword456' });
    expect(res.status).toBe(200);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${targetLogin.accessToken}`);
    expect(me.status).toBe(401);

    const oldLogin = await login('target@example.com', DEFAULT_PASSWORD);
    expect(oldLogin.res.status).toBe(401);
    const newLogin = await login('target@example.com', 'NewPassword456');
    expect(newLogin.res.status).toBe(200);
  });

  it('prevents an admin from deactivating or demoting their own account', async () => {
    const adminToken = await loginAs('ADMIN');
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@example.com' } });

    const deactivate = await request(app)
      .post(`/api/users/${admin.id}/deactivate`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deactivate.status).toBe(400);

    const demote = await request(app)
      .patch(`/api/users/${admin.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'EMPLOYEE' });
    expect(demote.status).toBe(400);

    const stillAdmin = await prisma.user.findUniqueOrThrow({ where: { id: admin.id } });
    expect(stillAdmin.role).toBe('ADMIN');
    expect(stillAdmin.isActive).toBe(true);
  });

  it('denies update and deactivate to non-admin roles', async () => {
    const managerToken = await loginAs('MANAGER');
    const employeeToken = await loginAs('EMPLOYEE');
    const target = await seedUser({ email: 'target@example.com' });

    const managerUpdate = await request(app)
      .patch(`/api/users/${target.id}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ name: 'Nope Nope' });
    expect(managerUpdate.status).toBe(403);

    const employeeDeactivate = await request(app)
      .post(`/api/users/${target.id}/deactivate`)
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(employeeDeactivate.status).toBe(403);
  });
});
