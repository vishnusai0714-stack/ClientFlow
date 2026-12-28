import { Prisma, type ProjectStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import {
  assertProjectAccess,
  projectVisibilityWhere,
  type Actor,
} from '../access/access.service.js';
import type {
  CreateProjectInput,
  ListProjectsQuery,
  SetProjectTeamInput,
  UpdateProjectInput,
} from './projects.schema.js';
import { notify, notifyRoles } from '../notifications/notifications.service.js';
import {
  CLOSED_PROJECT_STATUSES,
  computeTaskProgress,
  isTaskOverdue,
  UPCOMING_DAYS,
} from './progress.js';

const memberUserSelect = { id: true, name: true, email: true, role: true } as const;

const projectListInclude = {
  client: { select: { id: true, companyName: true, status: true } },
  projectManager: { select: memberUserSelect },
  createdBy: { select: { id: true, name: true } },
  tasks: { select: { status: true, dueDate: true } },
} satisfies Prisma.ProjectInclude;

const projectDetailInclude = {
  client: { select: { id: true, companyName: true, status: true } },
  projectManager: { select: memberUserSelect },
  createdBy: { select: { id: true, name: true } },
  members: {
    orderBy: { createdAt: 'asc' },
    include: {
      user: { select: { id: true, name: true, email: true, role: true, isActive: true } },
      assignedBy: { select: { id: true, name: true } },
    },
  },
  milestones: {
    orderBy: [{ sequence: 'asc' }, { createdAt: 'asc' }],
    include: { tasks: { select: { status: true, dueDate: true } } },
  },
  tasks: {
    orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    include: {
      project: { select: { id: true, title: true, projectCode: true, status: true, archivedAt: true } },
      milestone: { select: { id: true, title: true, status: true } },
      assignedTo: { select: memberUserSelect },
      createdBy: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.ProjectInclude;

type ProjectListRow = Prisma.ProjectGetPayload<{ include: typeof projectListInclude }>;
type ProjectDetailRow = Prisma.ProjectGetPayload<{ include: typeof projectDetailInclude }>;

function serializeListProject(project: ProjectListRow, now: Date) {
  const { tasks, ...rest } = project;
  return { ...rest, progress: computeTaskProgress(tasks, now) };
}

function serializeDetailProject(project: ProjectDetailRow, now: Date) {
  return {
    ...project,
    progress: computeTaskProgress(project.tasks, now),
    milestones: project.milestones.map((milestone) => {
      const { tasks, ...rest } = milestone;
      return { ...rest, progress: computeTaskProgress(tasks, now) };
    }),
    tasks: project.tasks.map((task) => ({ ...task, isOverdue: isTaskOverdue(task, now) })),
  };
}

export function normalizeProjectCode(code: string): string {
  return code.trim().toUpperCase();
}

export function validateDateRange(
  startDate: Date,
  endDate: Date,
  field: string,
  message: string,
): void {
  if (endDate.getTime() < startDate.getTime()) {
    throw new AppError(400, 'VALIDATION_ERROR', message, [{ path: field, message }]);
  }
}

async function validateClientExists(clientId: string): Promise<void> {
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } });
  if (!client) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The selected client does not exist.', [
      { path: 'clientId', message: 'The selected client does not exist.' },
    ]);
  }
}

async function validateActiveUser(
  userId: string | null | undefined,
  field: string,
  label: string,
): Promise<void> {
  if (userId === null || userId === undefined) return;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isActive: true },
  });
  if (!user || !user.isActive) {
    const message = `The ${label} does not exist or is inactive.`;
    throw new AppError(400, 'VALIDATION_ERROR', message, [{ path: field, message }]);
  }
}

