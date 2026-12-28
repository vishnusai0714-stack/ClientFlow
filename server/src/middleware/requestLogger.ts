import type { RequestHandler } from 'express';
import { env } from '../config/env.js';

/**
 * Structured request log (one JSON line per request). The query string, request
 * body, cookies and authorization header are never logged.
 */
export const requestLogger: RequestHandler = (req, res, next) => {
  if (env.NODE_ENV === 'test' || !env.REQUEST_LOGGING) {
    next();
    return;
  }

  // Capture the full path before routers rewrite req.url/req.path.
  const path = req.originalUrl.split('?')[0] ?? req.path;
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    console.log(
      JSON.stringify({
        level,
        msg: 'http_request',
        method: req.method,
        path,
        status: res.statusCode,
        durationMs: Math.round(durationMs),
        userId: req.auth?.userId ?? null,
      }),
    );
  });
  next();
};
