import {
  ClientStatus,
  EnquiryStatus,
  Prisma,
  type Enquiry,
  type EnquirySource,
  type Role,
} from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { normalizeCompanyName } from '../clients/clients.schema.js';
import { notify, notifyRoles } from '../notifications/notifications.service.js';
import type {
  ConvertEnquiryInput,
  CreateEnquiryInput,
  ListEnquiriesQuery,
  UpdateEnquiryInput,
} from './enquiries.schema.js';

export interface Actor {
  userId: string;
  role: Role;
}

/** Allowed status moves through the normal status endpoint. CONVERTED has its own action. */
export const ENQUIRY_TRANSITIONS: Record<EnquiryStatus, EnquiryStatus[]> = {
  NEW: ['CONTACTED', 'LOST'],
  CONTACTED: ['QUALIFIED', 'LOST'],
  QUALIFIED: ['PROPOSAL_SENT', 'LOST'],
  PROPOSAL_SENT: ['LOST'],
  CONVERTED: [],
  LOST: [],
};

/** Statuses from which an enquiry can be converted into a client. */
export const CONVERTIBLE_STATUSES: EnquiryStatus[] = ['QUALIFIED', 'PROPOSAL_SENT'];

const assigneeSelect = { id: true, name: true, email: true, role: true } as const;

const enquiryInclude = {
  assignedTo: { select: assigneeSelect },
  convertedClient: { select: { id: true, companyName: true, status: true } },
} satisfies Prisma.EnquiryInclude;

