import request from 'supertest';
import type { Role } from '@prisma/client';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { hashPassword } from '../src/utils/password.js';

export const app = createApp();
export const DEFAULT_PASSWORD = 'Password123!';

export async function resetDb(): Promise<void> {
  // Delete in foreign-key order: documents, versions, notifications and
  // communications reference clients, enquiries, projects, tasks and users.
  await prisma.jobLock.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.documentVersion.deleteMany();
  await prisma.document.deleteMany();
  await prisma.communication.deleteMany();
  await prisma.followUp.deleteMany();
  await prisma.task.deleteMany();
  await prisma.milestone.deleteMany();
  await prisma.projectMember.deleteMany();
  await prisma.project.deleteMany();
  await prisma.clientAssignment.deleteMany();
  await prisma.enquiry.deleteMany();
  await prisma.client.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();
}

export interface SeedUserOptions {
  email: string;
  name?: string;
  role?: Role;
  password?: string;
  isActive?: boolean;
}

export async function seedUser(options: SeedUserOptions) {
  const password = options.password ?? DEFAULT_PASSWORD;
  const passwordHash = await hashPassword(password);
  return prisma.user.create({
    data: {
      email: options.email.toLowerCase(),
      name: options.name ?? options.email.split('@')[0] ?? 'User',
      role: options.role ?? 'EMPLOYEE',
      isActive: options.isActive ?? true,
      passwordHash,
    },
  });
}

export function getRefreshCookie(res: request.Response): string | undefined {
  const cookies = res.headers['set-cookie'];
  if (!cookies) return undefined;
  const list = Array.isArray(cookies) ? cookies : [cookies];
  const cookie = list.find((c) => c.startsWith('clientflow_refresh='));
  return cookie ? cookie.split(';')[0] : undefined;
}

export async function login(email: string, password = DEFAULT_PASSWORD) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return {
    res,
    accessToken: res.body?.data?.accessToken as string | undefined,
    cookie: getRefreshCookie(res),
  };
}
