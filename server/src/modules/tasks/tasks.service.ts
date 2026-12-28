import { Prisma, TaskStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import {
  assertProjectAccess,
  isEmployee,
  projectVisibilityWhere,
  type Actor,
} from '../access/access.service.js';
import { notify } from '../notifications/notifications.service.js';
import { isTaskOverdue } from '../projects/progress.js';
import { validateDateRange } from '../projects/projects.service.js';
import type { CreateTaskInput, ListTasksQuery, UpdateTaskInput } from './tasks.schema.js';

/** Allowed status moves through PATCH /tasks/:id/status. */
export const TASK_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  TODO: ['IN_PROGRESS', 'BLOCKED'],
  IN_PROGRESS: ['IN_REVIEW', 'COMPLETED', 'BLOCKED'],
  IN_REVIEW: ['COMPLETED', 'IN_PROGRESS', 'BLOCKED'],
  BLOCKED: ['TODO', 'IN_PROGRESS'],
  COMPLETED: ['IN_PROGRESS'],
};

const assigneeSelect = { id: true, name: true, email: true, role: true } as const;

const taskInclude = {
  project: { select: { id: true, title: true, projectCode: true, status: true, archivedAt: true } },
  milestone: { select: { id: true, title: true, status: true } },
  assignedTo: { select: assigneeSelect },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.TaskInclude;

type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

function serializeTask(task: TaskRow, now: Date) {
  return { ...task, isOverdue: isTaskOverdue(task, now) };
}

async function validateActiveUser(userId: string | null | undefined): Promise<void> {
  if (userId === null || userId === undefined) return;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isActive: true } });
  if (!user || !user.isActive) {
    const message = 'The assigned user does not exist or is inactive.';
    throw new AppError(400, 'VALIDATION_ERROR', message, [{ path: 'assignedToId', message }]);
  }
}

async function validateMilestone(projectId: string, milestoneId: string | null): Promise<void> {
  if (milestoneId === null) return;
  const milestone = await prisma.milestone.findUnique({
    where: { id: milestoneId },
    select: { projectId: true },
  });
  if (!milestone || milestone.projectId !== projectId) {
    const message = 'The selected milestone does not belong to this project.';
    throw new AppError(400, 'VALIDATION_ERROR', message, [{ path: 'milestoneId', message }]);
  }
}

async function loadProject(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, archivedAt: true, title: true },
  });
  if (!project) {
    const message = 'The selected project does not exist.';
    throw new AppError(400, 'VALIDATION_ERROR', message, [{ path: 'projectId', message }]);
  }
  return project;
}