export async function listProjects(actor: Actor, query: ListProjectsQuery) {
  const now = new Date();
  const filters: Prisma.ProjectWhereInput = {};
  const and: Prisma.ProjectWhereInput[] = [];

  if (query.archived) {
    filters.archivedAt = { not: null };
  } else if (!query.includeArchived) {
    filters.archivedAt = null;
  }

  if (query.status) filters.status = query.status;
  if (query.priority) filters.priority = query.priority;
  if (query.clientId) filters.clientId = query.clientId;

  if (query.projectManagerId === 'me') filters.projectManagerId = actor.userId;
  else if (query.projectManagerId === 'unassigned') filters.projectManagerId = null;
  else if (query.projectManagerId) filters.projectManagerId = query.projectManagerId;

  switch (query.scope) {
    case 'overdue':
      and.push({
        archivedAt: null,
        status: { notIn: [...CLOSED_PROJECT_STATUSES] },
        deadline: { lt: now },
      });
      break;
    case 'upcoming': {
      const until = new Date(now);
      until.setDate(until.getDate() + UPCOMING_DAYS);
      and.push({
        archivedAt: null,
        status: { notIn: [...CLOSED_PROJECT_STATUSES] },
        deadline: { gte: now, lte: until },
      });
      break;
    }
    case 'all':
    default:
      break;
  }

  if (query.search) {
    filters.OR = [
      { title: { contains: query.search, mode: 'insensitive' } },
      { projectCode: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
      { scope: { contains: query.search, mode: 'insensitive' } },
      { serviceCategory: { contains: query.search, mode: 'insensitive' } },
      { client: { companyName: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const visibility = projectVisibilityWhere(actor);
  const where: Prisma.ProjectWhereInput = { AND: [visibility, filters, ...and] };

  const orderBy: Prisma.ProjectOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { id: 'asc' },
  ];

  const skip = (query.page - 1) * query.pageSize;
  const [total, rows] = await prisma.$transaction([
    prisma.project.count({ where }),
    prisma.project.findMany({
      where,
      include: projectListInclude,
      orderBy,
      skip,
      take: query.pageSize,
    }),
  ]);

  return {
    items: rows.map((row) => serializeListProject(row, now)),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function getProjectById(actor: Actor, id: string) {
  const project = await prisma.project.findUnique({
    where: { id },
    include: projectDetailInclude,
  });
  if (!project) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  await assertProjectAccess(actor, id);
  return serializeDetailProject(project, new Date());
}

export async function createProject(actor: Actor, input: CreateProjectInput) {
  await validateClientExists(input.clientId);
  await validateActiveUser(input.projectManagerId, 'projectManagerId', 'project manager');

  const projectCode = normalizeProjectCode(input.projectCode);
  const existing = await prisma.project.findUnique({ where: { projectCode }, select: { id: true } });
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'A project with this project code already exists.');
  }

  const created = await prisma.project.create({
    data: {
      projectCode,
      title: input.title,
      clientId: input.clientId,
      description: input.description ?? null,
      scope: input.scope ?? null,
      serviceCategory: input.serviceCategory ?? null,
      projectManagerId: input.projectManagerId ?? null,
      startDate: input.startDate,
      deadline: input.deadline,
      estimatedBudget: input.estimatedBudget ?? null,
      actualCost: input.actualCost ?? null,
      priority: input.priority,
      status: input.status,
      createdById: actor.userId,
      completedAt: input.status === 'COMPLETED' ? new Date() : null,
    },
    select: { id: true },
  });

  await notifyRoles(['ADMIN', 'MANAGER'], {
    excludeUserId: actor.userId,
    type: 'PROJECT_CREATED',
    title: 'New project created',
    message: `Project "${input.title}" (${projectCode}) was created.`,
    entityType: 'PROJECT',
    entityId: created.id,
  });
  if (input.projectManagerId && input.projectManagerId !== actor.userId) {
    const manager = await prisma.user.findUnique({
      where: { id: input.projectManagerId },
      select: { role: true },
    });
    if (manager?.role === 'EMPLOYEE') {
      await notify({
        userIds: [input.projectManagerId],
        type: 'PROJECT_ASSIGNED',
        title: 'Project assigned to you',
        message: `You were assigned as project manager for "${input.title}".`,
        entityType: 'PROJECT',
        entityId: created.id,
      });
    }
  }

  return getProjectById(actor, created.id);
}

export async function updateProject(actor: Actor, id: string, input: UpdateProjectInput) {
  const target = await prisma.project.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  if (target.archivedAt !== null) {
    throw new AppError(409, 'CONFLICT', 'Restore the archived project before you edit it.');
  }

  const data: Prisma.ProjectUpdateInput = {};

  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description;
  if (input.scope !== undefined) data.scope = input.scope;
  if (input.serviceCategory !== undefined) data.serviceCategory = input.serviceCategory;
  if (input.estimatedBudget !== undefined) data.estimatedBudget = input.estimatedBudget;
  if (input.actualCost !== undefined) data.actualCost = input.actualCost;
  if (input.priority !== undefined) data.priority = input.priority;

  if (input.projectCode !== undefined) {
    const projectCode = normalizeProjectCode(input.projectCode);
    if (projectCode !== target.projectCode) {
      const existing = await prisma.project.findUnique({ where: { projectCode }, select: { id: true } });
      if (existing) {
        throw new AppError(409, 'CONFLICT', 'A project with this project code already exists.');
      }
      data.projectCode = projectCode;
    }
  }

  if (input.clientId !== undefined && input.clientId !== target.clientId) {
    await validateClientExists(input.clientId);
    data.client = { connect: { id: input.clientId } };
  }

  if (input.projectManagerId !== undefined) {
    await validateActiveUser(input.projectManagerId, 'projectManagerId', 'project manager');
    data.projectManager = input.projectManagerId
      ? { connect: { id: input.projectManagerId } }
      : { disconnect: true };
  }

  const nextStart = input.startDate ?? target.startDate;
  const nextDeadline = input.deadline ?? target.deadline;
  validateDateRange(
    nextStart,
    nextDeadline,
    'deadline',
    'The deadline cannot be before the start date.',
  );
  if (input.startDate !== undefined) data.startDate = input.startDate;
  if (input.deadline !== undefined) data.deadline = input.deadline;

  if (input.status !== undefined && input.status !== target.status) {
    data.status = input.status as ProjectStatus;
    data.completedAt = input.status === 'COMPLETED' ? new Date() : null;
  }

  await prisma.project.update({ where: { id }, data });

  if (
    input.projectManagerId !== undefined &&
    input.projectManagerId !== target.projectManagerId
  ) {
    const title = input.title ?? target.title;
    if (input.projectManagerId && input.projectManagerId !== actor.userId) {
      await notify({
        userIds: [input.projectManagerId],
        type: 'PROJECT_MANAGER_CHANGED',
        title: 'You are now a project manager',
        message: `You are now the project manager for "${title}".`,
        entityType: 'PROJECT',
        entityId: id,
      });
    }
    if (
      target.projectManagerId &&
      target.projectManagerId !== actor.userId &&
      target.projectManagerId !== input.projectManagerId
    ) {
      await notify({
        userIds: [target.projectManagerId],
        type: 'PROJECT_MANAGER_CHANGED',
        title: 'Project manager changed',
        message: `You are no longer the project manager for "${title}".`,
        entityType: 'PROJECT',
        entityId: id,
      });
    }
  }

  return getProjectById(actor, id);
}

export async function archiveProject(actor: Actor, id: string) {
  const target = await prisma.project.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  if (target.archivedAt === null) {
    await prisma.project.update({ where: { id }, data: { archivedAt: new Date() } });
  }
  return getProjectById(actor, id);
}

export async function restoreProject(actor: Actor, id: string) {
  const target = await prisma.project.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  if (target.archivedAt !== null) {
    await prisma.project.update({ where: { id }, data: { archivedAt: null } });
  }
  return getProjectById(actor, id);
}

// ---------- Project team ----------

async function loadTeam(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      projectManager: { select: memberUserSelect },
      members: {
        orderBy: { createdAt: 'asc' },
        include: {
          user: { select: { id: true, name: true, email: true, role: true, isActive: true } },
          assignedBy: { select: { id: true, name: true } },
        },
      },
    },
  });
  if (!project) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  return { projectManager: project.projectManager, members: project.members };
}

export async function getProjectTeam(actor: Actor, id: string) {
  const project = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!project) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  await assertProjectAccess(actor, id);
  return loadTeam(id);
}

