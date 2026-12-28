import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { formatDate, formatDateTime, formatHours } from '../../lib/format';
import type { Task } from '../../types';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import {
  MilestoneStatusBadge,
  ProjectStatusBadge,
  TaskDueBadge,
  TaskPriorityBadge,
  TaskStatusBadge,
} from '../statusBadges';
import { TaskStatusControl } from './TaskStatusControl';
import { DocumentSection } from '../documents/DocumentSection';

interface TaskDetailsModalProps {
  open: boolean;
  task: Task | null;
  canManage: boolean;
  onClose: () => void;
  onEdit: (task: Task) => void;
  onChanged: (task: Task) => void;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{label}</p>
      <div className="mt-1 text-sm text-ink">{children}</div>
    </div>
  );
}

export function TaskDetailsModal({
  open,
  task,
  canManage,
  onClose,
  onEdit,
  onChanged,
}: TaskDetailsModalProps) {
  const { can } = useAuth();
  if (!task) return null;

  return (
    <Modal open={open} onClose={onClose} title={task.title} maxWidth="max-w-2xl">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <TaskStatusBadge status={task.status} />
          <TaskPriorityBadge priority={task.priority} />
          <TaskDueBadge task={task} />
        </div>

        <div className="rounded-md border border-line bg-surface-muted/50 p-3.5">
          <p className="mb-2 text-sm font-medium text-ink-soft">Change status</p>
          <TaskStatusControl
            task={task}
            canUpdate={can('tasks:update')}
            onChanged={onChanged}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project">
            <Link
              to={`/projects/${task.project.id}`}
              className="font-medium text-brand hover:underline"
            >
              {task.project.title}
            </Link>
            <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
              {task.project.projectCode} <ProjectStatusBadge status={task.project.status} />
            </span>
          </Field>
          <Field label="Milestone">
            {task.milestone ? (
              <span className="flex flex-wrap items-center gap-1.5">
                {task.milestone.title} <MilestoneStatusBadge status={task.milestone.status} />
              </span>
            ) : (
              <span className="text-muted">No milestone</span>
            )}
          </Field>
          <Field label="Assigned to">
            {task.assignedTo ? task.assignedTo.name : <span className="text-muted">Unassigned</span>}
          </Field>
          <Field label="Created by">
            {task.createdBy.name} · {formatDate(task.createdAt)}
          </Field>
          <Field label="Start date">{formatDate(task.startDate)}</Field>
          <Field label="Due date">{formatDate(task.dueDate)}</Field>
          <Field label="Estimated hours">{formatHours(task.estimatedHours)}</Field>
          <Field label="Actual hours">{formatHours(task.actualHours)}</Field>
          <Field label="Completed at">
            {task.completedAt ? formatDateTime(task.completedAt) : <span className="text-muted">Not completed</span>}
          </Field>
          <Field label="Last updated">{formatDateTime(task.updatedAt)}</Field>
        </div>

        <Field label="Description">
          {task.description ? (
            <p className="whitespace-pre-line text-ink-soft">{task.description}</p>
          ) : (
            <span className="text-muted">No description.</span>
          )}
        </Field>

        <DocumentSection
          taskId={task.id}
          title="Task documents"
          description="Files linked to this task."
        />

        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {canManage && (
            <Button onClick={() => onEdit(task)}>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit task
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
