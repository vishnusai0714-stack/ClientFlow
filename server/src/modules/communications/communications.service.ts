import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import {
  assertClientAccess,
  canAccessEnquiry,
  canViewCommunication,
  communicationVisibilityWhere,
  isEmployee,
  type Actor,
} from '../access/access.service.js';
import type {
  CreateCommunicationInput,
  ListCommunicationsQuery,
  UpdateCommunicationInput,
} from './communications.schema.js';

const communicationInclude = {
  client: { select: { id: true, companyName: true, status: true } },
  enquiry: { select: { id: true, title: true, status: true } },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.CommunicationInclude;

async function validateTargets(clientId: string | null, enquiryId: string | null): Promise<void> {
  if (!clientId && !enquiryId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a client or an enquiry.');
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
 * Employees may work with an enquiry when it is assigned to them, or when its
 * converted client is assigned to them (the enquiry history stays visible).
 */
async function employeeCanAccessEnquiry(actor: Actor, enquiryId: string): Promise<boolean> {
  if (await canAccessEnquiry(actor, enquiryId)) return true;
  const enquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: { convertedClientId: true },
  });
  if (!enquiry?.convertedClientId) return false;
  const assignment = await prisma.clientAssignment.findUnique({
    where: { clientId_userId: { clientId: enquiry.convertedClientId, userId: actor.userId } },
    select: { id: true },
  });
  return assignment !== null;
}

export async function listCommunications(actor: Actor, query: ListCommunicationsQuery) {
  const filters: Prisma.CommunicationWhereInput = {};
  const and: Prisma.CommunicationWhereInput[] = [];

  if (query.type) filters.type = query.type;
  if (query.createdById) filters.createdById = query.createdById;

  if (query.clientId) {
    const client = await prisma.client.findUnique({
      where: { id: query.clientId },
      select: { id: true, convertedEnquiry: { select: { id: true } } },
    });
    if (!client) throw new AppError(404, 'NOT_FOUND', 'Client not found.');
    await assertClientAccess(actor, query.clientId);

    // A client's history includes records logged on its original enquiry.
    const convertedEnquiryId = client.convertedEnquiry?.id;
    const linked: Prisma.CommunicationWhereInput[] = [{ clientId: query.clientId }];
    if (convertedEnquiryId) linked.push({ enquiryId: convertedEnquiryId });
    and.push({ OR: linked });
  }

  if (query.enquiryId) {
    const enquiry = await prisma.enquiry.findUnique({
      where: { id: query.enquiryId },
      select: { id: true },
    });
    if (!enquiry) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');
    if (isEmployee(actor) && !(await employeeCanAccessEnquiry(actor, query.enquiryId))) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this enquiry.');
    }
    filters.enquiryId = query.enquiryId;
  }

  if (query.dateFrom || query.dateTo) {
    const range: Prisma.DateTimeFilter = {};
    if (query.dateFrom) range.gte = query.dateFrom;
    if (query.dateTo) range.lte = query.dateTo;
    and.push({ communicatedAt: range });
  }

  if (query.search) {
    filters.OR = [
      { subject: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
      { outcome: { contains: query.search, mode: 'insensitive' } },
      { nextAction: { contains: query.search, mode: 'insensitive' } },
      { participants: { contains: query.search, mode: 'insensitive' } },
      { client: { companyName: { contains: query.search, mode: 'insensitive' } } },
      { enquiry: { title: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const visibility = await communicationVisibilityWhere(actor);
  const where: Prisma.CommunicationWhereInput = { AND: [visibility, filters, ...and] };

  const orderBy: Prisma.CommunicationOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { id: 'asc' },
  ];

  const skip = (query.page - 1) * query.pageSize;
  const [total, items] = await prisma.$transaction([
    prisma.communication.count({ where }),
    prisma.communication.findMany({
      where,
      include: communicationInclude,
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

export async function getCommunicationById(actor: Actor, id: string) {
  const record = await prisma.communication.findUnique({
    where: { id },
    include: communicationInclude,
  });
  if (!record) throw new AppError(404, 'NOT_FOUND', 'Communication record not found.');
  if (!(await canViewCommunication(actor, record))) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this communication record.');
  }
  return record;
}

export async function createCommunication(actor: Actor, input: CreateCommunicationInput) {
  const clientId = input.clientId ?? null;
  const enquiryId = input.enquiryId ?? null;
  await validateTargets(clientId, enquiryId);

  if (isEmployee(actor)) {
    if (clientId) await assertClientAccess(actor, clientId);
    if (enquiryId && !(await employeeCanAccessEnquiry(actor, enquiryId))) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You can log communication only for clients assigned to you or enquiries assigned to you.',
      );
    }
  }

  return prisma.communication.create({
    data: {
      clientId,
      enquiryId,
      type: input.type,
      subject: input.subject,
      description: input.description,
      communicatedAt: input.communicatedAt ?? new Date(),
      durationMinutes: input.durationMinutes ?? null,
      participants: input.participants ?? null,
      outcome: input.outcome ?? null,
      nextAction: input.nextAction ?? null,
      createdById: actor.userId,
    },
    include: communicationInclude,
  });
}

export async function updateCommunication(
  actor: Actor,
  id: string,
  input: UpdateCommunicationInput,
) {
  const target = await prisma.communication.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Communication record not found.');

  if (isEmployee(actor)) {
    if (target.createdById !== actor.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can edit only the communication records you created.');
    }
    if (!(await canViewCommunication(actor, target))) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this communication record.');
    }
  }

  const data: Prisma.CommunicationUpdateInput = {};
  if (input.type !== undefined) data.type = input.type;
  if (input.subject !== undefined) data.subject = input.subject;
  if (input.description !== undefined) data.description = input.description;
  if (input.communicatedAt !== undefined) data.communicatedAt = input.communicatedAt;
  if (input.durationMinutes !== undefined) data.durationMinutes = input.durationMinutes;
  if (input.participants !== undefined) data.participants = input.participants;
  if (input.outcome !== undefined) data.outcome = input.outcome;
  if (input.nextAction !== undefined) data.nextAction = input.nextAction;

  return prisma.communication.update({ where: { id }, data, include: communicationInclude });
}
