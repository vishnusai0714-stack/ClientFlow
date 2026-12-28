import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { env } from '../config/env.js';

const ISSUER = 'clientflow';
const AUDIENCE = 'clientflow-api';

export interface AccessTokenPayload {
  sub: string;
  role: Role;
  sid: string;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign({ role: payload.role, sid: payload.sid }, env.JWT_ACCESS_SECRET, {
    subject: payload.sub,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    issuer: ISSUER,
    audience: AUDIENCE,
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    });
    if (typeof decoded === 'string' || !decoded.sub || !decoded.sid) return null;
    return {
      sub: decoded.sub,
      role: decoded.role as Role,
      sid: String(decoded.sid),
    };
  } catch {
    return null;
  }
}

export function refreshTokenExpiryDate(): Date {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}
