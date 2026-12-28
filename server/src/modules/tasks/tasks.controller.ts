import type { Request, Response } from 'express';
import type { TaskStatus } from '@prisma/client';
import { AppError } from '../../utils/errors.js';
import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as tasksService from './tasks.service.js';
import type { CreateTaskInput, ListTasksQuery, UpdateTaskInput } from './tasks.schema.js';

function actorFrom(req: Request) {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
}

export async function listTasks(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListTasksQuery;
  const result = await tasksService.listTasks(actorFrom(req), query);
  sendPaginated(res, result.items, {
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    totalPages: result.totalPages,
  });
}

export async function getTask(req: Request, res: Response): Promise<void> {
  const task = await tasksService.getTaskById(actorFrom(req), req.params.id as string);
  sendSuccess(res, { task });
}

export async function createTask(req: Request, res: Response): Promise<void> {
  const task = await tasksService.createTask(actorFrom(req), req.body as CreateTaskInput);
  sendSuccess(res, { task }, 201);
}

export async function updateTask(req: Request, res: Response): Promise<void> {
  const task = await tasksService.updateTask(
    actorFrom(req),
    req.params.id as string,
    req.body as UpdateTaskInput,
  );
  sendSuccess(res, { task });
}

export async function updateTaskStatus(req: Request, res: Response): Promise<void> {
  const body = req.body as { status: TaskStatus };
  const task = await tasksService.updateTaskStatus(
    actorFrom(req),
    req.params.id as string,
    body.status,
  );
  sendSuccess(res, { task });
}
