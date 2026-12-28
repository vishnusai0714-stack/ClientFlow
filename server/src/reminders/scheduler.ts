import { env } from '../config/env.js';
import { runReminders } from '../modules/reminders/reminders.service.js';
import { newLockOwner, withJobLock } from '../services/jobLock.js';

export const REMINDER_LOCK_NAME = 'reminders';
/** A crashed worker's lock expires after this time. */
export const REMINDER_LOCK_LEASE_MS = 10 * 60 * 1000;

let timer: NodeJS.Timeout | null = null;
let running = false;

async function tick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const owner = newLockOwner();
    const lock = await withJobLock(REMINDER_LOCK_NAME, owner, REMINDER_LOCK_LEASE_MS, () =>
      runReminders(),
    );
    if (!lock.acquired) {
      // Another API instance or cron run is processing reminders right now.
      return;
    }
    const result = lock.result;
    if (!result) return;
    const created =
      result.followUpsDue +
      result.followUpsOverdue +
      result.projectsUpcoming +
      result.tasksUpcoming +
      result.tasksOverdue;
    if (created > 0) {
      console.log(`[reminders] Created ${created} reminder notification(s).`);
    }
  } catch (error) {
    console.error('[reminders] Reminder run failed:', error);
  } finally {
    running = false;
  }
}

/**
 * Start the background reminder interval. Runs inside the API process in
 * development and production. Disabled in tests and when REMINDER_ENABLED=false.
 * A database lock makes overlapping runs across several API instances safe.
 * For a single one-off run (cron), use `npm run reminders`.
 */
export function startReminderScheduler(): void {
  if (env.NODE_ENV === 'test' || !env.REMINDER_ENABLED || timer) return;
  void tick();
  timer = setInterval(() => void tick(), env.REMINDER_INTERVAL_SECONDS * 1000);
  timer.unref?.();
  console.log(
    `[reminders] Reminder processor runs every ${env.REMINDER_INTERVAL_SECONDS} seconds.`,
  );
}

export function stopReminderScheduler(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
