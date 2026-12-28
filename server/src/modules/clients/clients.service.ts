import { ClientStatus, Prisma, type Client } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import {
  assertClientAccess,
  clientVisibilityWhere,
  type Actor,
} from '../access/access.service.js';
import { notify, notifyRoles } from '../notifications/notifications.service.js';
import {
  normalizeCompanyName,
  type CreateClientInput,
  type ListClientsQuery,
  type UpdateClientInput,
} from './clients.schema.js';

export interface PaginatedClients {
  items: Client[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const duplicateMessage =
  'A client with this company name already exists. Open the existing client, or restore it if it is archived.';

export async function listClients(actor: Actor, query: ListClientsQuery): Promise<PaginatedClients> {
  const filters: Prisma.ClientWhereInput = {};
  const visibility = clientVisibilityWhere(actor);

  if (query.status) {
    filters.status = query.status;
  } else if (!query.includeArchived) {
    filters.status = { not: ClientStatus.ARCHIVED };
  }

  if (query.industry) {
    filters.industry = { equals: query.industry, mode: 'insensitive' };
  }

  if (query.search) {
    filters.OR = [
      { companyName: { contains: query.search, mode: 'insensitive' } },
      { contactName: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
      { industry: { contains: query.search, mode: 'insensitive' } },
      { location: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const where: Prisma.ClientWhereInput = { AND: [visibility, filters] };

  const orderBy: Prisma.ClientOrderByWithRelationInput[] =
    query.sortBy === 'name'
      ? [{ companyName: query.sortOrder }, { id: 'asc' }]
      : [{ createdAt: query.sortOrder }, { id: 'asc' }];

  const skip = (query.page - 1) * query.pageSize;
  const [total, items] = await prisma.$transaction([
    prisma.client.count({ where }),
    prisma.client.findMany({ where, orderBy, skip, take: query.pageSize }),
  ]);

  return {
    items,
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function listIndustries(actor: Actor): Promise<string[]> {
  const rows = await prisma.client.findMany({
    where: { AND: [clientVisibilityWhere(actor), { industry: { not: null } }] },
    select: { industry: true },
    distinct: ['industry'],
    orderBy: { industry: 'asc' },
  });
  return rows
    .map((row) => row.industry)
    .filter((industry): industry is string => typeof industry === 'string' && industry.length > 0);
}

export async function getClientById(actor: Actor, id: string) {
  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      convertedEnquiry: {
        select: { id: true, title: true, status: true, receivedAt: true, convertedAt: true },
      },
    },
  });
  if (!client) throw new AppError(404, 'NOT_FOUND', 'Client not found.');
  await assertClientAccess(actor, id);
  const assignments = await listAssignments(id);
  return { ...client, assignments };
}

export async function createClient(actor: Actor, input: CreateClientInput): Promise<Client> {
  const companyNameNormalized = normalizeCompanyName(input.companyName);
  const existing = await prisma.client.findUnique({ where: { companyNameNormalized } });
  if (existing) {
    throw new AppError(409, 'CONFLICT', duplicateMessage);
  }

  const client = await prisma.client.create({
    data: {
      companyName: input.companyName,
      companyNameNormalized,
      contactName: input.contactName,
      email: input.email,
      phone: input.phone,
      website: input.website ?? null,
      industry: input.industry ?? null,
      location: input.location ?? null,
      address: input.address ?? null,
      serviceRequirements: input.serviceRequirements ?? null,
      description: input.description ?? null,
      status: input.status,
    },
  });

  await notifyRoles(['ADMIN', 'MANAGER'], {
    excludeUserId: actor.userId,
    type: 'CLIENT_CREATED',
    title: 'New client created',
    message: `Client "${client.companyName}" was added.`,
    entityType: 'CLIENT',
    entityId: client.id,
  });
  return client;
}

export async function updateClient(id: string, input: UpdateClientInput): Promise<Client> {
  const target = await prisma.client.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Client not found.');

  const data: Prisma.ClientUpdateInput = {};

  if (input.companyName !== undefined) {
    const normalized = normalizeCompanyName(input.companyName);
    if (normalized !== target.companyNameNormalized) {
      const existing = await prisma.client.findUnique({ where: { companyNameNormalized: normalized } });
      if (existing) throw new AppError(409, 'CONFLICT', duplicateMessage);
      data.companyNameNormalized = normalized;
    }
    data.companyName = input.companyName;
  }
  if (input.contactName !== undefined) data.contactName = input.contactName;
  if (input.email !== undefined) data.email = input.email;
  if (input.phone !== undefined) data.phone = input.phone;
  if (input.website !== undefined) data.website = input.website;
  if (input.industry !== undefined) data.industry = input.industry;
  if (input.location !== undefined) data.location = input.location;
  if (input.address !== undefined) data.address = input.address;
  if (input.serviceRequirements !== undefined) data.serviceRequirements = input.serviceRequirements;
  if (input.description !== undefined) data.description = input.description;

  if (input.status !== undefined) {
    if (target.status === ClientStatus.ARCHIVED) {
      throw new AppError(409, 'CONFLICT', 'Restore the archived client before you change its status.');
    }
    data.status = input.status;
  }

  return prisma.client.update({ where: { id }, data });
}

export async function archiveClient(id: string): Promise<Client> {
  const target = await prisma.client.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Client not found.');
  if (target.status === ClientStatus.ARCHIVED) return target;

  return prisma.client.update({
    where: { id },
    data: { status: ClientStatus.ARCHIVED, archivedAt: new Date() },
  });
}

export async function restoreClient(id: string): Promise<Client> {
  const target = await prisma.client.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Client not found.');
  if (target.status !== ClientStatus.ARCHIVED) return target;

  return prisma.client.update({
    where: { id },
    data: { status: ClientStatus.ACTIVE, archivedAt: null },
  });
}

// ---------- Client assignments ----------

export interface ClientAssignmentView {
  id: string;
  userId: string;
  createdAt: Date;
  user: { id: string; name: string; email: string; role: string; isActive: boolean };
  assignedBy: { id: string; name: string } | null;
}

export async function listAssignments(clientId: string): Promise<ClientAssignmentView[]> {
  const rows = await prisma.clientAssignment.findMany({
    where: { clientId },
    orderBy: { createdAt: 'asc' },
    include: {
      user: { select: { id: true, name: true, email: true, role: true, isActive: true } },
      assignedBy: { select: { id: true, name: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    createdAt: row.createdAt,
    user: row.user,
    assignedBy: row.assignedBy,
  }));
}

export async function getClientAssignments(actor: Actor, clientId: string): Promise<ClientAssignmentView[]> {
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } });
  if (!client) throw new AppError(404, 'NOT_FOUND', 'Client not found.');
  await assertClientAccess(actor, clientId);
  return listAssignments(clientId);
}

/** Replace the full set of assignees for a client. */
export async function setClientAssignments(
  actor: Actor,
  clientId: string,
  userIds: string[],
): Promise<ClientAssignmentView[]> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { id: true, companyName: true },
  });
  if (!client) throw new AppError(404, 'NOT_FOUND', 'Client not found.');

  const unique = [...new Set(userIds)];
  if (unique.length > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, isActive: true },
    });
    if (users.length !== unique.length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'One or more users do not exist.');
    }
    if (users.some((user) => !user.isActive)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Inactive users cannot be assigned to a client.');
    }
  }

  const previous = await prisma.clientAssignment.findMany({
    where: { clientId },
    select: { userId: true },
  });
  const previousIds = new Set(previous.map((row) => row.userId));
  const addedUserIds = unique.filter((userId) => !previousIds.has(userId));

  await prisma.$transaction(async (tx) => {
    if (unique.length === 0) {
      await tx.clientAssignment.deleteMany({ where: { clientId } });
    } else {
      await tx.clientAssignment.deleteMany({
        where: { clientId, userId: { notIn: unique } },
      });
      await tx.clientAssignment.createMany({
        data: unique.map((userId) => ({ clientId, userId, assignedById: actor.userId })),
        skipDuplicates: true,
      });
    }
  });

  if (addedUserIds.length > 0) {
    await notify({
      userIds: addedUserIds,
      excludeUserId: actor.userId,
      type: 'CLIENT_ASSIGNED',
      title: 'Client assigned to you',
      message: `You were assigned to client "${client.companyName}".`,
      entityType: 'CLIENT',
      entityId: clientId,
    });
  }

  return listAssignments(clientId);
}
