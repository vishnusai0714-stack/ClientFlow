import type { Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as usersService from './users.service.js';
import type { CreateUserInput, ListUsersQuery, UpdateUserInput } from './users.schema.js';

export async function listAssignableUsers(_req: Request, res: Response): Promise<void> {
  const users = await usersService.listAssignableUsers();
  sendSuccess(res, { users });
}

export async function listUsers(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListUsersQuery;
  const result = await usersService.listUsers(query);
  sendPaginated(res, result.items, {
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    totalPages: result.totalPages,
  });
}

export async function getUser(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string;
  sendSuccess(res, await usersService.getUserById(id));
}

export async function createUser(req: Request, res: Response): Promise<void> {
  const input = req.body as CreateUserInput;
  const user = await usersService.createUser(input);
  sendSuccess(res, { user }, 201);
}

export async function updateUser(req: Request, res: Response): Promise<void> {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  const id = req.params.id as string;
  const user = await usersService.updateUser(req.auth.userId, id, req.body as UpdateUserInput);
  sendSuccess(res, { user });
}

export async function deactivateUser(req: Request, res: Response): Promise<void> {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  const id = req.params.id as string;
  const user = await usersService.setUserActive(req.auth.userId, id, false);
  sendSuccess(res, { user });
}

export async function activateUser(req: Request, res: Response): Promise<void> {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  const id = req.params.id as string;
  const user = await usersService.setUserActive(req.auth.userId, id, true);
  sendSuccess(res, { user });
}
