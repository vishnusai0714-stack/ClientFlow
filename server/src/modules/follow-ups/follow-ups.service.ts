import { FollowUpStatus, Prisma, type FollowUpPriority } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import {
  canViewFollowUp,
  followUpVisibilityWhere,
  isEmployee,
  type Actor,
} from '../access/access.service.js';
import { notify } from '../notifications/notifications.service.js';
import type {
  CreateFollowUpInput,
  ListFollowUpsQuery,
  UpdateFollowUpInput,
} from './follow-ups.schema.js';

/** Open statuses. An overdue follow-up keeps its status and is only flagged by the API/UI. */
export const ACTIVE_FOLLOW_UP_STATUSES: FollowUpStatus[] = [
  FollowUpStatus.PENDING,
  FollowUpStatus.IN_PROGRESS,
];

/** Allowed status moves through PATCH /follow-ups/:id/status. */
export const FOLLOW_UP_TRANSITIONS: Record<FollowUpStatus, FollowUpStatus[]> = {
  PENDING: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const assigneeSelect = { id: true, name: true, email: true, role: true } as const;

const followUpInclude = {
  client: { select: { id: true, companyName: true, status: true } },
  enquiry: { select: { id: true, title: true, status: true } },
  assignedTo: { select: assigneeSelect },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.FollowUpInclude;

function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/** Day boundaries used for "today" and "upcoming" in the server's local time zone. */
export function dayBoundaries(now: Date = new Date()): {
  startOfToday: Date;
  startOfTomorrow: Date;
} {
  const startOfToday = startOfDay(now);
  return { startOfToday, startOfTomorrow: addDays(startOfToday, 1) };
}

async function validateAssignee(assignedToId: string | null): Promise<void> {
  if (assignedToId === null) return;
  const user = await prisma.user.findUnique({ where: { id: assignedToId } });
  if (!user || !user.isActive) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The assigned user does not exist or is inactive.');
  }
}

async function validateTargets(clientId: string | null, enquiryId: string | null): Promise<void> {
  if (!clientId && !enquiryId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A follow-up needs a client or an enquiry.');
  }
  if (clientId) {
    const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } });
    if (!client) throw new AppError(400, 'VALIDATION_ERROR', 'The selected client does not exist.');
  }
  if (enquiryId) {
    const enquiry = await prisma.enquiry.findUnique({ where: { id: enquiryId }, select: { id: true } });
    if (!enquiry) throw new AppError(400, 'VALIDATION_ERROR', 'The selected enquiry does not exist.');
  }
}

/**
 * Employees may create a follow-up only for a client or enquiry they can work
 * with, and it must be assigned to themselves.
 */
async function checkEmployeeTargets(actor: Actor, clientId: string | null, enquiryId: string | null) {
  let allowed = false;
  if (clientId) {
    const row = await prisma.clientAssignment.findUnique({
      where: { clientId_userId: { clientId, userId: actor.userId } },
      select: { id: true },
    });
    if (row) allowed = true;
  }
  if (!allowed && enquiryId) {
    const enquiry = await prisma.enquiry.findUnique({
      where: { id: enquiryId },
      select: { assignedToId: true },
    });
    if (enquiry?.assignedToId === actor.userId) allowed = true;
  }
  if (!allowed) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You can create follow-ups only for clients assigned to you or enquiries assigned to you.',
    );
  }
}

