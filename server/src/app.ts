import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { clientOrigins, trustProxy } from './config/env.js';
import { prisma } from './config/prisma.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { clientsRouter } from './modules/clients/clients.routes.js';
import { enquiriesRouter } from './modules/enquiries/enquiries.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { followUpsRouter } from './modules/follow-ups/follow-ups.routes.js';
import { communicationsRouter } from './modules/communications/communications.routes.js';
import { projectsRouter } from './modules/projects/projects.routes.js';
import { milestonesRouter } from './modules/milestones/milestones.routes.js';
import { tasksRouter } from './modules/tasks/tasks.routes.js';
import { documentsRouter } from './modules/documents/documents.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { searchRouter } from './modules/search/search.routes.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  // Trust the configured number of reverse-proxy hops so rate limiting sees the
  // real client IP. Keep TRUST_PROXY=false when the API is exposed directly.
  app.set('trust proxy', trustProxy);
  app.use(helmet());
  app.use(requestLogger);

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / server-to-server requests without an Origin header.
        if (!origin || clientOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        // Refuse the origin without an error: the browser blocks the response.
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ success: true, data: { status: 'ok', database: 'up', timestamp: new Date().toISOString() } });
    } catch {
      res.status(503).json({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'Service is not healthy.' },
      });
    }
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/clients', clientsRouter);
  app.use('/api/enquiries', enquiriesRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/follow-ups', followUpsRouter);
  app.use('/api/communications', communicationsRouter);
  app.use('/api/projects', projectsRouter);
  // Project milestones (/api/projects/:id/milestones) and milestone actions (/api/milestones/:id).
  app.use('/api', milestonesRouter);
  app.use('/api/tasks', tasksRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/search', searchRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