/** Replace the team members and set or clear the project manager. */
export async function setProjectTeam(actor: Actor, id: string, input: SetProjectTeamInput) {
  const project = await prisma.project.findUnique({
    where: { id },
    include: { members: { select: { userId: true } } },
  });
  if (!project) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  const previousMemberIds = new Set(project.members.map((member) => member.userId));

  const memberIds = [...new Set(input.memberIds)];
  if (memberIds.length > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: memberIds } },
      select: { id: true, isActive: true },
    });
    if (users.length !== memberIds.length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'One or more team members do not exist.');
    }
    if (users.some((user) => !user.isActive)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Inactive users cannot be added to a project team.');
    }
  }

  const managerProvided = input.projectManagerId !== undefined;
  if (managerProvided) {
    await validateActiveUser(input.projectManagerId, 'projectManagerId', 'project manager');
  }

  await prisma.$transaction(async (tx) => {
    if (memberIds.length === 0) {
      await tx.projectMember.deleteMany({ where: { projectId: id } });
    } else {
      await tx.projectMember.deleteMany({ where: { projectId: id, userId: { notIn: memberIds } } });
      await tx.projectMember.createMany({
        data: memberIds.map((userId) => ({ projectId: id, userId, assignedById: actor.userId })),
        skipDuplicates: true,
      });
    }
    if (managerProvided) {
      await tx.project.update({
        where: { id },
        data: { projectManagerId: input.projectManagerId ?? null },
      });
    }
  });

  const newManagerId = managerProvided ? (input.projectManagerId ?? null) : project.projectManagerId;
  const managerChanged = managerProvided && newManagerId !== project.projectManagerId;
  const addedMembers = memberIds.filter(
    (userId) => !previousMemberIds.has(userId) && userId !== newManagerId,
  );
  if (addedMembers.length > 0) {
    await notify({
      userIds: addedMembers,
      excludeUserId: actor.userId,
      type: 'PROJECT_ASSIGNED',
      title: 'Project assigned to you',
      message: `You were added to project "${project.title}".`,
      entityType: 'PROJECT',
      entityId: id,
    });
  }
  if (managerChanged) {
    if (newManagerId && newManagerId !== actor.userId) {
      await notify({
        userIds: [newManagerId],
        type: 'PROJECT_ASSIGNED',
        title: 'You are now a project manager',
        message: `You are now the project manager for "${project.title}".`,
        entityType: 'PROJECT',
        entityId: id,
      });
    }
    if (
      project.projectManagerId &&
      project.projectManagerId !== actor.userId &&
      project.projectManagerId !== newManagerId
    ) {
      await notify({
        userIds: [project.projectManagerId],
        type: 'PROJECT_MANAGER_CHANGED',
        title: 'Project manager changed',
        message: `You are no longer the project manager for "${project.title}".`,
        entityType: 'PROJECT',
        entityId: id,
      });
    }
  }

  return loadTeam(id);
}
