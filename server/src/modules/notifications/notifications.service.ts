import type { Notification, NotificationType, Prisma, Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import {
  canAccessClient,
  canAccessDocument,
  canAccessEnquiry,
  canAccessProject,
  canViewFollowUp,
  isEmployee,
  type Actor,
} from '../access/access.service.js';

export interface NotifyInput {
  userIds: Array<string | null | undefined>;
  type: NotificationType;
  title: string;
  message: string;
  entityType: string;
  entityId: string;
  excludeUserId?: string;
  /** Base dedupe key; the recipient user id is appended automatically. */
  dedupeKey?: string;
}

/**
 * Create in-app notifications. Users who performed the action are skipped, only
 * active users receive notifications, and a repeated dedupe key is ignored.
 * Notification failures never break the business action that triggered them.
 */
export async function notify(input: NotifyInput): Promise<number> {
  try {
    const ids = [
      ...new Set(input.userIds.filter((id): id is string => typeof id === 'string' && id.length > 0)),
    ].filter((id) => id !== input.excludeUserId);
    if (ids.length === 0) return 0;

    const users = await prisma.user.findMany({
      where: { id: { in: ids }, isActive: true },
      select: { id: true },
    });
    if (users.length === 0) return 0;

    const result = await prisma.notification.createMany({
      data: users.map((user) => ({
        userId: user.id,
        type: input.type,
        title: input.title,
        message: input.message,
        entityType: input.entityType,
        entityId: input.entityId,
        dedupeKey: input.dedupeKey ? `${input.dedupeKey}:${user.id}` : null,
      })),
      skipDuplicates: true,
    });
    return result.count;
  } catch (error) {
    console.error('[notifications] Could not create notification:', error);
    return 0;
  }
}

export async function notifyRoles(
  roles: Role[],
  input: Omit<NotifyInput, 'userIds'>,
): Promise<number> {
  const users = await prisma.user.findMany({
    where: { role: { in: roles }, isActive: true },
    select: { id: true },
  });
  return notify({ ...input, userIds: users.map((user) => user.id) });
}

export async function projectTeamUserIds(projectId: string): Promise<string[]> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      projectManagerId: true,
      members: { select: { userId: true } },
    },
  });
  if (!project) return [];
  return [project.projectManagerId, ...project.members.map((member) => member.userId)].filter(
    (id): id is string => Boolean(id),
  );
}

export async function notifyProjectTeam(
  projectId: string,
  input: Omit<NotifyInput, 'userIds'>,
): Promise<number> {
  const userIds = await projectTeamUserIds(projectId);
  if (userIds.length === 0) return 0;
  return notify({ ...input, userIds });
}

// ---------- Reading notifications ----------

export interface NotificationView {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType: string;
  entityId: string;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
  entityAvailable: boolean;
  targetPath: string | null;
}

