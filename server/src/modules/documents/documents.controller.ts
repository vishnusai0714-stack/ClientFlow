import type { Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as documentsService from './documents.service.js';
import type {
  CreateDocumentInput,
  CreateDocumentVersionInput,
  DocumentFileQuery,
  ListDocumentsQuery,
  UpdateDocumentInput,
} from './documents.schema.js';

function actorFrom(req: Request) {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
}

export async function listDocuments(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListDocumentsQuery;
  const result = await documentsService.listDocuments(actorFrom(req), query);
  sendPaginated(res, result.items, {
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    totalPages: result.totalPages,
  });
}

export async function createDocument(req: Request, res: Response): Promise<void> {
  const document = await documentsService.createDocument(
    actorFrom(req),
    req.file,
    req.body as CreateDocumentInput,
  );
  sendSuccess(res, { document }, 201);
}

export async function getDocument(req: Request, res: Response): Promise<void> {
  const document = await documentsService.getDocumentById(actorFrom(req), req.params.id as string);
  sendSuccess(res, { document });
}

export async function updateDocument(req: Request, res: Response): Promise<void> {
  const document = await documentsService.updateDocument(
    actorFrom(req),
    req.params.id as string,
    req.body as UpdateDocumentInput,
  );
  sendSuccess(res, { document });
}

export async function archiveDocument(req: Request, res: Response): Promise<void> {
  const document = await documentsService.archiveDocument(actorFrom(req), req.params.id as string);
  sendSuccess(res, { document });
}

export async function restoreDocument(req: Request, res: Response): Promise<void> {
  const document = await documentsService.restoreDocument(actorFrom(req), req.params.id as string);
  sendSuccess(res, { document });
}

export async function listVersions(req: Request, res: Response): Promise<void> {
  const versions = await documentsService.getDocumentVersions(
    actorFrom(req),
    req.params.id as string,
  );
  sendSuccess(res, { versions });
}

export async function createVersion(req: Request, res: Response): Promise<void> {
  const document = await documentsService.createDocumentVersion(
    actorFrom(req),
    req.params.id as string,
    req.file,
    req.body as CreateDocumentVersionInput,
  );
  sendSuccess(res, { document }, 201);
}

async function sendFile(req: Request, res: Response, inline: boolean): Promise<void> {
  const query = req.query as unknown as DocumentFileQuery;
  const file = await documentsService.getDocumentFile(
    actorFrom(req),
    req.params.id as string,
    query,
    inline,
  );

  const isText = file.mimeType.startsWith('text/');
  const asciiName = file.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  res.setHeader('Content-Type', isText ? `${file.mimeType}; charset=utf-8` : file.mimeType);
  res.setHeader('Content-Length', String(file.buffer.length));
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(file.buffer);
}

export async function downloadDocument(req: Request, res: Response): Promise<void> {
  await sendFile(req, res, false);
}

export async function previewDocument(req: Request, res: Response): Promise<void> {
  await sendFile(req, res, true);
}