export interface PaginatedEnquiries {
  items: Enquiry[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

function isEmployee(actor: Actor): boolean {
  return actor.role === 'EMPLOYEE';
}

async function validateAssignee(assignedToId: string | null): Promise<void> {
  if (assignedToId === null) return;
  const user = await prisma.user.findUnique({ where: { id: assignedToId } });
  if (!user || !user.isActive) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The assigned user does not exist or is inactive.');
  }
}

export async function listEnquiries(
  actor: Actor,
  query: ListEnquiriesQuery,
): Promise<PaginatedEnquiries> {
  const where: Prisma.EnquiryWhereInput = {};

  // Employees see only the enquiries assigned to them.
  if (isEmployee(actor)) {
    where.assignedToId = actor.userId;
  } else if (query.assignedToId === 'unassigned') {
    where.assignedToId = null;
  } else if (query.assignedToId) {
    where.assignedToId = query.assignedToId;
  }

  if (!query.includeArchived) where.archivedAt = null;
  if (query.status) where.status = query.status;
  if (query.source) where.source = query.source as EnquirySource;

  if (query.search) {
    where.OR = [
      { title: { contains: query.search, mode: 'insensitive' } },
      { companyName: { contains: query.search, mode: 'insensitive' } },
      { contactName: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
      { requestedService: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const orderBy: Prisma.EnquiryOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { id: 'asc' },
  ];

  const skip = (query.page - 1) * query.pageSize;
  const [total, items] = await prisma.$transaction([
    prisma.enquiry.count({ where }),
    prisma.enquiry.findMany({
      where,
      include: enquiryInclude,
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

export async function getEnquiryById(actor: Actor, id: string) {
  const enquiry = await prisma.enquiry.findUnique({ where: { id }, include: enquiryInclude });
  if (!enquiry) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');
  if (isEmployee(actor) && enquiry.assignedToId !== actor.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can view only enquiries assigned to you.');
  }
  return enquiry;
}

export async function createEnquiry(actor: Actor, input: CreateEnquiryInput) {
  // Employees cannot assign work.
  if (isEmployee(actor) && input.assignedToId !== undefined && input.assignedToId !== null) {
    throw new AppError(403, 'FORBIDDEN', 'You cannot assign enquiries.');
  }

  const assignedToId = input.assignedToId ?? null;
  await validateAssignee(assignedToId);

  const created = await prisma.enquiry.create({
    data: {
      title: input.title,
      companyName: input.companyName,
      contactName: input.contactName,
      email: input.email,
      phone: input.phone,
      requestedService: input.requestedService,
      source: input.source,
      description: input.description,
      estimatedBudget: input.estimatedBudget ?? null,
      expectedTimeline: input.expectedTimeline ?? null,
      internalNotes: input.internalNotes ?? null,
      assignedToId,
      receivedAt: input.receivedAt ?? new Date(),
      status: EnquiryStatus.NEW,
    },
    include: enquiryInclude,
  });

  await notifyRoles(['ADMIN', 'MANAGER'], {
    excludeUserId: actor.userId,
    type: 'ENQUIRY_CREATED',
    title: 'New enquiry created',
    message: `Enquiry "${created.title}" from ${created.companyName} was created.`,
    entityType: 'ENQUIRY',
    entityId: created.id,
  });
  if (assignedToId && assignedToId !== actor.userId) {
    const assignee = await prisma.user.findUnique({
      where: { id: assignedToId },
      select: { role: true },
    });
    // Admins and managers already received the creation notification.
    if (assignee?.role === 'EMPLOYEE') {
      await notify({
        userIds: [assignedToId],
        type: 'ENQUIRY_ASSIGNED',
        title: 'Enquiry assigned to you',
        message: `Enquiry "${created.title}" from ${created.companyName} was assigned to you.`,
        entityType: 'ENQUIRY',
        entityId: created.id,
      });
    }
  }
  return created;
}

export async function updateEnquiry(actor: Actor, id: string, input: UpdateEnquiryInput) {
  const target = await prisma.enquiry.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');
  if (target.archivedAt) {
    throw new AppError(409, 'CONFLICT', 'This enquiry is archived. Restore it before you edit it.');
  }

  if (isEmployee(actor)) {
    if (target.assignedToId !== actor.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can update only enquiries assigned to you.');
    }
    const keys = Object.keys(input).filter((key) => (input as Record<string, unknown>)[key] !== undefined);
    const allowedKeys = ['internalNotes'];
    if (keys.some((key) => !allowedKeys.includes(key))) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Employees can update only internal notes on assigned enquiries.',
      );
    }
  }

  if (input.assignedToId !== undefined) {
    await validateAssignee(input.assignedToId);
  }

  const data: Prisma.EnquiryUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.companyName !== undefined) data.companyName = input.companyName;
  if (input.contactName !== undefined) data.contactName = input.contactName;
  if (input.email !== undefined) data.email = input.email;
  if (input.phone !== undefined) data.phone = input.phone;
  if (input.requestedService !== undefined) data.requestedService = input.requestedService;
  if (input.source !== undefined) data.source = input.source;
  if (input.description !== undefined) data.description = input.description;
  if (input.estimatedBudget !== undefined) data.estimatedBudget = input.estimatedBudget;
  if (input.expectedTimeline !== undefined) data.expectedTimeline = input.expectedTimeline;
  if (input.internalNotes !== undefined) data.internalNotes = input.internalNotes;
  if (input.assignedToId !== undefined) {
    data.assignedTo = input.assignedToId ? { connect: { id: input.assignedToId } } : { disconnect: true };
  }

  const updated = await prisma.enquiry.update({ where: { id }, data, include: enquiryInclude });
  if (
    input.assignedToId &&
    input.assignedToId !== target.assignedToId &&
    input.assignedToId !== actor.userId
  ) {
    await notify({
      userIds: [input.assignedToId],
      type: 'ENQUIRY_ASSIGNED',
      title: 'Enquiry assigned to you',
      message: `Enquiry "${updated.title}" from ${updated.companyName} was assigned to you.`,
      entityType: 'ENQUIRY',
      entityId: id,
    });
  }
  return updated;
}

export async function updateEnquiryStatus(
  actor: Actor,
  id: string,
  nextStatus: EnquiryStatus,
) {
  const target = await prisma.enquiry.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');

  if (isEmployee(actor) && target.assignedToId !== actor.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can update only enquiries assigned to you.');
  }
  if (target.archivedAt) {
    throw new AppError(409, 'CONFLICT', 'This enquiry is archived. Restore it before you change it.');
  }
  if (target.status === nextStatus) {
    return prisma.enquiry.findUniqueOrThrow({ where: { id }, include: enquiryInclude });
  }
  if (nextStatus === EnquiryStatus.CONVERTED) {
    throw new AppError(
      400,
      'INVALID_TRANSITION',
      'Use the convert action to convert an enquiry into a client.',
    );
  }
  if (!ENQUIRY_TRANSITIONS[target.status].includes(nextStatus)) {
    throw new AppError(
      400,
      'INVALID_TRANSITION',
      `Cannot change status from ${target.status} to ${nextStatus}.`,
    );
  }

  return prisma.enquiry.update({
    where: { id },
    data: { status: nextStatus },
    include: enquiryInclude,
  });
}

export async function archiveEnquiry(id: string) {
  const target = await prisma.enquiry.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');
  if (target.archivedAt) {
    return prisma.enquiry.findUniqueOrThrow({ where: { id }, include: enquiryInclude });
  }
  return prisma.enquiry.update({
    where: { id },
    data: { archivedAt: new Date() },
    include: enquiryInclude,
  });
}

export async function restoreEnquiry(id: string) {
  const target = await prisma.enquiry.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');
  if (!target.archivedAt) {
    return prisma.enquiry.findUniqueOrThrow({ where: { id }, include: enquiryInclude });
  }
  return prisma.enquiry.update({
    where: { id },
    data: { archivedAt: null },
    include: enquiryInclude,
  });
}

/**
 * Convert a qualified enquiry into a client in one transaction.
 * The enquiry record is kept and linked to the new client.
 */
export async function convertEnquiry(actor: Actor, id: string, input: ConvertEnquiryInput) {
  if (isEmployee(actor)) {
    throw new AppError(403, 'FORBIDDEN', 'You cannot convert enquiries.');
  }

  const result = await prisma.$transaction(async (tx) => {
    const enquiry = await tx.enquiry.findUnique({ where: { id } });
    if (!enquiry) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');

    if (enquiry.archivedAt) {
      throw new AppError(409, 'CONFLICT', 'Archived enquiries cannot be converted. Restore it first.');
    }
    if (enquiry.status === EnquiryStatus.CONVERTED || enquiry.convertedClientId) {
      throw new AppError(409, 'CONFLICT', 'This enquiry is already converted.');
    }
    if (!CONVERTIBLE_STATUSES.includes(enquiry.status)) {
      throw new AppError(
        409,
        'CONFLICT',
        `Only qualified or proposal-sent enquiries can be converted. Current status: ${enquiry.status}.`,
      );
    }

    const companyName = input.companyName ?? enquiry.companyName;
    const companyNameNormalized = normalizeCompanyName(companyName);

    // Never create a second client with the same company name.
    const existing = await tx.client.findUnique({ where: { companyNameNormalized } });
    if (existing) {
      throw new AppError(
        409,
        'CONFLICT',
        'A client with this company name already exists. Update the existing client instead of creating a duplicate.',
      );
    }

    // Claim the enquiry atomically so two conversions cannot run at the same time.
    const claimed = await tx.enquiry.updateMany({
      where: {
        id,
        convertedClientId: null,
        archivedAt: null,
        status: { in: CONVERTIBLE_STATUSES },
      },
      data: { status: EnquiryStatus.CONVERTED, convertedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new AppError(409, 'CONFLICT', 'This enquiry is already converted.');
    }

    const client = await tx.client.create({
      data: {
        companyName,
        companyNameNormalized,
        contactName: input.contactName ?? enquiry.contactName,
        email: input.email ?? enquiry.email,
        phone: input.phone ?? enquiry.phone,
        website: input.website ?? null,
        industry: input.industry ?? null,
        location: input.location ?? null,
        address: input.address ?? null,
        serviceRequirements: input.serviceRequirements ?? enquiry.requestedService,
        description: input.description ?? enquiry.description,
        status: input.status ?? ClientStatus.ACTIVE,
      },
    });

    const updatedEnquiry = await tx.enquiry.update({
      where: { id },
      data: { convertedClientId: client.id },
      include: enquiryInclude,
    });

    return { client, enquiry: updatedEnquiry };
  });

  const admins = await prisma.user.findMany({
    where: { role: { in: ['ADMIN', 'MANAGER'] }, isActive: true },
    select: { id: true },
  });
  await notify({
    userIds: [...admins.map((user) => user.id), result.enquiry.assignedToId],
    excludeUserId: actor.userId,
    type: 'ENQUIRY_CONVERTED',
    title: 'Enquiry converted',
    message: `Enquiry "${result.enquiry.title}" was converted to client "${result.client.companyName}".`,
    entityType: 'ENQUIRY',
    entityId: id,
  });
  return result;
}
