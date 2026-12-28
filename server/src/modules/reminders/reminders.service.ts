import { FollowUpStatus, TaskStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ACTIVE_FOLLOW_UP_STATUSES } from '../follow-ups/follow-ups.service.js';
import { notify, notifyRoles } from '../notifications/notifications.service.js';
import { CLOSED_PROJECT_STATUSES, UPCOMING_DAYS } from '../projects/progress.js';

/** Follow-ups count as "due soon" when they fall due within this window. */
export const FOLLOW_UP_UPCOMING_HOURS = 24;

export interface ReminderResult {
  followUpsDue: number;
  followUpsOverdue: number;
  projectsUpcoming: number;
  tasksUpcoming: number;
  tasksOverdue: number;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 60 * 60 * 1000);
}

function formatDay(date: Date): string {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Scan open records and create reminder notifications. Runs from the scheduler
 * (or the reminders script), never from an HTTP request handler.
 * Dedupe keys include the recipient, event, record and the record's date so the
 * same reminder is not created twice. Record statuses are never changed.
 */
export async function runReminders(now: Date = new Date()): Promise<ReminderResult> {
  const upcomingLimit = addDays(now, UPCOMING_DAYS);
  const result: ReminderResult = {
    followUpsDue: 0,
    followUpsOverdue: 0,
    projectsUpcoming: 0,
    tasksUpcoming: 0,
    tasksOverdue: 0,
  };

  // ---------- Open follow-ups: due soon and overdue ----------
  const followUps = await prisma.followUp.findMany({
    where: { status: { in: ACTIVE_FOLLOW_UP_STATUSES } },
    select: {
      id: true,
      title: true,
      scheduledAt: true,
      assignedToId: true,
      createdById: true,
    },
  });
  const dueLimit = addHours(now, FOLLOW_UP_UPCOMING_HOURS);
  for (const followUp of followUps) {
    const recipient = followUp.assignedToId ?? followUp.createdById;
    if (!recipient) continue;
    if (
      followUp.scheduledAt.getTime() > now.getTime() &&
      followUp.scheduledAt.getTime() <= dueLimit.getTime()
    ) {
      result.followUpsDue += await notify({
        userIds: [recipient],
        type: 'FOLLOW_UP_DUE',
        title: 'Follow-up due soon',
        message: `"${followUp.title}" is scheduled for ${formatDay(followUp.scheduledAt)}.`,
        entityType: 'FOLLOW_UP',
        entityId: followUp.id,
        dedupeKey: `reminder:FOLLOW_UP_DUE:${followUp.id}:${followUp.scheduledAt.toISOString()}`,
      });
    }
    if (followUp.scheduledAt.getTime() < now.getTime()) {
      result.followUpsOverdue += await notify({
        userIds: [recipient],
        type: 'FOLLOW_UP_OVERDUE',
        title: 'Follow-up overdue',
        message: `"${followUp.title}" was scheduled for ${formatDay(followUp.scheduledAt)} and is overdue.`,
        entityType: 'FOLLOW_UP',
        entityId: followUp.id,
        dedupeKey: `reminder:FOLLOW_UP_OVERDUE:${followUp.id}:${followUp.scheduledAt.toISOString()}`,
      });
    }
  }

  // ---------- Active projects: deadline approaching ----------
  const projects = await prisma.project.findMany({
    where: {
      archivedAt: null,
      status: { notIn: [...CLOSED_PROJECT_STATUSES] },
      deadline: { gte: now, lte: upcomingLimit },
    },
    select: {
      id: true,
      title: true,
      deadline: true,
      projectManagerId: true,
      members: { select: { userId: true } },
    },
  });
  for (const project of projects) {
    const input = {
      type: 'PROJECT_DEADLINE_APPROACHING' as const,
      title: 'Project deadline approaching',
      message: `Project "${project.title}" is due on ${formatDay(project.deadline)}.`,
      entityType: 'PROJECT',
      entityId: project.id,
      dedupeKey: `reminder:PROJECT_DEADLINE_APPROACHING:${project.id}:${project.deadline.toISOString()}`,
    };
    if (project.projectManagerId) {
      result.projectsUpcoming += await notify({ ...input, userIds: [project.projectManagerId] });
    } else {
      // No manager: the people who can manage any project get the reminder.
      result.projectsUpcoming += await notifyRoles(['ADMIN', 'MANAGER'], input);
    }
  }

  // ---------- Open tasks: due soon and overdue ----------
  const tasks = await prisma.task.findMany({
    where: {
      status: { not: TaskStatus.COMPLETED },
      project: { archivedAt: null },
      dueDate: { lte: upcomingLimit },
    },
    select: {
      id: true,
      title: true,
      dueDate: true,
      assignedToId: true,
      project: { select: { title: true } },
    },
  });
  for (const task of tasks) {
    if (!task.assignedToId) continue;
    if (task.dueDate.getTime() >= now.getTime()) {
      result.tasksUpcoming += await notify({
        userIds: [task.assignedToId],
        type: 'TASK_DEADLINE_APPROACHING',
        title: 'Task deadline approaching',
        message: `Task "${task.title}" in project "${task.project.title}" is due on ${formatDay(task.dueDate)}.`,
        entityType: 'TASK',
        entityId: task.id,
        dedupeKey: `reminder:TASK_DEADLINE_APPROACHING:${task.id}:${task.dueDate.toISOString()}`,
      });
    } else {
      result.tasksOverdue += await notify({
        userIds: [task.assignedToId],
        type: 'TASK_OVERDUE',
        title: 'Task overdue',
        message: `Task "${task.title}" in project "${task.project.title}" was due on ${formatDay(task.dueDate)}.`,
        entityType: 'TASK',
        entityId: task.id,
        dedupeKey: `reminder:TASK_OVERDUE:${task.id}:${task.dueDate.toISOString()}`,
      });
    }
  }

  return result;
}

export { FollowUpStatus };
