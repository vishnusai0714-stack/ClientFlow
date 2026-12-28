import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { roleHasPermission } from '../../config/permissions.js';
import {
  clientVisibilityWhere,
  documentVisibilityWhere,
  followUpVisibilityWhere,
  isEmployee,
  projectVisibilityWhere,
  type Actor,
} from '../access/access.service.js';

export type SearchGroupType =
  | 'clients'
  | 'enquiries'
  | 'projects'
  | 'tasks'
  | 'follow-ups'
  | 'documents';

export interface SearchItem {
  id: string;
  title: string;
  subtitle: string;
  targetPath: string;
}

export interface SearchGroup {
  type: SearchGroupType;
  label: string;
  total: number;
  items: SearchItem[];
}

export interface SearchQuery {
  q: string;
  limit: number;
}

export interface SearchResult {
  query: string;
  total: number;
  groups: SearchGroup[];
}

const GROUP_LABELS: Record<SearchGroupType, string> = {
  clients: 'Clients',
  enquiries: 'Enquiries',
  projects: 'Projects',
  tasks: 'Tasks',
  'follow-ups': 'Follow-ups',
  documents: 'Documents',
};

function contains(search: string): Prisma.StringFilter {
  // Treat LIKE wildcards (% and _) and backslashes as literal characters so a
  // search for "%_" cannot match every record.
  const escaped = search.replace(/[\\%_]/g, '\\$&');
  return { contains: escaped, mode: 'insensitive' };
}

/**
 * Unified server-side search across clients, enquiries, projects, tasks,
 * follow-ups and documents. Every group applies the same visibility rules as
 * the matching list endpoint, so a search can never reveal a record the user
 * cannot open. Archived records are excluded.
 */
