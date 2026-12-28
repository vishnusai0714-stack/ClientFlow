import type { Request } from 'express';
import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { toLocalDateKey } from '../../utils/format.js';
import {
  REPORT_TYPES,
  REPORT_TYPE_LABELS,
  reportExportQuerySchema,
  reportFiltersQuerySchema,
  reportTypeParamSchema,
  type ReportExportQuery,
  type ReportFiltersQuery,
} from './reports.schema.js';
import * as reportsService from './reports.service.js';
import { buildReportCsv, buildReportPdf } from './reports.export.js';

function actorFrom(req: Request) {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return { userId: req.auth.userId, role: req.auth.role };
}

export const reportsRouter = Router();
reportsRouter.use(authenticate);

const allow = requirePermission('reports:export');

reportsRouter.get(
  '/types',
  allow,
  asyncHandler(async (_req, res) => {
    sendSuccess(res, {
      types: REPORT_TYPES.map((type) => ({ type, label: REPORT_TYPE_LABELS[type] })),
    });
  }),
);

reportsRouter.get(
  '/:type/preview',
  allow,
  validate(reportTypeParamSchema, 'params'),
  validate(reportFiltersQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const type = req.params.type as (typeof REPORT_TYPES)[number];
    const filters = req.query as unknown as ReportFiltersQuery;
    const report = await reportsService.buildReportData(actorFrom(req), type, filters);
    sendSuccess(res, { report: reportsService.reportPreview(report) });
  }),
);

reportsRouter.get(
  '/:type/export',
  allow,
  validate(reportTypeParamSchema, 'params'),
  validate(reportExportQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const type = req.params.type as (typeof REPORT_TYPES)[number];
    const query = req.query as unknown as ReportExportQuery;
    const report = await reportsService.buildReportData(actorFrom(req), type, query);
    const fileBase = `${type}-report-${toLocalDateKey(new Date())}`;

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (query.format === 'pdf') {
      const pdf = await buildReportPdf(report);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.pdf"`);
      res.setHeader('Content-Length', String(pdf.length));
      res.send(pdf);
      return;
    }

    const csv = buildReportCsv(report);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.csv"`);
    res.setHeader('Content-Length', String(Buffer.byteLength(csv, 'utf8')));
    res.send(csv);
  }),
);
