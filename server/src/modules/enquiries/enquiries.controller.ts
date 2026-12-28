import type { Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as enquiriesService from './enquiries.service.js';
import type {
  ConvertEnquiryInput,
  CreateEnquiryInput,
  ListEnquiriesQuery,
  UpdateEnquiryInput,
} from './enquiries.schema.js';

function actorFrom(req: Request): enquiriesService.Actor {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
}

export async function listEnquiries(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListEnquiriesQuery;
  const result = await enquiriesService.listEnquiries(actorFrom(req), query);
  sendPaginated(res, result.items, {
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    totalPages: result.totalPages,
  });
}

export async function getEnquiry(req: Request, res: Response): Promise<void> {
  const enquiry = await enquiriesService.getEnquiryById(actorFrom(req), req.params.id as string);
  sendSuccess(res, { enquiry });
}

export async function createEnquiry(req: Request, res: Response): Promise<void> {
  const enquiry = await enquiriesService.createEnquiry(
    actorFrom(req),
    req.body as CreateEnquiryInput,
  );
  sendSuccess(res, { enquiry }, 201);
}

export async function updateEnquiry(req: Request, res: Response): Promise<void> {
  const enquiry = await enquiriesService.updateEnquiry(
    actorFrom(req),
    req.params.id as string,
    req.body as UpdateEnquiryInput,
  );
  sendSuccess(res, { enquiry });
}

export async function updateEnquiryStatus(req: Request, res: Response): Promise<void> {
  const body = req.body as { status: import('@prisma/client').EnquiryStatus };
  const enquiry = await enquiriesService.updateEnquiryStatus(
    actorFrom(req),
    req.params.id as string,
    body.status,
  );
  sendSuccess(res, { enquiry });
}

export async function archiveEnquiry(req: Request, res: Response): Promise<void> {
  const enquiry = await enquiriesService.archiveEnquiry(req.params.id as string);
  sendSuccess(res, { enquiry });
}

export async function restoreEnquiry(req: Request, res: Response): Promise<void> {
  const enquiry = await enquiriesService.restoreEnquiry(req.params.id as string);
  sendSuccess(res, { enquiry });
}

export async function convertEnquiry(req: Request, res: Response): Promise<void> {
  const result = await enquiriesService.convertEnquiry(
    actorFrom(req),
    req.params.id as string,
    req.body as ConvertEnquiryInput,
  );
  sendSuccess(res, result, 201);
}
