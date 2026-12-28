import type { Request, Response } from 'express';
import type { FollowUpStatus } from '@prisma/client';
import { AppError } from '../../utils/errors.js';
import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as followUpsService from './follow-ups.service.js';
import type {
  CreateFollowUpInput,
  ListFollowUpsQuery,
  UpdateFollowUpInput,
} from './follow-ups.schema.js';

function actorFrom(req: Request) {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
}

export async function listFollowUps(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListFollowUpsQuery;
  const result = await followUpsService.listFollowUps(actorFrom(req), query);
  sendPaginated(res, result.items, {
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    totalPages: result.totalPages,
  });
}

export async function getFollowUpSummary(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await followUpsService.getFollowUpSummary(actorFrom(req)));
}

export async function getFollowUp(req: Request, res: Response): Promise<void> {
  const followUp = await followUpsService.getFollowUpById(actorFrom(req), req.params.id as string);
  sendSuccess(res, { followUp });
}

export async function createFollowUp(req: Request, res: Response): Promise<void> {
  const followUp = await followUpsService.createFollowUp(
    actorFrom(req),
    req.body as CreateFollowUpInput,
  );
  sendSuccess(res, { followUp }, 201);
}

export async function updateFollowUp(req: Request, res: Response): Promise<void> {
  const followUp = await followUpsService.updateFollowUp(
    actorFrom(req),
    req.params.id as string,
    req.body as UpdateFollowUpInput,
  );
  sendSuccess(res, { followUp });
}

export async function updateFollowUpStatus(req: Request, res: Response): Promise<void> {
  const body = req.body as { status: FollowUpStatus };
  const followUp = await followUpsService.updateFollowUpStatus(
    actorFrom(req),
    req.params.id as string,
    body.status,
  );
  sendSuccess(res, { followUp });
}
