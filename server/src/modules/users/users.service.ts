import type { Prisma, Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { hashPassword } from '../../utils/password.js';
import { toPublicUser, type PublicUser } from './user.mapper.js';
import type { CreateUserInput, ListUsersQuery, UpdateUserInput } from './users.schema.js';

export interface PaginatedUsers {
  items: PublicUser[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export async function listUsers(query: ListUsersQuery): Promise<PaginatedUsers> {
  const where: Prisma.UserWhereInput = {};
  if (query.role) where.role = query.role as Role;
  if (query.isActive !== undefined) where.isActive = query.isActive;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const skip = (query.page - 1) * query.pageSize;
  const [total, users] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      skip,
      take: query.pageSize,
    }),
  ]);

  return {
    items: users.map(toPublicUser),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export interface AssignableUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

/** Active users that can be assigned to enquiries. */
export async function listAssignableUsers(): Promise<AssignableUser[]> {
  return prisma.user.findMany({
    where: { isActive: true },
    select: { id: true, name: true, email: true, role: true },
    orderBy: [{ name: 'asc' }],
  });
}

export async function getUserById(id: string): Promise<PublicUser> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'User not found.');
  return toPublicUser(user);
}

export async function createUser(input: CreateUserInput): Promise<PublicUser> {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'A user with this email already exists.');
  }
  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
    },
  });
  return toPublicUser(user);
}

export async function updateUser(
  actorId: string,
  id: string,
  input: UpdateUserInput,
): Promise<PublicUser> {
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'User not found.');

  if (actorId === id) {
    if (input.isActive === false) {
      throw new AppError(400, 'VALIDATION_ERROR', 'You cannot deactivate your own account.');
    }
    if (input.role !== undefined && input.role !== target.role) {
      throw new AppError(400, 'VALIDATION_ERROR', 'You cannot change your own role.');
    }
  }

  if (input.email && input.email !== target.email) {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw new AppError(409, 'CONFLICT', 'A user with this email already exists.');
  }

  const data: Prisma.UserUpdateInput = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.email !== undefined) data.email = input.email;
  if (input.role !== undefined) data.role = input.role;
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (input.password !== undefined) data.passwordHash = await hashPassword(input.password);

  const revokeSessions = input.isActive === false || input.password !== undefined;
  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id }, data });
    if (revokeSessions) {
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return user;
  });

  return toPublicUser(updated);
}

export async function setUserActive(
  actorId: string,
  id: string,
  isActive: boolean,
): Promise<PublicUser> {
  if (actorId === id && !isActive) {
    throw new AppError(400, 'VALIDATION_ERROR', 'You cannot deactivate your own account.');
  }
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'User not found.');

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id }, data: { isActive } });
    if (!isActive) {
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return user;
  });
  return toPublicUser(updated);
}
