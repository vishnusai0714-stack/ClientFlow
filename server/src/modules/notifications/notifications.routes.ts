import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { NotificationType } from '@prisma/client';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as notificationsService from './notifications.service.js';

function actorFrom(req: Request) {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
}

const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  filter: z.enum(['all', 'unread', 'read']).default('all'),
  type: z.nativeEnum(NotificationType).optional(),
});

const notificationIdParamSchema = z.object({ id: z.string().uuid('Invalid notification id.') });

export const notificationsRouter = Router();

notificationsRouter.use(authenticate);

notificationsRouter.get(
  '/',
  validate(listNotificationsQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as notificationsService.ListNotificationsQuery;
    const result = await notificationsService.listNotifications(actorFrom(req), query);
    sendPaginated(res, result.items, {
      page: result.page,
      pageSize: result.pageSize,
      total: result.total,
      totalPages: result.totalPages,
    });
  }),
);

notificationsRouter.get(
  '/unread-count',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await notificationsService.getUnreadCount(actorFrom(req)));
  }),
);

notificationsRouter.patch(
  '/read-all',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await notificationsService.markAllNotificationsRead(actorFrom(req)));
  }),
);

notificationsRouter.patch(
  '/:id/read',
  validate(notificationIdParamSchema, 'params'),
  asyncHandler(async (req: Request, res: Response) => {
    const notification = await notificationsService.markNotificationRead(
      actorFrom(req),
      req.params.id as string,
    );
    sendSuccess(res, { notification });
  }),
);
