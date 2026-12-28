import { Prisma, type DocumentCategory } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { storage, newStorageKey } from '../../services/storage.js';
import {
  assertDocumentAccess,
  assertProjectAccess,
  canAccessClient,
  documentVisibilityWhere,
  isEmployee,
  type Actor,
} from '../access/access.service.js';
import { notify, notifyProjectTeam, projectTeamUserIds } from '../notifications/notifications.service.js';
import { fileExtension, isPreviewableExtension, validateUpload, type UploadedFileInput } from './documents.files.js';
import type {
  CreateDocumentInput,
  CreateDocumentVersionInput,
  DocumentFileQuery,
  ListDocumentsQuery,
  UpdateDocumentInput,
} from './documents.schema.js';

const userSelect = { id: true, name: true } as const;

const documentInclude = {
  uploadedBy: { select: { id: true, name: true, email: true } },
  client: { select: { id: true, companyName: true, status: true } },
  enquiry: { select: { id: true, title: true, status: true } },
  project: { select: { id: true, title: true, projectCode: true, status: true } },
  task: { select: { id: true, title: true, status: true, projectId: true } },
  versions: {
    orderBy: { versionNumber: 'desc' as const },
    include: { uploadedBy: { select: userSelect } },
  },
} satisfies Prisma.DocumentInclude;

type DocumentRow = Prisma.DocumentGetPayload<{ include: typeof documentInclude }>;
type VersionRow = DocumentRow['versions'][number];

/** Remove the private storage key before a version goes to the client. */
function serializeVersion(version: VersionRow) {
  return {
    id: version.id,
    documentId: version.documentId,
    versionNumber: version.versionNumber,
    originalFilename: version.originalFilename,
    fileExtension: fileExtension(version.originalFilename),
    mimeType: version.mimeType,
    fileSize: version.fileSize,
    description: version.description,
    uploadedById: version.uploadedById,
    uploadedBy: version.uploadedBy,
    createdAt: version.createdAt,
  };
}

function serializeDocument(document: DocumentRow, includeVersions: boolean) {
  const versions = document.versions.map(serializeVersion);
  const latest = versions[0] ?? null;
  const { versions: _versions, ...rest } = document;
  return {
    ...rest,
    fileExtension: latest?.fileExtension ?? '',
    mimeType: latest?.mimeType ?? '',
    fileSize: latest?.fileSize ?? 0,
    previewable: latest ? isPreviewableExtension(latest.fileExtension) : false,
    versionCount: versions.length,
    latestVersionNumber: latest?.versionNumber ?? 0,
    latestVersion: latest,
    ...(includeVersions ? { versions } : {}),
  };
}

interface AssociationInput {
  clientId?: string | null;
  enquiryId?: string | null;
  projectId?: string | null;
  taskId?: string | null;
}

interface ResolvedAssociations {
  clientId: string | null;
  enquiryId: string | null;
  projectId: string | null;
  taskId: string | null;
  taskProjectId: string | null;
}

async function resolveAssociations(
  actor: Actor,
  input: AssociationInput,
): Promise<ResolvedAssociations> {
  const clientId = input.clientId ?? null;
  const enquiryId = input.enquiryId ?? null;
  const projectId = input.projectId ?? null;
  const taskId = input.taskId ?? null;

  if (!clientId && !enquiryId && !projectId && !taskId) {
    const message = 'Associate the document with at least one client, enquiry, project or task.';
    throw new AppError(400, 'VALIDATION_ERROR', message, [{ path: 'clientId', message }]);
  }

  const errors: { path: string; message: string }[] = [];
  let taskProjectId: string | null = null;

  if (clientId) {
    const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } });
    if (!client) {
      errors.push({ path: 'clientId', message: 'The selected client does not exist.' });
    } else if (isEmployee(actor) && !(await canAccessClient(actor, clientId))) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to the selected client.');
    }
  }

  if (enquiryId) {
    const enquiry = await prisma.enquiry.findUnique({
      where: { id: enquiryId },
      select: { id: true, assignedToId: true, convertedClientId: true },
    });
    if (!enquiry) {
      errors.push({ path: 'enquiryId', message: 'The selected enquiry does not exist.' });
    } else if (isEmployee(actor)) {
      const allowed =
        enquiry.assignedToId === actor.userId ||
        (enquiry.convertedClientId !== null &&
          (await canAccessClient(actor, enquiry.convertedClientId)));
      if (!allowed) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to the selected enquiry.');
      }
    }
  }

  if (projectId) {
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!project) {
      errors.push({ path: 'projectId', message: 'The selected project does not exist.' });
    } else if (isEmployee(actor)) {
      await assertProjectAccess(actor, projectId);
    }
  }

  if (taskId) {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, projectId: true },
    });
    if (!task) {
      errors.push({ path: 'taskId', message: 'The selected task does not exist.' });
    } else {
      taskProjectId = task.projectId;
      if (isEmployee(actor)) await assertProjectAccess(actor, task.projectId);
      if (projectId && task.projectId !== projectId) {
        errors.push({
          path: 'taskId',
          message: 'The selected task does not belong to the selected project.',
        });
      }
    }
  }

  if (errors.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', errors[0]!.message, errors);
  }

  return { clientId, enquiryId, projectId, taskId, taskProjectId };
}

