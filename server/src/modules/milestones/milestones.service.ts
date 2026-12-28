import { MilestoneStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { assertProjectAccess, type Actor } from '../access/access.service.js';
import { notifyProjectTeam } from '../notifications/notifications.service.js';
import { computeTaskProgress } from '../projects/progress.js';
import { validateDateRange } from '../projects/projects.service.js';
import type {
  CreateMilestoneInput,
  UpdateMilestoneInput,
} from './milestones.schema.js';

/** Allowed status moves through PATCH /milestones/:id/status. */
export const MILESTONE_TRANSITIONS: Record<MilestoneStatus, MilestoneStatus[]> = {
  NOT_STARTED: ['IN_PROGRESS', 'BLOCKED', 'COMPLETED'],
  IN_PROGRESS: ['NOT_STARTED', 'BLOCKED', 'COMPLETED'],
  BLOCKED: ['NOT_STARTED', 'IN_PROGRESS'],
  COMPLETED: ['IN_PROGRESS'],
};

const milestoneInclude = {
  tasks: { select: { status: true, dueDate: true } },
} satisfies Prisma.MilestoneInclude;

type MilestoneRow = Prisma.MilestoneGetPayload<{ include: typeof milestoneInclude }>;

function serializeMilestone(milestone: MilestoneRow, now: Date) {
  const { tasks, ...rest } = milestone;
  return { ...rest, progress: computeTaskProgress(tasks, now) };
}

async function loadProject(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, archivedAt: true, title: true },
  });
  if (!project) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  return project;
}

async function loadEditableMilestone(actor: Actor, id: string) {
  const milestone = await prisma.milestone.findUnique({
    where: { id },
    include: { project: { select: { archivedAt: true } } },
  });
  if (!milestone) throw new AppError(404, 'NOT_FOUND', 'Milestone not found.');
  await assertProjectAccess(actor, milestone.projectId);
  if (milestone.project.archivedAt !== null) {
    throw new AppError(409, 'CONFLICT', 'Restore the archived project before you change milestones.');
  }
  return milestone;
}

export async function listMilestones(actor: Actor, projectId: string) {
  const project = await loadProject(projectId);
  await assertProjectAccess(actor, project.id);
  const now = new Date();
  const rows = await prisma.milestone.findMany({
    where: { projectId },
    orderBy: [{ sequence: 'asc' }, { createdAt: 'asc' }],
    include: milestoneInclude,
  });
  return rows.map((row) => serializeMilestone(row, now));
}

export async function createMilestone(actor: Actor, projectId: string, input: CreateMilestoneInput) {
  const project = await loadProject(projectId);
  await assertProjectAccess(actor, projectId);
  if (project.archivedAt !== null) {
    throw new AppError(409, 'CONFLICT', 'Restore the archived project before you add milestones.');
  }

  const last = await prisma.milestone.findFirst({
    where: { projectId },
    orderBy: { sequence: 'desc' },
    select: { sequence: true },
  });

  const created = await prisma.milestone.create({
    data: {
      projectId,
      title: input.title,
      description: input.description ?? null,
      sequence: (last?.sequence ?? 0) + 1,
      startDate: input.startDate,
      dueDate: input.dueDate,
    },
    include: milestoneInclude,
  });

  await notifyProjectTeam(projectId, {
    excludeUserId: actor.userId,
    type: 'MILESTONE_ASSIGNED',
    title: 'New project milestone',
    message: `Milestone "${created.title}" was added to project "${project.title}".`,
    entityType: 'MILESTONE',
    entityId: created.id,
  });
  return serializeMilestone(created, new Date());
}

export async function updateMilestone(actor: Actor, id: string, input: UpdateMilestoneInput) {
  const target = await loadEditableMilestone(actor, id);

  const nextStart = input.startDate ?? target.startDate;
  const nextDue = input.dueDate ?? target.dueDate;
  validateDateRange(nextStart, nextDue, 'dueDate', 'The due date cannot be before the start date.');

  const data: Prisma.MilestoneUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description;
  if (input.startDate !== undefined) data.startDate = input.startDate;
  if (input.dueDate !== undefined) data.dueDate = input.dueDate;

  if (input.sequence !== undefined) {
    await prisma.$transaction(async (tx) => {
      const rows = await tx.milestone.findMany({
        where: { projectId: target.projectId },
        orderBy: [{ sequence: 'asc' }, { createdAt: 'asc' }],
        select: { id: true },
      });
      const ordered = rows.map((row) => row.id).filter((rowId) => rowId !== id);
      const index = Math.min(Math.max(input.sequence! - 1, 0), ordered.length);
      ordered.splice(index, 0, id);
      for (let i = 0; i < ordered.length; i += 1) {
        await tx.milestone.update({
          where: { id: ordered[i]! },
          data: { sequence: i + 1 },
        });
      }
      if (Object.keys(data).length > 0) {
        await tx.milestone.update({ where: { id }, data });
      }
    });
  } else {
    await prisma.milestone.update({ where: { id }, data });
  }

  const updated = await prisma.milestone.findUniqueOrThrow({
    where: { id },
    include: milestoneInclude,
  });
  return serializeMilestone(updated, new Date());
}

export async function updateMilestoneStatus(
  actor: Actor,
  id: string,
  nextStatus: MilestoneStatus,
) {
  const target = await loadEditableMilestone(actor, id);

  if (target.status === nextStatus) {
    const same = await prisma.milestone.findUniqueOrThrow({
      where: { id },
      include: milestoneInclude,
    });
    return serializeMilestone(same, new Date());
  }
  if (!MILESTONE_TRANSITIONS[target.status].includes(nextStatus)) {
    throw new AppError(
      400,
      'INVALID_TRANSITION',
      `Cannot change status from ${target.status} to ${nextStatus}.`,
    );
  }

  const updated = await prisma.milestone.update({
    where: { id },
    data: {
      status: nextStatus,
      completedAt: nextStatus === MilestoneStatus.COMPLETED ? new Date() : null,
    },
    include: milestoneInclude,
  });

  const completed = nextStatus === MilestoneStatus.COMPLETED;
  await notifyProjectTeam(target.projectId, {
    excludeUserId: actor.userId,
    type: completed ? 'MILESTONE_COMPLETED' : 'MILESTONE_STATUS_CHANGED',
    title: completed ? 'Milestone completed' : 'Milestone status changed',
    message: completed
      ? `Milestone "${target.title}" was completed.`
      : `Milestone "${target.title}" moved from ${target.status} to ${nextStatus}.`,
    entityType: 'MILESTONE',
    entityId: id,
  });
  return serializeMilestone(updated, new Date());
}