export async function listTasks(actor: Actor, query: ListTasksQuery) {
  const now = new Date();
  const filters: Prisma.TaskWhereInput = {};
  const and: Prisma.TaskWhereInput[] = [];

  switch (query.scope) {
    case 'open':
      and.push({ status: { not: TaskStatus.COMPLETED } });
      break;
    case 'overdue':
      and.push({ status: { not: TaskStatus.COMPLETED }, dueDate: { lt: now } });
      break;
    case 'completed':
      filters.status = TaskStatus.COMPLETED;
      break;
    case 'all':
    default:
      break;
  }

  if (query.status) filters.status = query.status;
  if (query.priority) filters.priority = query.priority;
  if (query.projectId) filters.projectId = query.projectId;
  if (query.milestoneId) filters.milestoneId = query.milestoneId;
  if (query.clientId) filters.project = { clientId: query.clientId };

  if (query.assignedToId === 'me') filters.assignedToId = actor.userId;
  else if (query.assignedToId === 'unassigned') filters.assignedToId = null;
  else if (query.assignedToId) filters.assignedToId = query.assignedToId;

  if (query.search) {
    filters.OR = [
      { title: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
      { project: { title: { contains: query.search, mode: 'insensitive' } } },
      { project: { projectCode: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  // Employees see tasks only in projects they manage or joined.
  const visibility: Prisma.TaskWhereInput = isEmployee(actor)
    ? { project: projectVisibilityWhere(actor) }
    : {};

  const where: Prisma.TaskWhereInput = { AND: [visibility, filters, ...and] };

  const orderBy: Prisma.TaskOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { id: 'asc' },
  ];

  const skip = (query.page - 1) * query.pageSize;
  const [total, rows] = await prisma.$transaction([
    prisma.task.count({ where }),
    prisma.task.findMany({ where, include: taskInclude, orderBy, skip, take: query.pageSize }),
  ]);

  return {
    items: rows.map((row) => serializeTask(row, now)),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function getTaskById(actor: Actor, id: string) {
  const task = await prisma.task.findUnique({ where: { id }, include: taskInclude });
  if (!task) throw new AppError(404, 'NOT_FOUND', 'Task not found.');
  await assertProjectAccess(actor, task.projectId);
  return serializeTask(task, new Date());
}

export async function createTask(actor: Actor, input: CreateTaskInput) {
  const project = await loadProject(input.projectId);
  await assertProjectAccess(actor, input.projectId);
  if (project.archivedAt !== null) {
    throw new AppError(409, 'CONFLICT', 'Restore the archived project before you add tasks.');
  }

  const milestoneId = input.milestoneId ?? null;
  await validateMilestone(input.projectId, milestoneId);
  await validateActiveUser(input.assignedToId);

  const created = await prisma.task.create({
    data: {
      projectId: input.projectId,
      milestoneId,
      title: input.title,
      description: input.description ?? null,
      assignedToId: input.assignedToId ?? null,
      priority: input.priority,
      status: TaskStatus.TODO,
      startDate: input.startDate,
      dueDate: input.dueDate,
      estimatedHours: input.estimatedHours ?? null,
      actualHours: input.actualHours ?? null,
      createdById: actor.userId,
    },
    include: taskInclude,
  });

  if (created.assignedToId && created.assignedToId !== actor.userId) {
    await notify({
      userIds: [created.assignedToId],
      type: 'TASK_ASSIGNED',
      title: 'Task assigned to you',
      message: `You were assigned task "${created.title}" in project "${project.title}".`,
      entityType: 'TASK',
      entityId: created.id,
    });
  }
  return serializeTask(created, new Date());
}

export async function updateTask(actor: Actor, id: string, input: UpdateTaskInput) {
  const target = await prisma.task.findUnique({
    where: { id },
    include: { project: { select: { archivedAt: true } } },
  });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Task not found.');
  await assertProjectAccess(actor, target.projectId);

  if (isEmployee(actor)) {
    if (target.assignedToId !== actor.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can update only tasks assigned to you.');
    }
    const definedKeys = Object.keys(input).filter(
      (key) => (input as Record<string, unknown>)[key] !== undefined,
    );
    if (definedKeys.some((key) => key !== 'actualHours')) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Employees can update only their actual hours on tasks assigned to them.',
      );
    }
  }

  if (target.project.archivedAt !== null) {
    throw new AppError(409, 'CONFLICT', 'Restore the archived project before you edit tasks.');
  }

  const nextProjectId = input.projectId ?? target.projectId;
  const projectChanged = nextProjectId !== target.projectId;
  let nextMilestoneId: string | null;
  if (input.milestoneId !== undefined) nextMilestoneId = input.milestoneId;
  else if (projectChanged) nextMilestoneId = null;
  else nextMilestoneId = target.milestoneId;

  if (projectChanged) {
    const project = await loadProject(nextProjectId);
    await assertProjectAccess(actor, nextProjectId);
    if (project.archivedAt !== null) {
      throw new AppError(409, 'CONFLICT', 'Tasks cannot move to an archived project.');
    }
  }
  await validateMilestone(nextProjectId, nextMilestoneId);

  const nextStart = input.startDate ?? target.startDate;
  const nextDue = input.dueDate ?? target.dueDate;
  validateDateRange(nextStart, nextDue, 'dueDate', 'The due date cannot be before the start date.');

  const data: Prisma.TaskUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description;
  if (input.priority !== undefined) data.priority = input.priority;
  if (input.startDate !== undefined) data.startDate = input.startDate;
  if (input.dueDate !== undefined) data.dueDate = input.dueDate;
  if (input.estimatedHours !== undefined) data.estimatedHours = input.estimatedHours;
  if (input.actualHours !== undefined) data.actualHours = input.actualHours;

  if (projectChanged) data.project = { connect: { id: nextProjectId } };
  if (input.milestoneId !== undefined || projectChanged) {
    data.milestone = nextMilestoneId ? { connect: { id: nextMilestoneId } } : { disconnect: true };
  }
  if (input.assignedToId !== undefined) {
    await validateActiveUser(input.assignedToId);
    data.assignedTo = input.assignedToId
      ? { connect: { id: input.assignedToId } }
      : { disconnect: true };
  }

  await prisma.task.update({ where: { id }, data });
  const updated = await prisma.task.findUniqueOrThrow({ where: { id }, include: taskInclude });

  if (
    input.assignedToId &&
    input.assignedToId !== target.assignedToId &&
    input.assignedToId !== actor.userId
  ) {
    await notify({
      userIds: [input.assignedToId],
      type: 'TASK_ASSIGNED',
      title: 'Task assigned to you',
      message: `You were assigned task "${updated.title}" in project "${updated.project.title}".`,
      entityType: 'TASK',
      entityId: id,
    });
  }
  return serializeTask(updated, new Date());
}

export async function updateTaskStatus(actor: Actor, id: string, nextStatus: TaskStatus) {
  const target = await prisma.task.findUnique({
    where: { id },
    include: { project: { select: { projectManagerId: true, archivedAt: true } } },
  });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Task not found.');
  await assertProjectAccess(actor, target.projectId);

  // Employees can move tasks assigned to them, or tasks in a project they manage.
  if (
    isEmployee(actor) &&
    target.assignedToId !== actor.userId &&
    target.project.projectManagerId !== actor.userId
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You can change the status only of tasks assigned to you.',
    );
  }
  if (target.project.archivedAt !== null) {
    throw new AppError(409, 'CONFLICT', 'Restore the archived project before you change task status.');
  }

  if (target.status === nextStatus) {
    const same = await prisma.task.findUniqueOrThrow({ where: { id }, include: taskInclude });
    return serializeTask(same, new Date());
  }
  if (!TASK_TRANSITIONS[target.status].includes(nextStatus)) {
    throw new AppError(
      400,
      'INVALID_TRANSITION',
      `Cannot change status from ${target.status} to ${nextStatus}.`,
    );
  }

  const updated = await prisma.task.update({
    where: { id },
    data: {
      status: nextStatus,
      completedAt: nextStatus === TaskStatus.COMPLETED ? new Date() : null,
    },
    include: taskInclude,
  });

  const recipients = [
    target.project.projectManagerId,
    target.createdById,
    target.assignedToId,
  ].filter((userId): userId is string => Boolean(userId));
  await notify({
    userIds: recipients,
    excludeUserId: actor.userId,
    type: 'TASK_STATUS_CHANGED',
    title: 'Task status changed',
    message: `Task "${target.title}" moved from ${target.status} to ${nextStatus}.`,
    entityType: 'TASK',
    entityId: id,
  });
  return serializeTask(updated, new Date());
}
