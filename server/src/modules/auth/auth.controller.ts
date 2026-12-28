import type { CookieOptions, Request, Response } from 'express';
import { env, isProduction } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import * as authService from './auth.service.js';
import type { LoginInput } from './auth.schema.js';

export const REFRESH_COOKIE = 'clientflow_refresh';

const cookieBase: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict',
  path: '/api/auth',
};

function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, {
    ...cookieBase,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, cookieBase);
}

function readRefreshCookie(req: Request): string | undefined {
  const value: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = await authService.login(req.body as LoginInput);
  setRefreshCookie(res, result.refreshToken);
  sendSuccess(res, {
    accessToken: result.accessToken,
    user: result.user,
    permissions: result.permissions,
  });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  try {
    const result = await authService.refresh(readRefreshCookie(req));
    setRefreshCookie(res, result.refreshToken);
    sendSuccess(res, {
      accessToken: result.accessToken,
      user: result.user,
      permissions: result.permissions,
    });
  } catch (error) {
    clearRefreshCookie(res);
    throw error;
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  await authService.logoutByRefreshToken(readRefreshCookie(req));
  clearRefreshCookie(res);
  sendSuccess(res, { message: 'Signed out.' });
}

export async function logoutAll(req: Request, res: Response): Promise<void> {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  await authService.logoutAll(req.auth.userId);
  clearRefreshCookie(res);
  sendSuccess(res, { message: 'All sessions were signed out.' });
}

export async function me(req: Request, res: Response): Promise<void> {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  const result = await authService.getCurrentUser(req.auth.userId);
  sendSuccess(res, {
    user: result.user,
    permissions: result.permissions,
    sessionId: req.auth.sessionId,
  });
}

export async function listSessions(req: Request, res: Response): Promise<void> {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  const sessions = await authService.listSessions(req.auth.userId, req.auth.sessionId);
  sendSuccess(res, { sessions });
}

export async function revokeSession(req: Request, res: Response): Promise<void> {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  const sessionId = req.params.id as string;
  await authService.revokeSession(req.auth.userId, sessionId);
  sendSuccess(res, { message: 'Session revoked.' });
}
