import type { Prisma, Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { permissionsForRole, type Permission } from '../../config/permissions.js';
import { AppError } from '../../utils/errors.js';
import { hashToken, randomToken, safeCompareHashes } from '../../utils/crypto.js';
import { getDummyHash, verifyPassword } from '../../utils/password.js';
import { refreshTokenExpiryDate, signAccessToken } from '../../utils/tokens.js';
import { toPublicUser, type PublicUser } from '../users/user.mapper.js';
import type { LoginInput } from './auth.schema.js';

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
  permissions: Permission[];
}

export interface SessionInfo {
  id: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  isCurrent: boolean;
  isActive: boolean;
}

interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  passwordHash: string;
}

function createRefreshToken(sessionId: string): string {
  return `${sessionId}.${randomToken(48)}`;
}

function parseRefreshToken(token: string): { sessionId: string; token: string } | null {
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const sessionId = token.slice(0, dot);
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(sessionId)) return null;
  return { sessionId, token };
}

function buildAuthResult(session: SessionUser & { id: string }, sessionId: string, refreshToken: string): AuthResult {
  const publicUser = toPublicUser(session);
  return {
    accessToken: signAccessToken({ sub: publicUser.id, role: publicUser.role, sid: sessionId }),
    refreshToken,
    user: publicUser,
    permissions: permissionsForRole(publicUser.role),
  };
}

export async function login(input: LoginInput): Promise<AuthResult> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  if (!user) {
    // Equalise timing so an attacker cannot tell if the email exists.
    const dummy = await getDummyHash();
    await verifyPassword(dummy, input.password);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  if (!user.isActive) {
    throw new AppError(403, 'FORBIDDEN', 'This account is deactivated. Contact an administrator.');
  }

  // Remove expired sessions for this user so the table stays small.
  await prisma.session.deleteMany({
    where: { userId: user.id, expiresAt: { lte: new Date() } },
  });

  const session = await prisma.session.create({
    data: {
      userId: user.id,
      refreshTokenHash: 'pending',
      expiresAt: refreshTokenExpiryDate(),
    },
  });
  const refreshToken = createRefreshToken(session.id);
  await prisma.session.update({
    where: { id: session.id },
    data: { refreshTokenHash: hashToken(refreshToken) },
  });

  return buildAuthResult(user, session.id, refreshToken);
}

export async function refresh(refreshTokenValue: string | undefined): Promise<AuthResult> {
  if (!refreshTokenValue) {
    throw new AppError(401, 'UNAUTHORIZED', 'A refresh token is required.');
  }
  const parsed = parseRefreshToken(refreshTokenValue);
  if (!parsed) {
    throw new AppError(401, 'UNAUTHORIZED', 'The refresh token is not valid.');
  }

  const session = await prisma.session.findUnique({
    where: { id: parsed.sessionId },
    include: { user: true },
  });
  if (!session) {
    throw new AppError(401, 'UNAUTHORIZED', 'The session is not valid.');
  }

  const providedHash = hashToken(refreshTokenValue);
  if (!safeCompareHashes(session.refreshTokenHash, providedHash)) {
    // An old or forged token was used. Revoke the session to stop token reuse.
    if (session.revokedAt === null) {
      await prisma.session.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
    }
    throw new AppError(401, 'SESSION_REVOKED', 'The session was revoked. Sign in again.');
  }

  if (session.revokedAt !== null) {
    throw new AppError(401, 'SESSION_REVOKED', 'The session was revoked. Sign in again.');
  }
  if (session.expiresAt.getTime() <= Date.now()) {
    throw new AppError(401, 'SESSION_REVOKED', 'The session has expired. Sign in again.');
  }
  if (!session.user.isActive) {
    await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    throw new AppError(401, 'SESSION_REVOKED', 'The account is deactivated.');
  }

  // Rotate the refresh token. The session keeps its original expiry time.
  // The update is conditional on the token hash we validated, so two requests
  // racing with the same refresh token cannot both succeed. The loser revokes
  // the session, which treats the race like token reuse.
  const newRefreshToken = createRefreshToken(session.id);
  const rotated = await prisma.session.updateMany({
    where: {
      id: session.id,
      refreshTokenHash: providedHash,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    data: { refreshTokenHash: hashToken(newRefreshToken) },
  });
  if (rotated.count !== 1) {
    await prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new AppError(401, 'SESSION_REVOKED', 'The session was revoked. Sign in again.');
  }

  return buildAuthResult(session.user, session.id, newRefreshToken);
}

/** Revoke the session that belongs to a refresh token, if any. */
export async function logoutByRefreshToken(refreshTokenValue: string | undefined): Promise<void> {
  if (!refreshTokenValue) return;
  const parsed = parseRefreshToken(refreshTokenValue);
  if (!parsed) return;
  await prisma.session.updateMany({
    where: { id: parsed.sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function logoutBySessionId(sessionId: string): Promise<void> {
  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function logoutAll(userId: string): Promise<void> {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function listSessions(userId: string, currentSessionId: string): Promise<SessionInfo[]> {
  const sessions = await prisma.session.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: { id: true, createdAt: true, expiresAt: true, revokedAt: true },
  });
  const now = Date.now();
  return sessions.map((s) => {
    const isActive = s.revokedAt === null && s.expiresAt.getTime() > now;
    return {
      id: s.id,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      revokedAt: s.revokedAt,
      isCurrent: s.id === currentSessionId,
      isActive,
    };
  });
}

export async function revokeSession(userId: string, sessionId: string): Promise<void> {
  const session = await prisma.session.findFirst({ where: { id: sessionId, userId } });
  if (!session) throw new AppError(404, 'NOT_FOUND', 'Session not found.');
  if (session.revokedAt === null) {
    await prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
  }
}

export async function getCurrentUser(userId: string): Promise<{ user: PublicUser; permissions: Permission[] }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'User not found.');
  return { user, permissions: permissionsForRole(user.role) };
}

// Keep the Prisma type import used for future extensions.
export type _UserWhereInput = Prisma.UserWhereInput;
