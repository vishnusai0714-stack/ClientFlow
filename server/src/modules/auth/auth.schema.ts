import { z } from 'zod';
import { emailSchema } from '../users/users.schema.js';

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required.').max(128),
  })
  .strict();

export const sessionIdParamSchema = z.object({
  id: z.string().uuid('Invalid session id.'),
});

export type LoginInput = z.infer<typeof loginSchema>;
