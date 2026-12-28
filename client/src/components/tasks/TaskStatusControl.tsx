import { useState } from 'react';
import { api, getErrorMessage } from '../../lib/api';
import { TASK_NEXT_STATUSES, TASK_STATUS_LABELS, type Task, type TaskStatus } from '../../types';
import { Select } from '../ui/Input';

interface TaskStatusControlProps {
  task: Task;
  canUpdate: boolean;
  onChanged: (task: Task) => void;
  className?: string;
}

/** Status dropdown that offers only the moves the API accepts. */
export function TaskStatusControl({ task, canUpdate, onChanged, className }: TaskStatusControlProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextStatuses = TASK_NEXT_STATUSES[task.status];

  if (!canUpdate) {
    return (
      <span className="text-[13px] text-muted">{TASK_STATUS_LABELS[task.status]}</span>
    );
  }

  const handleChange = async (status: TaskStatus) => {
    if (status === task.status) return;
    setSaving(true);
    setError(null);
    try {
      const result = await api<{ task: Task }>(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        body: { status },
      });
      onChanged(result.task);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={className}>
      <Select
        aria-label={`Change status for ${task.title}`}
        value={task.status}
        disabled={saving || nextStatuses.length === 0}
        onChange={(e) => void handleChange(e.target.value as TaskStatus)}
        className="min-w-[9.5rem]"
      >
        <option value={task.status}>{TASK_STATUS_LABELS[task.status]}</option>
        {nextStatuses.map((status) => (
          <option key={status} value={status}>
            Move to {TASK_STATUS_LABELS[status]}
          </option>
        ))}
      </Select>
      {error && <p className="mt-1 max-w-[16rem] text-[12px] text-danger">{error}</p>}
    </div>
  );
}
