import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { startReminderScheduler, stopReminderScheduler } from './reminders/scheduler.js';

const app = createApp();

const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`ClientFlow API is running on http://127.0.0.1:${env.PORT} (${env.NODE_ENV})`);
  startReminderScheduler();
});

async function shutdown(signal: string): Promise<void> {
  console.log(`\n${signal} received. Closing server...`);
  stopReminderScheduler();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