export async function searchAll(actor: Actor, query: SearchQuery): Promise<SearchResult> {
  const q = query.q;
  const limit = query.limit;
  const employee = isEmployee(actor);

  const empty = (type: SearchGroupType): SearchGroup => ({
    type,
    label: GROUP_LABELS[type],
    total: 0,
    items: [],
  });

  const followUpVisibility = await followUpVisibilityWhere(actor);
  const documentVisibility = await documentVisibilityWhere(actor);

  const [
    clientsGroup,
    enquiriesGroup,
    projectsGroup,
    tasksGroup,
    followUpsGroup,
    documentsGroup,
  ] = await Promise.all([
    (async (): Promise<SearchGroup> => {
      if (!roleHasPermission(actor.role, 'clients:read')) return empty('clients');
      const where: Prisma.ClientWhereInput = {
        AND: [
          clientVisibilityWhere(actor),
          { status: { not: 'ARCHIVED' } },
          {
            OR: [
              { companyName: contains(q) },
              { contactName: contains(q) },
              { email: contains(q) },
              { industry: contains(q) },
              { location: contains(q) },
            ],
          },
        ],
      };
      const [total, rows] = await prisma.$transaction([
        prisma.client.count({ where }),
        prisma.client.findMany({
          where,
          orderBy: [{ companyName: 'asc' }, { id: 'asc' }],
          take: limit,
          select: { id: true, companyName: true, contactName: true, industry: true, status: true },
        }),
      ]);
      return {
        type: 'clients',
        label: GROUP_LABELS.clients,
        total,
        items: rows.map((row) => ({
          id: row.id,
          title: row.companyName,
          subtitle: [row.contactName, row.industry, row.status === 'ACTIVE' ? 'Active' : 'Inactive']
            .filter(Boolean)
            .join(' · '),
          targetPath: `/clients/${row.id}`,
        })),
      };
    })(),
    (async (): Promise<SearchGroup> => {
      if (!roleHasPermission(actor.role, 'enquiries:read')) return empty('enquiries');
      const where: Prisma.EnquiryWhereInput = {
        AND: [
          ...(employee ? [{ assignedToId: actor.userId }] : []),
          { archivedAt: null },
          {
            OR: [
              { title: contains(q) },
              { companyName: contains(q) },
              { contactName: contains(q) },
              { email: contains(q) },
              { requestedService: contains(q) },
            ],
          },
        ],
      };
      const [total, rows] = await prisma.$transaction([
        prisma.enquiry.count({ where }),
        prisma.enquiry.findMany({
          where,
          orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }],
          take: limit,
          select: { id: true, title: true, companyName: true, status: true },
        }),
      ]);
      return {
        type: 'enquiries',
        label: GROUP_LABELS.enquiries,
        total,
        items: rows.map((row) => ({
          id: row.id,
          title: row.title,
          subtitle: `${row.companyName} · ${row.status.replace('_', ' ').toLowerCase()}`,
          targetPath: `/enquiries/${row.id}`,
        })),
      };
    })(),
    (async (): Promise<SearchGroup> => {
      if (!roleHasPermission(actor.role, 'projects:read')) return empty('projects');
      const where: Prisma.ProjectWhereInput = {
        AND: [
          projectVisibilityWhere(actor),
          { archivedAt: null },
          {
            OR: [
              { title: contains(q) },
              { projectCode: contains(q) },
              { description: contains(q) },
              { scope: contains(q) },
              { serviceCategory: contains(q) },
              { client: { companyName: contains(q) } },
            ],
          },
        ],
      };
      const [total, rows] = await prisma.$transaction([
        prisma.project.count({ where }),
        prisma.project.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: limit,
          select: {
            id: true,
            projectCode: true,
            title: true,
            status: true,
            client: { select: { companyName: true } },
          },
        }),
      ]);
      return {
        type: 'projects',
        label: GROUP_LABELS.projects,
        total,
        items: rows.map((row) => ({
          id: row.id,
          title: row.title,
          subtitle: `${row.projectCode} · ${row.client.companyName} · ${row.status.replace('_', ' ').toLowerCase()}`,
          targetPath: `/projects/${row.id}`,
        })),
      };
    })(),
    (async (): Promise<SearchGroup> => {
      if (!roleHasPermission(actor.role, 'projects:read')) return empty('tasks');
      const where: Prisma.TaskWhereInput = {
        AND: [
          {
            project: {
              AND: [projectVisibilityWhere(actor), { archivedAt: null }],
            },
          },
          {
            OR: [
              { title: contains(q) },
              { description: contains(q) },
              { project: { title: contains(q) } },
              { project: { projectCode: contains(q) } },
            ],
          },
        ],
      };
      const [total, rows] = await prisma.$transaction([
        prisma.task.count({ where }),
        prisma.task.findMany({
          where,
          orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
          take: limit,
          select: {
            id: true,
            title: true,
            status: true,
            project: { select: { title: true } },
          },
        }),
      ]);
      return {
        type: 'tasks',
        label: GROUP_LABELS.tasks,
        total,
        items: rows.map((row) => ({
          id: row.id,
          title: row.title,
          subtitle: `${row.project.title} · ${row.status.replace('_', ' ').toLowerCase()}`,
          targetPath: `/tasks?task=${row.id}`,
        })),
      };
    })(),
    (async (): Promise<SearchGroup> => {
      if (!roleHasPermission(actor.role, 'follow-ups:read')) return empty('follow-ups');
      const where: Prisma.FollowUpWhereInput = {
        AND: [
          followUpVisibility,
          {
            OR: [
              { title: contains(q) },
              { description: contains(q) },
              { nextAction: contains(q) },
              { client: { companyName: contains(q) } },
              { enquiry: { title: contains(q) } },
            ],
          },
        ],
      };
      const [total, rows] = await prisma.$transaction([
        prisma.followUp.count({ where }),
        prisma.followUp.findMany({
          where,
          orderBy: [{ scheduledAt: 'desc' }, { id: 'asc' }],
          take: limit,
          select: {
            id: true,
            title: true,
            status: true,
            scheduledAt: true,
            client: { select: { companyName: true } },
            enquiry: { select: { title: true } },
          },
        }),
      ]);
      return {
        type: 'follow-ups',
        label: GROUP_LABELS['follow-ups'],
        total,
        items: rows.map((row) => ({
          id: row.id,
          title: row.title,
          subtitle: [row.client?.companyName ?? row.enquiry?.title ?? 'No linked record', row.status.replace('_', ' ').toLowerCase()].join(' · '),
          targetPath: `/follow-ups/${row.id}`,
        })),
      };
    })(),
    (async (): Promise<SearchGroup> => {
      if (!roleHasPermission(actor.role, 'documents:read')) return empty('documents');
      const where: Prisma.DocumentWhereInput = {
        AND: [
          documentVisibility,
          { archivedAt: null },
          {
            OR: [
              { name: contains(q) },
              { description: contains(q) },
              { client: { companyName: contains(q) } },
              { enquiry: { title: contains(q) } },
              { project: { title: contains(q) } },
              { project: { projectCode: contains(q) } },
              { task: { title: contains(q) } },
              { versions: { some: { originalFilename: contains(q) } } },
            ],
          },
        ],
      };
      const [total, rows] = await prisma.$transaction([
        prisma.document.count({ where }),
        prisma.document.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: limit,
          select: {
            id: true,
            name: true,
            category: true,
            client: { select: { companyName: true } },
            project: { select: { title: true } },
          },
        }),
      ]);
      return {
        type: 'documents',
        label: GROUP_LABELS.documents,
        total,
        items: rows.map((row) => ({
          id: row.id,
          title: row.name,
          subtitle: [row.category.replace('_', ' ').toLowerCase(), row.client?.companyName ?? row.project?.title].filter(Boolean).join(' · '),
          targetPath: `/documents?document=${row.id}`,
        })),
      };
    })(),
  ]);

  const groups = [
    clientsGroup,
    enquiriesGroup,
    projectsGroup,
    tasksGroup,
    followUpsGroup,
    documentsGroup,
  ];
  return {
    query: q,
    total: groups.reduce((sum, group) => sum + group.total, 0),
    groups,
  };
}
