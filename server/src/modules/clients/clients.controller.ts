import type { Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as clientsService from './clients.service.js';
import type { CreateClientInput, ListClientsQuery, UpdateClientInput } from './clients.schema.js';

function actorFrom(req: Request) {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
}

export async function listClients(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListClientsQuery;
  const result = await clientsService.listClients(actorFrom(req), query);
  sendPaginated(res, result.items, {
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    totalPages: result.totalPages,
  });
}

export async function listIndustries(req: Request, res: Response): Promise<void> {
  sendSuccess(res, { industries: await clientsService.listIndustries(actorFrom(req)) });
}

export async function getClient(req: Request, res: Response): Promise<void> {
  const client = await clientsService.getClientById(actorFrom(req), req.params.id as string);
  sendSuccess(res, { client });
}

export async function createClient(req: Request, res: Response): Promise<void> {
  const client = await clientsService.createClient(actorFrom(req), req.body as CreateClientInput);
  sendSuccess(res, { client }, 201);
}

export async function updateClient(req: Request, res: Response): Promise<void> {
  const client = await clientsService.updateClient(req.params.id as string, req.body as UpdateClientInput);
  sendSuccess(res, { client });
}

export async function archiveClient(req: Request, res: Response): Promise<void> {
  const client = await clientsService.archiveClient(req.params.id as string);
  sendSuccess(res, { client });
}

export async function restoreClient(req: Request, res: Response): Promise<void> {
  const client = await clientsService.restoreClient(req.params.id as string);
  sendSuccess(res, { client });
}

export async function listAssignments(req: Request, res: Response): Promise<void> {
  const assignments = await clientsService.getClientAssignments(actorFrom(req), req.params.id as string);
  sendSuccess(res, { assignments });
}

export async function setAssignments(req: Request, res: Response): Promise<void> {
  const body = req.body as { userIds: string[] };
  const assignments = await clientsService.setClientAssignments(
    actorFrom(req),
    req.params.id as string,
    body.userIds,
  );
  sendSuccess(res, { assignments });
}
