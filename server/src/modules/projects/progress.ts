import type { TaskStatus } from '@prisma/client';

/**
 * Task-based progress shared by the project API, the task API and the dashboard.
 * Progress is always completed tasks / total tasks x 100. A record with no tasks
 * has progress = null, which the UI shows as "Not started".
 */
export interface ProgressTaskRow {
  status: TaskStatus | string;
  dueDate: Date;
}

export interface TaskProgress {
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  progress: number | null;
}

export function computeTaskProgress(tasks: ProgressTaskRow[], now: Date = new Date()): TaskProgress {
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((task) => task.status === 'COMPLETED').length;
  const overdueTasks = tasks.filter(
    (task) => task.status !== 'COMPLETED' && task.dueDate.getTime() < now.getTime(),
  ).length;
  return {
    totalTasks,
    completedTasks,
    overdueTasks,
    progress: totalTasks === 0 ? null : Math.round((completedTasks / totalTasks) * 100),
  };
}

export function isTaskOverdue(
  task: { status: TaskStatus | string; dueDate: Date },
  now: Date = new Date(),
): boolean {
  return task.status !== 'COMPLETED' && task.dueDate.getTime() < now.getTime();
}

/** Projects in these statuses are finished and never count as overdue or upcoming. */
export const CLOSED_PROJECT_STATUSES = ['COMPLETED', 'CANCELLED'] as const;

/** Window used for "upcoming deadlines" in the dashboard and project scope filter. */
export const UPCOMING_DAYS = 7;
