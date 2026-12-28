import type { Prisma, Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';

export interface Actor {
  userId: string;
  role: Role;
}

export function isEmployee(actor: Actor): boolean {
  return actor.role === 'EMPLOYEE';
}

// ---------- Clients ----------

/** ADMIN and MANAGER see every client. EMPLOYEE sees only assigned clients. */
export function clientVisibilityWhere(actor: Actor): Prisma.ClientWhereInput {
  if (!isEmployee(actor)) return {};
  return { assignments: { some: { userId: actor.userId } } };
}

export async function assignedClientIds(userId: string): Promise<string[]> {
  const rows = await prisma.clientAssignment.findMany({
    where: { userId },
    select: { clientId: true },
  });
  return rows.map((row) => row.clientId);
}

export async function canAccessClient(actor: Actor, clientId: string): Promise<boolean> {
  if (!isEmployee(actor)) return true;
  const row = await prisma.clientAssignment.findUnique({
    where: { clientId_userId: { clientId, userId: actor.userId } },
    select: { id: true },
  });
  return row !== null;
}

export async function assertClientAccess(actor: Actor, clientId: string): Promise<void> {
  if (!(await canAccessClient(actor, clientId))) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this client.');
  }
}

// ---------- Enquiries ----------

/** Enquiry ids assigned to an employee. ADMIN and MANAGER are handled separately. */
export async function assignedEnquiryIds(userId: string): Promise<string[]> {
  const rows = await prisma.enquiry.findMany({
    where: { assignedToId: userId },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

export async function canAccessEnquiry(actor: Actor, enquiryId: string): Promise<boolean> {
  if (!isEmployee(actor)) return true;
  const row = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: { assignedToId: true },
  });
  return row?.assignedToId === actor.userId;
}

/** Enquiry ids of converted enquiries that belong to clients assigned to the user. */
async function enquiryIdsOfAssignedClients(clientIds: string[]): Promise<string[]> {
  if (clientIds.length === 0) return [];
  const rows = await prisma.enquiry.findMany({
    where: { convertedClientId: { in: clientIds } },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

// ---------- Follow-ups ----------

/**
 * Employees see a follow-up when it is assigned to them, or when it belongs to
 * a client or enquiry they are allowed to work with.
 */
export async function followUpVisibilityWhere(actor: Actor): Promise<Prisma.FollowUpWhereInput> {
  if (!isEmployee(actor)) return {};
  const [clientIds, enquiryIds] = await Promise.all([
    assignedClientIds(actor.userId),
    assignedEnquiryIds(actor.userId),
  ]);
  const linkedEnquiryIds = await enquiryIdsOfAssignedClients(clientIds);

  const or: Prisma.FollowUpWhereInput[] = [{ assignedToId: actor.userId }];
  if (clientIds.length > 0) or.push({ clientId: { in: clientIds } });
  if (enquiryIds.length > 0) or.push({ enquiryId: { in: enquiryIds } });
  if (linkedEnquiryIds.length > 0) or.push({ enquiryId: { in: linkedEnquiryIds } });
  return { OR: or };
}

export async function canViewFollowUp(
  actor: Actor,
  followUp: { assignedToId: string | null; clientId: string | null; enquiryId: string | null },
): Promise<boolean> {
  if (!isEmployee(actor)) return true;
  if (followUp.assignedToId === actor.userId) return true;
  if (followUp.clientId && (await canAccessClient(actor, followUp.clientId))) return true;
  if (followUp.enquiryId) {
    if (await canAccessEnquiry(actor, followUp.enquiryId)) return true;
    const enquiry = await prisma.enquiry.findUnique({
      where: { id: followUp.enquiryId },
      select: { convertedClientId: true },
    });
    if (enquiry?.convertedClientId && (await canAccessClient(actor, enquiry.convertedClientId))) {
      return true;
    }
  }
  return false;
}

// ---------- Communications ----------

/**
 * Employees see communication records linked to their assigned clients,
 * their assigned enquiries, or the converted enquiries of their assigned clients.
 */
export async function communicationVisibilityWhere(
  actor: Actor,
): Promise<Prisma.CommunicationWhereInput> {
  if (!isEmployee(actor)) return {};
  const [clientIds, enquiryIds] = await Promise.all([
    assignedClientIds(actor.userId),
    assignedEnquiryIds(actor.userId),
  ]);
  const linkedEnquiryIds = await enquiryIdsOfAssignedClients(clientIds);

  const or: Prisma.CommunicationWhereInput[] = [];
  if (clientIds.length > 0) or.push({ clientId: { in: clientIds } });
  if (enquiryIds.length > 0) or.push({ enquiryId: { in: enquiryIds } });
  if (linkedEnquiryIds.length > 0) or.push({ enquiryId: { in: linkedEnquiryIds } });
  if (or.length === 0) return { id: { in: [] } };
  return { OR: or };
}

export async function canViewCommunication(
  actor: Actor,
  record: { clientId: string | null; enquiryId: string | null },
): Promise<boolean> {
  if (!isEmployee(actor)) return true;
  if (record.clientId && (await canAccessClient(actor, record.clientId))) return true;
  if (record.enquiryId) {
    if (await canAccessEnquiry(actor, record.enquiryId)) return true;
    const enquiry = await prisma.enquiry.findUnique({
      where: { id: record.enquiryId },
      select: { convertedClientId: true },
    });
    if (enquiry?.convertedClientId && (await canAccessClient(actor, enquiry.convertedClientId))) {
      return true;
    }
  }
  return false;
}

// ---------- Projects and tasks ----------

/** ADMIN and MANAGER see every project. EMPLOYEE sees projects they manage or joined. */
export function projectVisibilityWhere(actor: Actor): Prisma.ProjectWhereInput {
  if (!isEmployee(actor)) return {};
  return {
    OR: [
      { projectManagerId: actor.userId },
      { members: { some: { userId: actor.userId } } },
    ],
  };
}

export async function canAccessProject(actor: Actor, projectId: string): Promise<boolean> {
  if (!isEmployee(actor)) return true;
  const row = await prisma.project.findFirst({
    where: { AND: [{ id: projectId }, projectVisibilityWhere(actor)] },
    select: { id: true },
  });
  return row !== null;
}

export async function assertProjectAccess(actor: Actor, projectId: string): Promise<void> {
  if (!(await canAccessProject(actor, projectId))) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this project.');
  }
}

// ---------- Documents ----------

/**
 * ADMIN and MANAGER see every document. EMPLOYEE sees a document only when at
 * least one associated client, enquiry, project or task is accessible to them.
 */
export async function documentVisibilityWhere(actor: Actor): Promise<Prisma.DocumentWhereInput> {
  if (!isEmployee(actor)) return {};
  const [clientIds, directEnquiryIds, projects, tasks] = await Promise.all([
    assignedClientIds(actor.userId),
    assignedEnquiryIds(actor.userId),
    prisma.project.findMany({ where: projectVisibilityWhere(actor), select: { id: true } }),
    prisma.task.findMany({
      where: { project: projectVisibilityWhere(actor) },
      select: { id: true },
    }),
  ]);
  const projectIds = projects.map((row) => row.id);
  const taskIds = tasks.map((row) => row.id);
  const linkedEnquiryIds = await enquiryIdsOfAssignedClients(clientIds);
  const enquiryIds = [...new Set([...directEnquiryIds, ...linkedEnquiryIds])];

  const or: Prisma.DocumentWhereInput[] = [];
  if (clientIds.length > 0) or.push({ clientId: { in: clientIds } });
  if (enquiryIds.length > 0) or.push({ enquiryId: { in: enquiryIds } });
  if (projectIds.length > 0) or.push({ projectId: { in: projectIds } });
  if (taskIds.length > 0) or.push({ taskId: { in: taskIds } });
  if (or.length === 0) return { id: { in: [] } };
  return { OR: or };
}

export async function canAccessDocument(actor: Actor, documentId: string): Promise<boolean> {
  if (!isEmployee(actor)) return true;
  const where = await documentVisibilityWhere(actor);
  const row = await prisma.document.findFirst({
    where: { AND: [{ id: documentId }, where] },
    select: { id: true },
  });
  return row !== null;
}

export async function assertDocumentAccess(actor: Actor, documentId: string): Promise<void> {
  if (!(await canAccessDocument(actor, documentId))) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this document.');
  }
}
