import type { Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as projectsService from './projects.service.js';
import type {
  CreateProjectInput,
  ListProjectsQuery,
  SetProjectTeamInput,
  UpdateProjectInput,
} from './projects.schema.js';

function actorFrom(req: Request) {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
}

export async function listProjects(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListProjectsQuery;
  const result = await projectsService.listProjects(actorFrom(req), query);
  sendPaginated(res, result.items, {
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    totalPages: result.totalPages,
  });
}

export async function getProject(req: Request, res: Response): Promise<void> {
  const project = await projectsService.getProjectById(actorFrom(req), req.params.id as string);
  sendSuccess(res, { project });
}

export async function createProject(req: Request, res: Response): Promise<void> {
  const project = await projectsService.createProject(
    actorFrom(req),
    req.body as CreateProjectInput,
  );
  sendSuccess(res, { project }, 201);
}

export async function updateProject(req: Request, res: Response): Promise<void> {
  const project = await projectsService.updateProject(
    actorFrom(req),
    req.params.id as string,
    req.body as UpdateProjectInput,
  );
  sendSuccess(res, { project });
}

export async function archiveProject(req: Request, res: Response): Promise<void> {
  const project = await projectsService.archiveProject(actorFrom(req), req.params.id as string);
  sendSuccess(res, { project });
}

export async function restoreProject(req: Request, res: Response): Promise<void> {
  const project = await projectsService.restoreProject(actorFrom(req), req.params.id as string);
  sendSuccess(res, { project });
}

export async function getProjectTeam(req: Request, res: Response): Promise<void> {
  const team = await projectsService.getProjectTeam(actorFrom(req), req.params.id as string);
  sendSuccess(res, team);
}

export async function setProjectTeam(req: Request, res: Response): Promise<void> {
  const team = await projectsService.setProjectTeam(
    actorFrom(req),
    req.params.id as string,
    req.body as SetProjectTeamInput,
  );
  sendSuccess(res, team);
}
