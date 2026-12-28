import type { Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as communicationsService from './communications.service.js';
import type {
  CreateCommunicationInput,
  ListCommunicationsQuery,
  UpdateCommunicationInput,
} from './communications.schema.js';

function actorFrom(req: Request) {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
}

export async function listCommunications(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListCommunicationsQuery;
  const result = await communicationsService.listCommunications(actorFrom(req), query);
  sendPaginated(res, result.items, {
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    totalPages: result.totalPages,
  });
}

export async function getCommunication(req: Request, res: Response): Promise<void> {
  const communication = await communicationsService.getCommunicationById(
    actorFrom(req),
    req.params.id as string,
  );
  sendSuccess(res, { communication });
}

export async function createCommunication(req: Request, res: Response): Promise<void> {
  const communication = await communicationsService.createCommunication(
    actorFrom(req),
    req.body as CreateCommunicationInput,
  );
  sendSuccess(res, { communication }, 201);
}

export async function updateCommunication(req: Request, res: Response): Promise<void> {
  const communication = await communicationsService.updateCommunication(
    actorFrom(req),
    req.params.id as string,
    req.body as UpdateCommunicationInput,
  );
  sendSuccess(res, { communication });
}
