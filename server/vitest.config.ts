import { defineConfig } from 'vitest/config';

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://clientflow:clientflow_dev_pw@127.0.0.1:5436/clientflow_test?schema=public';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    hookTimeout: 60_000,
    testTimeout: 20_000,
    globalSetup: ['tests/globalSetup.ts'],
    env: {
      NODE_ENV: 'test',
      PORT: '4000',
      DATABASE_URL: TEST_DATABASE_URL,
      JWT_ACCESS_SECRET: 'test_access_secret_0123456789abcdef0123456789abcdef',
      JWT_REFRESH_SECRET: 'test_refresh_secret_fedcba9876543210fedcba9876543210',
      ACCESS_TOKEN_TTL_SECONDS: '900',
      REFRESH_TOKEN_TTL_DAYS: '7',
      CLIENT_ORIGIN: 'http://localhost:5173',
      DOCUMENT_STORAGE_DIR: 'storage/test-documents',
      MAX_UPLOAD_MB: '25',
      REMINDER_ENABLED: 'false',
    },
  },
});
