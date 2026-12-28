import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import * as searchService from './search.service.js';

const searchQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .min(2, 'Enter at least 2 characters to search.')
      .max(100, 'Search text must be at most 100 characters.'),
    limit: z.coerce.number().int().min(1).max(10).default(5),
  })
  .strict();

export const searchRouter = Router();
searchRouter.use(authenticate);

searchRouter.get(
  '/',
  validate(searchQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    const query = req.query as unknown as searchService.SearchQuery;
    const result = await searchService.searchAll(
      { userId: req.auth.userId, role: req.auth.role },
      query,
    );
    sendSuccess(res, result);
  }),
);
