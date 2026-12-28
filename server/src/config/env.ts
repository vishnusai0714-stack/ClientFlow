import 'dotenv/config';
import { z } from 'zod';

// Treat empty strings as unset so defaults apply.
const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value);

const envSchema = z.object({
  NODE_ENV: z.preprocess(emptyToUndefined, z.enum(['development', 'test', 'production']).default('development')),
  HOST: z.preprocess(emptyToUndefined, z.string().min(1).default('127.0.0.1')),
  PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(65535).default(4000)),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(900)),
  REFRESH_TOKEN_TTL_DAYS: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(7)),
  CLIENT_ORIGIN: z.preprocess(
    emptyToUndefined,
    z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  ),
  // Phase 5: private document storage and reminder processing.
  DOCUMENT_STORAGE_DIR: z.preprocess(emptyToUndefined, z.string().default('storage/documents')),
  MAX_UPLOAD_MB: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(200).default(25)),
  REMINDER_ENABLED: z.preprocess(
    (value) => (value === '' ? undefined : value === 'true' ? true : value === 'false' ? false : value),
    z.boolean().default(true),
  ),
  REMINDER_INTERVAL_SECONDS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(10).max(86400).default(60),
  ),
  // Phase 6: reverse-proxy trust for correct client IPs in rate limiting, and
  // structured request logs. Keep TRUST_PROXY=false unless a proxy is in front.
  TRUST_PROXY: z
    .preprocess(emptyToUndefined, z.string().regex(/^(false|true|[1-9][0-9]?)$/, 'TRUST_PROXY must be false, true or a proxy hop count.').default('false')),
  REQUEST_LOGGING: z.preprocess(
    (value) => (value === '' ? undefined : value === 'true' ? true : value === 'false' ? false : value),
    z.boolean().default(true),
  ),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${issues}`);
}

if (parsed.data.NODE_ENV === 'production' && parsed.data.JWT_ACCESS_SECRET === parsed.data.JWT_REFRESH_SECRET) {
  throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different in production');
}

export const env = parsed.data;

export const clientOrigins = env.CLIENT_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const isProduction = env.NODE_ENV === 'production';

/** Value for Express "trust proxy". false disables it, a number counts proxy hops. */
export const trustProxy: boolean | number =
  env.TRUST_PROXY === 'false' ? false : env.TRUST_PROXY === 'true' ? true : Number(env.TRUST_PROXY);
