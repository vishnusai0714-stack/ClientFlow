import { rateLimit } from 'express-rate-limit';
import type { Request, Response } from 'express';
import { env } from '../config/env.js';

function limitHandler(_req: Request, res: Response): void {
  res.status(429).json({
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many requests. Wait a moment and try again.' },
  });
}

const isTest = env.NODE_ENV === 'test';

/** Applies to all API routes. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 100_000 : 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitHandler,
});

/** Applies to login attempts. Stricter to slow down password guessing. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 10_000 : 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitHandler,
});

/** Applies to token refresh. */
export const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 10_000 : 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitHandler,
});
