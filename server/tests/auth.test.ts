import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/prisma.js';
import { DEFAULT_PASSWORD, app, getRefreshCookie, login, resetDb, seedUser } from './helpers.js';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

describe('Health', () => {
  it('reports the API and database as healthy', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database).toBe('up');
  });
});

describe('POST /api/auth/login', () => {
  it('signs in with valid credentials and returns an access token, user and permissions', async () => {
    await seedUser({ email: 'admin@example.com', role: 'ADMIN' });
    const { res, accessToken, cookie } = await login('admin@example.com');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof accessToken).toBe('string');
    expect(res.body.data.user.email).toBe('admin@example.com');
    expect(res.body.data.user.role).toBe('ADMIN');
    expect(res.body.data.permissions).toContain('users:create');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    expect(JSON.stringify(res.body)).not.toContain('refreshToken');

    expect(cookie).toBeDefined();
    const setCookie = res.headers['set-cookie'] as unknown as string[];
    const refreshCookie = setCookie.find((c) => c.startsWith('clientflow_refresh='));
    expect(refreshCookie).toMatch(/HttpOnly/i);
    expect(refreshCookie).toMatch(/SameSite=Strict/i);
  });

  it('rejects an incorrect password with a generic error', async () => {
    await seedUser({ email: 'user@example.com' });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'user@example.com', password: 'WrongPassword123!' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(res.body.error.message).toBe('Invalid email or password.');
  });

  it('rejects an unknown email with the same generic error', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: DEFAULT_PASSWORD });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(res.body.error.message).toBe('Invalid email or password.');
  });

  it('rejects a deactivated account', async () => {
    await seedUser({ email: 'off@example.com', isActive: false });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'off@example.com', password: DEFAULT_PASSWORD });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('validates the request body', async () => {
    const badEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'not-an-email', password: 'x' });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error.code).toBe('VALIDATION_ERROR');

    const missing = await request(app).post('/api/auth/login').send({ email: 'a@b.com' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');

    const extra = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'x', role: 'ADMIN' });
    expect(extra.status).toBe(400);
  });

  it('is case-insensitive for email addresses', async () => {
    await seedUser({ email: 'mixed@example.com' });
    const { res } = await login('MIXED@Example.com');
    expect(res.status).toBe(200);
  });
});

describe('POST /api/auth/refresh', () => {
  it('returns a new access token and rotates the refresh token', async () => {
    await seedUser({ email: 'user@example.com' });
    const first = await login('user@example.com');
    expect(first.cookie).toBeDefined();

    const refreshed = await request(app).post('/api/auth/refresh').set('Cookie', first.cookie!);
    expect(refreshed.status).toBe(200);
    expect(typeof refreshed.body.data.accessToken).toBe('string');
    expect(refreshed.body.data.user.email).toBe('user@example.com');

    const newCookie = getRefreshCookie(refreshed);
    expect(newCookie).toBeDefined();
    expect(newCookie).not.toBe(first.cookie);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${refreshed.body.data.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('user@example.com');
  });

  it('revokes the session when an old refresh token is reused', async () => {
    await seedUser({ email: 'user@example.com' });
    const first = await login('user@example.com');

    const rotated = await request(app).post('/api/auth/refresh').set('Cookie', first.cookie!);
    expect(rotated.status).toBe(200);
    const newCookie = getRefreshCookie(rotated)!;

    // Reuse of the old token must fail and revoke the session.
    const reuse = await request(app).post('/api/auth/refresh').set('Cookie', first.cookie!);
    expect(reuse.status).toBe(401);

    // The rotated token must now also fail because the session is revoked.
    const afterReuse = await request(app).post('/api/auth/refresh').set('Cookie', newCookie);
    expect(afterReuse.status).toBe(401);

    const activeSessions = await prisma.session.count({ where: { revokedAt: null } });
    expect(activeSessions).toBe(0);
  });

  it('rejects a request without a refresh cookie', async () => {
    const res = await request(app).post('/api/auth/refresh');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects a refresh token that does not match any session', async () => {
    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', 'clientflow_refresh=00000000-0000-0000-0000-000000000000.deadbeef');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('revokes the session, clears the cookie and blocks the access token', async () => {
    await seedUser({ email: 'user@example.com' });
    const { accessToken, cookie } = await login('user@example.com');

    const logout = await request(app).post('/api/auth/logout').set('Cookie', cookie!);
    expect(logout.status).toBe(200);

    const cleared = (logout.headers['set-cookie'] as unknown as string[]) ?? [];
    expect(cleared.some((c) => c.startsWith('clientflow_refresh=;'))).toBe(true);

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);
    expect(me.status).toBe(401);

    const refreshed = await request(app).post('/api/auth/refresh').set('Cookie', cookie!);
    expect(refreshed.status).toBe(401);

    const active = await prisma.session.count({ where: { revokedAt: null } });
    expect(active).toBe(0);
  });

  it('is safe to call without a session', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(200);
  });
});

