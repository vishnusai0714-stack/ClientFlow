import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';

/**
 * Database-backed job lock (Phase 6). Background jobs claim a named row with a
 * lease before running. A second worker (another API instance or a cron run)
 * sees the lease and skips the run. If a worker stops without releasing the
 * lock, the lease expires after its duration.
 */
export function newLockOwner(): string {
  return `${hostname()}:${process.pid}:${randomUUID()}`;
}

export async function acquireJobLock(name: string, owner: string, leaseMs: number): Promise<boolean> {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + leaseMs);

  try {
    await prisma.jobLock.create({
      data: { name, lockedBy: owner, lockedUntil },
    });
    return true;
  } catch (error) {
    const alreadyExists =
      error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
    if (!alreadyExists) throw error;
  }

  // The row exists: take it only when it is free or its lease has expired.
  // The conditional update is atomic, so two workers cannot both win.
  const updated = await prisma.jobLock.updateMany({
    where: {
      name,
      OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
    },
    data: { lockedBy: owner, lockedUntil },
  });
  return updated.count === 1;
}

export async function releaseJobLock(name: string, owner: string): Promise<void> {
  await prisma.jobLock.updateMany({
    where: { name, lockedBy: owner },
    data: { lockedBy: null, lockedUntil: null },
  });
}

export interface LockedRunResult<T> {
  acquired: boolean;
  result?: T;
}

/** Run fn while holding the named lock. Returns acquired=false when another worker holds it. */
export async function withJobLock<T>(
  name: string,
  owner: string,
  leaseMs: number,
  fn: () => Promise<T>,
): Promise<LockedRunResult<T>> {
  const acquired = await acquireJobLock(name, owner, leaseMs);
  if (!acquired) return { acquired: false };
  try {
    const result = await fn();
    return { acquired: true, result };
  } finally {
    await releaseJobLock(name, owner).catch((error) => {
      console.error(`[jobLock] Could not release lock "${name}":`, error);
    });
  }
}