async function entityInfo(
  actor: Actor,
  entityType: string,
  entityId: string,
): Promise<{ available: boolean; targetPath: string | null }> {
  const unavailable = { available: false, targetPath: null };
  try {
    switch (entityType) {
      case 'CLIENT': {
        const row = await prisma.client.findUnique({ where: { id: entityId }, select: { id: true } });
        if (!row || !(await canAccessClient(actor, entityId))) return unavailable;
        return { available: true, targetPath: `/clients/${entityId}` };
      }
      case 'ENQUIRY': {
        if (!(await canAccessEnquiry(actor, entityId))) return unavailable;
        const row = await prisma.enquiry.findUnique({ where: { id: entityId }, select: { id: true } });
        if (!row) return unavailable;
        return { available: true, targetPath: `/enquiries/${entityId}` };
      }
      case 'FOLLOW_UP': {
        const row = await prisma.followUp.findUnique({
          where: { id: entityId },
          select: { id: true, assignedToId: true, clientId: true, enquiryId: true },
        });
        if (!row || !(await canViewFollowUp(actor, row))) return unavailable;
        return { available: true, targetPath: `/follow-ups/${entityId}` };
      }
      case 'PROJECT': {
        const row = await prisma.project.findUnique({ where: { id: entityId }, select: { id: true } });
        if (!row || !(await canAccessProject(actor, entityId))) return unavailable;
        return { available: true, targetPath: `/projects/${entityId}` };
      }
      case 'MILESTONE': {
        const row = await prisma.milestone.findUnique({
          where: { id: entityId },
          select: { id: true, projectId: true },
        });
        if (!row || !(await canAccessProject(actor, row.projectId))) return unavailable;
        return { available: true, targetPath: `/projects/${row.projectId}` };
      }
      case 'TASK': {
        const row = await prisma.task.findUnique({
          where: { id: entityId },
          select: { id: true, projectId: true },
        });
        if (!row || !(await canAccessProject(actor, row.projectId))) return unavailable;
        return { available: true, targetPath: `/tasks?task=${entityId}` };
      }
      case 'DOCUMENT': {
        if (!(await canAccessDocument(actor, entityId))) return unavailable;
        const row = await prisma.document.findUnique({ where: { id: entityId }, select: { id: true } });
        if (!row) return unavailable;
        return { available: true, targetPath: `/documents?document=${entityId}` };
      }
      default:
        return unavailable;
    }
  } catch {
    // A malformed entity id or a deleted record is handled as unavailable.
    return unavailable;
  }
}

export async function toNotificationViews(
  actor: Actor,
  rows: Notification[],
): Promise<NotificationView[]> {
  const cache = new Map<string, { available: boolean; targetPath: string | null }>();
  const views: NotificationView[] = [];
  for (const row of rows) {
    const cacheKey = `${row.entityType}:${row.entityId}`;
    let info = cache.get(cacheKey);
    if (!info) {
      info = await entityInfo(actor, row.entityType, row.entityId);
      cache.set(cacheKey, info);
    }
    views.push({
      id: row.id,
      userId: row.userId,
      type: row.type,
      title: row.title,
      message: row.message,
      entityType: row.entityType,
      entityId: row.entityId,
      isRead: row.isRead,
      readAt: row.readAt,
      createdAt: row.createdAt,
      entityAvailable: info.available,
      targetPath: info.available ? info.targetPath : null,
    });
  }
  return views;
}

export interface ListNotificationsQuery {
  filter: 'all' | 'unread' | 'read';
  page: number;
  pageSize: number;
  type?: NotificationType;
}

export async function listNotifications(actor: Actor, query: ListNotificationsQuery) {
  const where: Prisma.NotificationWhereInput = { userId: actor.userId };
  if (query.filter === 'unread') where.isRead = false;
  if (query.filter === 'read') where.isRead = true;
  if (query.type) where.type = query.type;

  const skip = (query.page - 1) * query.pageSize;
  const [total, rows] = await prisma.$transaction([
    prisma.notification.count({ where }),
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip,
      take: query.pageSize,
    }),
  ]);

  return {
    items: await toNotificationViews(actor, rows),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function getUnreadCount(actor: Actor): Promise<{ unreadCount: number }> {
  const unreadCount = await prisma.notification.count({
    where: { userId: actor.userId, isRead: false },
  });
  return { unreadCount };
}

export async function getRecentNotifications(
  actor: Actor,
  take = 5,
): Promise<NotificationView[]> {
  const rows = await prisma.notification.findMany({
    where: { userId: actor.userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take,
  });
  return toNotificationViews(actor, rows);
}

export async function markNotificationRead(actor: Actor, id: string): Promise<NotificationView> {
  const target = await prisma.notification.findFirst({ where: { id, userId: actor.userId } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Notification not found.');

  const updated = target.isRead
    ? target
    : await prisma.notification.update({
        where: { id },
        data: { isRead: true, readAt: new Date() },
      });
  const [view] = await toNotificationViews(actor, [updated]);
  return view!;
}

export async function markAllNotificationsRead(
  actor: Actor,
): Promise<{ updated: number; unreadCount: number }> {
  const result = await prisma.notification.updateMany({
    where: { userId: actor.userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  return { updated: result.count, unreadCount: 0 };
}

export { isEmployee };
