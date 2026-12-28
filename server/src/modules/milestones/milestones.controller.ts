import type { Request, Response } from 'express';
import type { MilestoneStatus } from '@prisma/client';
import { AppError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import * as milestonesService from './milestones.service.js';
import type { CreateMilestoneInput, UpdateMilestoneInput } from './milestones.schema.js';

function actorFrom(req: Request) {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
}

export async function listMilestones(req: Request, res: Response): Promise<void> {
  const milestones = await milestonesService.listMilestones(
    actorFrom(req),
    req.params.id as string,
  );
  sendSuccess(res, { milestones });
}

export async function createMilestone(req: Request, res: Response): Promise<void> {
  const milestone = await milestonesService.createMilestone(
    actorFrom(req),
    req.params.id as string,
    req.body as CreateMilestoneInput,
  );
  sendSuccess(res, { milestone }, 201);
}

export async function updateMilestone(req: Request, res: Response): Promise<void> {
  const milestone = await milestonesService.updateMilestone(
    actorFrom(req),
    req.params.id as string,
    req.body as UpdateMilestoneInput,
  );
  sendSuccess(res, { milestone });
}

export async function updateMilestoneStatus(req: Request, res: Response): Promise<void> {
  const body = req.body as { status: MilestoneStatus };
  const milestone = await milestonesService.updateMilestoneStatus(
    actorFrom(req),
    req.params.id as string,
    body.status,
  );
  sendSuccess(res, { milestone });
}