export async function listDocuments(actor: Actor, query: ListDocumentsQuery) {
  const visibility = await documentVisibilityWhere(actor);
  const filters: Prisma.DocumentWhereInput = {};

  if (query.archived) filters.archivedAt = { not: null };
  else if (!query.includeArchived) filters.archivedAt = null;

  if (query.category) filters.category = query.category;
  if (query.clientId) filters.clientId = query.clientId;
  if (query.enquiryId) filters.enquiryId = query.enquiryId;
  if (query.projectId) filters.projectId = query.projectId;
  if (query.taskId) filters.taskId = query.taskId;

  if (query.uploadedById === 'me') filters.uploadedById = actor.userId;
  else if (query.uploadedById) filters.uploadedById = query.uploadedById;

  if (query.search) {
    filters.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
      { client: { companyName: { contains: query.search, mode: 'insensitive' } } },
      { enquiry: { title: { contains: query.search, mode: 'insensitive' } } },
      { project: { title: { contains: query.search, mode: 'insensitive' } } },
      { project: { projectCode: { contains: query.search, mode: 'insensitive' } } },
      { task: { title: { contains: query.search, mode: 'insensitive' } } },
      {
        versions: {
          some: { originalFilename: { contains: query.search, mode: 'insensitive' } },
        },
      },
    ];
  }

  const where: Prisma.DocumentWhereInput = { AND: [visibility, filters] };
  const orderBy: Prisma.DocumentOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { id: 'asc' },
  ];
  const skip = (query.page - 1) * query.pageSize;

  const [total, rows] = await prisma.$transaction([
    prisma.document.count({ where }),
    prisma.document.findMany({
      where,
      include: documentInclude,
      orderBy,
      skip,
      take: query.pageSize,
    }),
  ]);

  return {
    items: rows.map((row) => serializeDocument(row, false)),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function getRecentDocuments(actor: Actor, take = 5) {
  const visibility = await documentVisibilityWhere(actor);
  const rows = await prisma.document.findMany({
    where: { AND: [visibility, { archivedAt: null }] },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take,
    include: documentInclude,
  });
  return rows.map((row) => serializeDocument(row, false));
}

export async function getDocumentById(actor: Actor, id: string) {
  const document = await prisma.document.findUnique({
    where: { id },
    include: documentInclude,
  });
  if (!document) throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  await assertDocumentAccess(actor, id);
  return serializeDocument(document, true);
}

export async function getDocumentVersions(actor: Actor, id: string) {
  const document = await getDocumentById(actor, id);
  return document.versions;
}

export async function createDocument(
  actor: Actor,
  file: UploadedFileInput | undefined,
  input: CreateDocumentInput,
) {
  const validated = validateUpload(file);
  const associations = await resolveAssociations(actor, input);

  const fallbackName = validated.originalFilename.replace(/\.[^.]+$/, '').trim();
  const name = (input.name ?? (fallbackName.length >= 2 ? fallbackName : validated.originalFilename)).slice(
    0,
    150,
  );
  const description = input.description ?? null;
  const storageKey = newStorageKey(validated.extension);

  await storage.save(storageKey, file!.buffer);
  let documentId: string;
  try {
    const created = await prisma.$transaction(async (tx) => {
      const document = await tx.document.create({
        data: {
          name,
          description,
          category: input.category,
          clientId: associations.clientId,
          enquiryId: associations.enquiryId,
          projectId: associations.projectId,
          taskId: associations.taskId,
          uploadedById: actor.userId,
        },
        select: { id: true },
      });
      await tx.documentVersion.create({
        data: {
          documentId: document.id,
          versionNumber: 1,
          originalFilename: validated.originalFilename,
          storageKey,
          mimeType: validated.mimeType,
          fileSize: validated.fileSize,
          description,
          uploadedById: actor.userId,
        },
      });
      return document;
    });
    documentId = created.id;
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }

  const projectId = associations.projectId ?? associations.taskProjectId;
  if (projectId) {
    await notifyProjectTeam(projectId, {
      excludeUserId: actor.userId,
      type: 'DOCUMENT_UPLOADED',
      title: 'New project document',
      message: `"${name}" was uploaded to the project.`,
      entityType: 'DOCUMENT',
      entityId: documentId,
    });
  }

  return getDocumentById(actor, documentId);
}

export async function updateDocument(actor: Actor, id: string, input: UpdateDocumentInput) {
  const target = await prisma.document.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  if (target.archivedAt !== null) {
    throw new AppError(409, 'CONFLICT', 'Restore the archived document before you edit it.');
  }

  const associations = await resolveAssociations(actor, {
    clientId: input.clientId !== undefined ? input.clientId : target.clientId,
    enquiryId: input.enquiryId !== undefined ? input.enquiryId : target.enquiryId,
    projectId: input.projectId !== undefined ? input.projectId : target.projectId,
    taskId: input.taskId !== undefined ? input.taskId : target.taskId,
  });

  const data: Prisma.DocumentUncheckedUpdateInput = {
    clientId: associations.clientId,
    enquiryId: associations.enquiryId,
    projectId: associations.projectId,
    taskId: associations.taskId,
  };
  if (input.name !== undefined) data.name = input.name;
  if (input.description !== undefined) data.description = input.description;
  if (input.category !== undefined) data.category = input.category as DocumentCategory;

  await prisma.document.update({ where: { id }, data });
  return getDocumentById(actor, id);
}

export async function archiveDocument(actor: Actor, id: string) {
  const target = await prisma.document.findUnique({ where: { id }, select: { id: true, archivedAt: true } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  if (target.archivedAt === null) {
    await prisma.document.update({ where: { id }, data: { archivedAt: new Date() } });
  }
  return getDocumentById(actor, id);
}

export async function restoreDocument(actor: Actor, id: string) {
  const target = await prisma.document.findUnique({ where: { id }, select: { id: true, archivedAt: true } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  if (target.archivedAt !== null) {
    await prisma.document.update({ where: { id }, data: { archivedAt: null } });
  }
  return getDocumentById(actor, id);
}

export async function createDocumentVersion(
  actor: Actor,
  id: string,
  file: UploadedFileInput | undefined,
  input: CreateDocumentVersionInput,
) {
  const target = await prisma.document.findUnique({
    where: { id },
    include: {
      versions: { orderBy: { versionNumber: 'desc' }, select: { uploadedById: true } },
      task: { select: { projectId: true } },
    },
  });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  await assertDocumentAccess(actor, id);
  if (target.archivedAt !== null) {
    throw new AppError(409, 'CONFLICT', 'Restore the archived document before you add a new version.');
  }

  const validated = validateUpload(file);
  const storageKey = newStorageKey(validated.extension);
  await storage.save(storageKey, file!.buffer);

  let createdVersion: { id: string; versionNumber: number } | null = null;
  try {
    for (let attempt = 0; attempt < 3 && !createdVersion; attempt += 1) {
      try {
        createdVersion = await prisma.$transaction(async (tx) => {
          const latest = await tx.documentVersion.findFirst({
            where: { documentId: id },
            orderBy: { versionNumber: 'desc' },
            select: { versionNumber: true },
          });
          const version = await tx.documentVersion.create({
            data: {
              documentId: id,
              versionNumber: (latest?.versionNumber ?? 0) + 1,
              originalFilename: validated.originalFilename,
              storageKey,
              mimeType: validated.mimeType,
              fileSize: validated.fileSize,
              description: input.description ?? null,
              uploadedById: actor.userId,
            },
            select: { id: true, versionNumber: true },
          });
          await tx.document.update({ where: { id }, data: { updatedAt: new Date() } });
          return version;
        });
      } catch (error) {
        const isConflict =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (isConflict && attempt < 2) continue;
        throw error;
      }
    }
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }

  if (!createdVersion) {
    await storage.delete(storageKey).catch(() => undefined);
    throw new AppError(409, 'CONFLICT', 'Could not save the new version. Try again.');
  }

  const projectId = target.projectId ?? target.task?.projectId ?? null;
  const teamIds = projectId ? await projectTeamUserIds(projectId) : [];
  const previousUploaders = [target.uploadedById, ...target.versions.map((v) => v.uploadedById)];
  await notify({
    userIds: [...teamIds, ...previousUploaders],
    excludeUserId: actor.userId,
    type: 'DOCUMENT_VERSION_UPLOADED',
    title: 'New document version',
    message: `Version ${createdVersion.versionNumber} of "${target.name}" was uploaded.`,
    entityType: 'DOCUMENT',
    entityId: id,
  });

  return getDocumentById(actor, id);
}

export interface DocumentFileResult {
  buffer: Buffer;
  mimeType: string;
  filename: string;
  inline: boolean;
}

export async function getDocumentFile(
  actor: Actor,
  id: string,
  query: DocumentFileQuery,
  inline: boolean,
): Promise<DocumentFileResult> {
  const document = await prisma.document.findUnique({
    where: { id },
    include: { versions: { orderBy: { versionNumber: 'desc' } } },
  });
  if (!document) throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  await assertDocumentAccess(actor, id);

  const version = query.versionId
    ? document.versions.find((item) => item.id === query.versionId)
    : document.versions[0];
  if (!version) throw new AppError(404, 'NOT_FOUND', 'Document version not found.');

  const extension = fileExtension(version.originalFilename);
  if (inline && !isPreviewableExtension(extension)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'This file type cannot be previewed. Download it instead.',
    );
  }

  let buffer: Buffer;
  try {
    buffer = await storage.read(version.storageKey);
  } catch {
    throw new AppError(404, 'NOT_FOUND', 'The stored file is not available.');
  }

  return {
    buffer,
    mimeType: version.mimeType,
    filename: version.originalFilename,
    inline,
  };
}
