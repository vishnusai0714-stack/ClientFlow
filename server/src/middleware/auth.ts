import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { roleHasPermission, type Permission } from '../config/permissions.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { AppError } from '../utils/errors.js';

export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const token = header.slice('Bearer '.length).trim();
    const payload = verifyAccessToken(token);
    if (!payload) {
      throw new AppError(401, 'UNAUTHORIZED', 'The access token is not valid or has expired.');
    }

    const session = await prisma.session.findUnique({
      where: { id: payload.sid },
      include: { user: { select: { id: true, role: true, isActive: true } } },
    });

    if (!session || session.revokedAt !== null || session.expiresAt.getTime() <= Date.now()) {
      throw new AppError(401, 'UNAUTHORIZED', 'The session is no longer active.');
    }
    if (!session.user.isActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'The account is deactivated.');
    }
    if (session.user.id !== payload.sub) {
      throw new AppError(401, 'UNAUTHORIZED', 'The session does not belong to this user.');
    }

    // Always trust the current database role, not the role inside the token.
    req.auth = {
      userId: session.user.id,
      role: session.user.role,
      sessionId: session.id,
    };
    next();
  } catch (error) {
    next(error);
  }
};

export function requireRole(...roles: Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
    }
    if (!roles.includes(req.auth.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to do this action.'));
    }
    return next();
  };
}

export function requirePermission(permission: Permission): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
    }
    if (!roleHasPermission(req.auth.role, permission)) {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to do this action.'));
    }
    return next();
  };
}
