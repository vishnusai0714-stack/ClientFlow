import { prisma } from '../config/prisma.js';
import { runReminders } from '../modules/reminders/reminders.service.js';
import { newLockOwner, withJobLock } from '../services/jobLock.js';
import { REMINDER_LOCK_LEASE_MS, REMINDER_LOCK_NAME } from '../reminders/scheduler.js';

async function main(): Promise<void> {
  const owner = newLockOwner();
  const lock = await withJobLock(REMINDER_LOCK_NAME, owner, REMINDER_LOCK_LEASE_MS, () =>
    runReminders(),
  );
  if (!lock.acquired) {
    console.log('[reminders] Another reminder run holds the lock. Nothing to do.');
    return;
  }
  console.log('[reminders] Run finished:', JSON.stringify(lock.result));
}

main()
  .catch((error) => {
    console.error('[reminders] Run failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