describe('Session management', () => {
  it('lists sessions and marks the current one', async () => {
    await seedUser({ email: 'user@example.com' });
    const sessionA = await login('user@example.com');
    const sessionB = await login('user@example.com');

    const res = await request(app)
      .get('/api/auth/sessions')
      .set('Authorization', `Bearer ${sessionA.accessToken}`);
    expect(res.status).toBe(200);
    const sessions = res.body.data.sessions as Array<{ id: string; isCurrent: boolean; isActive: boolean }>;
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s) => s.isCurrent)).toHaveLength(1);
    expect(sessions.every((s) => s.isActive)).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('refreshTokenHash');
    expect(res.body.data.sessions[0].refreshTokenHash).toBeUndefined();

    // Session A's access token must stop working once session A is revoked.
    const currentId = sessions.find((s) => s.isCurrent)!.id;
    const revoke = await request(app)
      .delete(`/api/auth/sessions/${currentId}`)
      .set('Authorization', `Bearer ${sessionA.accessToken}`);
    expect(revoke.status).toBe(200);

    const meA = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${sessionA.accessToken}`);
    expect(meA.status).toBe(401);

    // Session B is still active.
    const meB = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${sessionB.accessToken}`);
    expect(meB.status).toBe(200);
  });

  it('does not let a user revoke another user’s session', async () => {
    const alice = await seedUser({ email: 'alice@example.com' });
    await seedUser({ email: 'bob@example.com' });
    await login('alice@example.com');
    const bobLogin = await login('bob@example.com');
    const bobSession = await prisma.session.findFirst({ where: { userId: (await prisma.user.findUniqueOrThrow({ where: { email: 'bob@example.com' } })).id } });

    const res = await request(app)
      .delete(`/api/auth/sessions/${bobSession!.id}`)
      .set('Authorization', `Bearer ${bobLogin.accessToken}`);
    // Bob revoking his own session is allowed; Alice must not be able to do it.
    expect(res.status).toBe(200);

    const bobSession2 = await login('bob@example.com');
    const bobId = (await prisma.user.findUniqueOrThrow({ where: { email: 'bob@example.com' } })).id;
    const bobSessionId = (await prisma.session.findFirstOrThrow({ where: { userId: bobId, revokedAt: null } })).id;
    const aliceLogin = await login('alice@example.com');
    const attack = await request(app)
      .delete(`/api/auth/sessions/${bobSessionId}`)
      .set('Authorization', `Bearer ${aliceLogin.accessToken}`);
    expect(attack.status).toBe(404);
    expect(alice.id).toBeDefined();
    expect(bobSession2.cookie).toBeDefined();
  });

  it('logs out all sessions', async () => {
    await seedUser({ email: 'user@example.com' });
    const a = await login('user@example.com');
    const b = await login('user@example.com');

    const res = await request(app)
      .post('/api/auth/logout-all')
      .set('Authorization', `Bearer ${a.accessToken}`);
    expect(res.status).toBe(200);

    for (const token of [a.accessToken, b.accessToken]) {
      const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
      expect(me.status).toBe(401);
    }
    const active = await prisma.session.count({ where: { revokedAt: null } });
    expect(active).toBe(0);
  });
});

describe('Protected routes', () => {
  it('returns 401 for /api/auth/me without a token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 for a malformed or invalid token', async () => {
    const bad = await request(app).get('/api/auth/me').set('Authorization', 'Bearer not-a-jwt');
    expect(bad.status).toBe(401);
    const wrongScheme = await request(app).get('/api/auth/me').set('Authorization', 'Basic abc');
    expect(wrongScheme.status).toBe(401);
  });

  it('returns the current profile with permissions for a valid token', async () => {
    await seedUser({ email: 'manager@example.com', role: 'MANAGER', name: 'Maya Manager' });
    const { accessToken } = await login('manager@example.com');
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.name).toBe('Maya Manager');
    expect(res.body.data.user.role).toBe('MANAGER');
    expect(res.body.data.permissions).toContain('clients:manage');
    expect(res.body.data.permissions).not.toContain('users:create');
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