export async function listFollowUps(actor: Actor, query: ListFollowUpsQuery) {
  const now = new Date();
  const { startOfToday, startOfTomorrow } = dayBoundaries(now);
  const filters: Prisma.FollowUpWhereInput = {};
  const and: Prisma.FollowUpWhereInput[] = [];

  switch (query.scope) {
    case 'today':
      and.push({ scheduledAt: { gte: startOfToday, lt: startOfTomorrow } });
      break;
    case 'upcoming':
      and.push({ status: { in: ACTIVE_FOLLOW_UP_STATUSES }, scheduledAt: { gte: startOfTomorrow } });
      break;
    case 'overdue':
      and.push({ status: { in: ACTIVE_FOLLOW_UP_STATUSES }, scheduledAt: { lt: now } });
      break;
    case 'completed':
      filters.status = FollowUpStatus.COMPLETED;
      break;
    case 'all':
    default:
      break;
  }

  if (query.status) filters.status = query.status;
  if (query.priority) filters.priority = query.priority;
  if (query.clientId) filters.clientId = query.clientId;
  if (query.enquiryId) filters.enquiryId = query.enquiryId;

  if (query.assignedToId === 'unassigned') filters.assignedToId = null;
  else if (query.assignedToId === 'me') filters.assignedToId = actor.userId;
  else if (query.assignedToId) filters.assignedToId = query.assignedToId;

  if (query.dateFrom || query.dateTo) {
    const range: Prisma.DateTimeFilter = {};
    if (query.dateFrom) range.gte = query.dateFrom;
    if (query.dateTo) range.lte = query.dateTo;
    and.push({ scheduledAt: range });
  }

  if (query.search) {
    filters.OR = [
      { title: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
      { nextAction: { contains: query.search, mode: 'insensitive' } },
      { client: { companyName: { contains: query.search, mode: 'insensitive' } } },
      { enquiry: { title: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const visibility = await followUpVisibilityWhere(actor);
  const where: Prisma.FollowUpWhereInput = { AND: [visibility, filters, ...and] };

  const orderBy: Prisma.FollowUpOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { id: 'asc' },
  ];

  const skip = (query.page - 1) * query.pageSize;
  const [total, items] = await prisma.$transaction([
    prisma.followUp.count({ where }),
    prisma.followUp.findMany({
      where,
      include: followUpInclude,
      orderBy,
      skip,
      take: query.pageSize,
    }),
  ]);

  return {
    items,
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function getFollowUpById(actor: Actor, id: string) {
  const followUp = await prisma.followUp.findUnique({ where: { id }, include: followUpInclude });
  if (!followUp) throw new AppError(404, 'NOT_FOUND', 'Follow-up not found.');
  if (!(await canViewFollowUp(actor, followUp))) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this follow-up.');
  }
  return followUp;
}

export async function createFollowUp(actor: Actor, input: CreateFollowUpInput) {
  const clientId = input.clientId ?? null;
  const enquiryId = input.enquiryId ?? null;
  await validateTargets(clientId, enquiryId);

  let assignedToId = input.assignedToId ?? null;
  if (isEmployee(actor)) {
    await checkEmployeeTargets(actor, clientId, enquiryId);
    if (assignedToId !== null && assignedToId !== actor.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot assign follow-ups to other users.');
    }
    assignedToId = actor.userId;
  } else {
    await validateAssignee(assignedToId);
  }

  const created = await prisma.followUp.create({
    data: {
      title: input.title,
      description: input.description ?? null,
      clientId,
      enquiryId,
      assignedToId,
      priority: input.priority,
      scheduledAt: input.scheduledAt,
      nextAction: input.nextAction ?? null,
      createdById: actor.userId,
      status: FollowUpStatus.PENDING,
    },
    include: followUpInclude,
  });

  if (created.assignedToId && created.assignedToId !== actor.userId) {
    await notify({
      userIds: [created.assignedToId],
      type: 'FOLLOW_UP_ASSIGNED',
      title: 'Follow-up assigned to you',
      message: `Follow-up "${created.title}" is scheduled for ${created.scheduledAt.toLocaleDateString('en-GB')}.`,
      entityType: 'FOLLOW_UP',
      entityId: created.id,
    });
  }
  return created;
}

export async function updateFollowUp(actor: Actor, id: string, input: UpdateFollowUpInput) {
  const target = await prisma.followUp.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Follow-up not found.');

  if (isEmployee(actor)) {
    if (target.assignedToId !== actor.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can update only follow-ups assigned to you.');
    }
    const definedKeys = Object.keys(input).filter(
      (key) => (input as Record<string, unknown>)[key] !== undefined,
    );
    if (definedKeys.some((key) => key !== 'nextAction')) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Employees can update only the next action on follow-ups assigned to them.',
      );
    }
  }

  if (target.status === FollowUpStatus.COMPLETED || target.status === FollowUpStatus.CANCELLED) {
    throw new AppError(
      409,
      'CONFLICT',
      'Completed or cancelled follow-ups cannot be edited.',
    );
  }

  const data: Prisma.FollowUpUpdateInput = {};

  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description;
  if (input.priority !== undefined) data.priority = input.priority as FollowUpPriority;
  if (input.scheduledAt !== undefined) data.scheduledAt = input.scheduledAt;
  if (input.nextAction !== undefined) data.nextAction = input.nextAction;

  const nextClientId = input.clientId !== undefined ? input.clientId : target.clientId;
  const nextEnquiryId = input.enquiryId !== undefined ? input.enquiryId : target.enquiryId;
  const targetsChanged =
    (input.clientId !== undefined && input.clientId !== target.clientId) ||
    (input.enquiryId !== undefined && input.enquiryId !== target.enquiryId);

  if (targetsChanged) {
    await validateTargets(nextClientId, nextEnquiryId);
    data.client = nextClientId ? { connect: { id: nextClientId } } : { disconnect: true };
    data.enquiry = nextEnquiryId ? { connect: { id: nextEnquiryId } } : { disconnect: true };
  }

  if (input.assignedToId !== undefined) {
    await validateAssignee(input.assignedToId);
    data.assignedTo = input.assignedToId
      ? { connect: { id: input.assignedToId } }
      : { disconnect: true };
  }

  const updated = await prisma.followUp.update({ where: { id }, data, include: followUpInclude });
  if (
    input.assignedToId &&
    input.assignedToId !== target.assignedToId &&
    input.assignedToId !== actor.userId
  ) {
    await notify({
      userIds: [input.assignedToId],
      type: 'FOLLOW_UP_ASSIGNED',
      title: 'Follow-up assigned to you',
      message: `Follow-up "${updated.title}" is scheduled for ${updated.scheduledAt.toLocaleDateString('en-GB')}.`,
      entityType: 'FOLLOW_UP',
      entityId: id,
    });
  }
  return updated;
}

export async function updateFollowUpStatus(
  actor: Actor,
  id: string,
  nextStatus: FollowUpStatus,
) {
  const target = await prisma.followUp.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Follow-up not found.');

  if (isEmployee(actor) && target.assignedToId !== actor.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can change the status only of follow-ups assigned to you.');
  }
  if (target.status === nextStatus) {
    return prisma.followUp.findUniqueOrThrow({ where: { id }, include: followUpInclude });
  }
  if (!FOLLOW_UP_TRANSITIONS[target.status].includes(nextStatus)) {
    throw new AppError(
      400,
      'INVALID_TRANSITION',
      `Cannot change status from ${target.status} to ${nextStatus}.`,
    );
  }

  return prisma.followUp.update({
    where: { id },
    data: {
      status: nextStatus,
      completedAt: nextStatus === FollowUpStatus.COMPLETED ? new Date() : null,
    },
    include: followUpInclude,
  });
}

export interface FollowUpSummary {
  total: number;
  pending: number;
  inProgress: number;
  dueToday: number;
  upcoming: number;
  overdue: number;
  completed: number;
  cancelled: number;
  assignedToMe: number;
}

export async function getFollowUpSummary(actor: Actor): Promise<FollowUpSummary> {
  const now = new Date();
  const { startOfToday, startOfTomorrow } = dayBoundaries(now);
  const visibility = await followUpVisibilityWhere(actor);
  const scope = (extra: Prisma.FollowUpWhereInput): Prisma.FollowUpWhereInput => ({
    AND: [visibility, extra],
  });

  const [
    total,
    pending,
    inProgress,
    dueToday,
    upcoming,
    overdue,
    completed,
    cancelled,
    assignedToMe,
  ] = await Promise.all([
    prisma.followUp.count({ where: scope({}) }),
    prisma.followUp.count({ where: scope({ status: FollowUpStatus.PENDING }) }),
    prisma.followUp.count({ where: scope({ status: FollowUpStatus.IN_PROGRESS }) }),
    prisma.followUp.count({
      where: scope({
        status: { in: ACTIVE_FOLLOW_UP_STATUSES },
        scheduledAt: { gte: startOfToday, lt: startOfTomorrow },
      }),
    }),
    prisma.followUp.count({
      where: scope({
        status: { in: ACTIVE_FOLLOW_UP_STATUSES },
        scheduledAt: { gte: startOfTomorrow },
      }),
    }),
    prisma.followUp.count({
      where: scope({ status: { in: ACTIVE_FOLLOW_UP_STATUSES }, scheduledAt: { lt: now } }),
    }),
    prisma.followUp.count({ where: scope({ status: FollowUpStatus.COMPLETED }) }),
    prisma.followUp.count({ where: scope({ status: FollowUpStatus.CANCELLED }) }),
    prisma.followUp.count({
      where: scope({ status: { in: ACTIVE_FOLLOW_UP_STATUSES }, assignedToId: actor.userId }),
    }),
  ]);

  return { total, pending, inProgress, dueToday, upcoming, overdue, completed, cancelled, assignedToMe };
}
