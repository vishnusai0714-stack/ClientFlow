import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { ApiError, api, getErrorMessage } from '../../lib/api';
import { dateInputToEndIso, dateInputToStartIso, shiftDateInput, toDateInput } from '../../lib/dateInputs';
import {
  ROLE_LABELS,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  type AssignableUser,
  type Milestone,
  type Project,
  type Task,
  type TaskPriority,
} from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Modal } from '../ui/Modal';

interface TaskFormModalProps {
  open: boolean;
  task: Task | null;
  /** Created or edited from a project page: the project is fixed. */
  fixedProject?: { id: string; title: string };
  initialProjectId?: string;
  initialMilestoneId?: string;
  onClose: () => void;
  onSaved: (task: Task, created: boolean) => void;
}

interface FormState {
  projectId: string;
  milestoneId: string;
  assignedToId: string;
  title: string;
  description: string;
  priority: TaskPriority;
  startDate: string;
  dueDate: string;
  estimatedHours: string;
  actualHours: string;
}

type FormErrors = Partial<Record<keyof FormState, string>>;

function emptyForm(): FormState {
  return {
    projectId: '',
    milestoneId: '',
    assignedToId: '',
    title: '',
    description: '',
    priority: 'MEDIUM',
    startDate: shiftDateInput(0),
    dueDate: shiftDateInput(7),
    estimatedHours: '',
    actualHours: '',
  };
}

export function TaskFormModal({
  open,
  task,
  fixedProject,
  initialProjectId,
  initialMilestoneId,
  onClose,
  onSaved,
}: TaskFormModalProps) {
  const { can } = useAuth();
  const canAssign = can('team:assign');
  const isEdit = task !== null;

  const [form, setForm] = useState<FormState>(emptyForm);
  const [projects, setProjects] = useState<Project[]>([]);
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (task) {
      setForm({
        projectId: task.projectId,
        milestoneId: task.milestoneId ?? '',
        assignedToId: task.assignedToId ?? '',
        title: task.title,
        description: task.description ?? '',
        priority: task.priority,
        startDate: toDateInput(task.startDate),
        dueDate: toDateInput(task.dueDate),
        estimatedHours: task.estimatedHours ?? '',
        actualHours: task.actualHours ?? '',
      });
    } else {
      setForm({
        ...emptyForm(),
        projectId: fixedProject?.id ?? initialProjectId ?? '',
        milestoneId: initialMilestoneId ?? '',
      });
    }
    setErrors({});
    setError(null);

    setOptionsLoading(true);
    Promise.all([
      fixedProject
        ? Promise.resolve([] as Project[])
        : api<Project[]>('/api/projects?pageSize=100&sortBy=title&sortOrder=asc').catch(() => [] as Project[]),
      canAssign
        ? api<{ users: AssignableUser[] }>('/api/users/assignable')
            .then((result) => result.users)
            .catch(() => [] as AssignableUser[])
        : Promise.resolve([] as AssignableUser[]),
    ])
      .then(([projectList, userList]) => {
        setProjects(projectList);
        setUsers(userList);
      })
      .finally(() => setOptionsLoading(false));
  }, [open, task, fixedProject, initialProjectId, initialMilestoneId, canAssign]);

  const projectId = fixedProject?.id ?? form.projectId;

  useEffect(() => {
    if (!open || !projectId) {
      setMilestones([]);
      return;
    }
    let active = true;
    api<{ milestones: Milestone[] }>(`/api/projects/${projectId}/milestones`)
      .then((result) => {
        if (active) setMilestones(result.milestones);
      })
      .catch(() => {
        if (active) setMilestones([]);
      });
    return () => {
      active = false;
    };
  }, [open, projectId]);

  const patch = (p: Partial<FormState>) => setForm((prev) => ({ ...prev, ...p }));

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (!projectId) next.projectId = 'Choose a project.';
    if (form.title.trim().length < 2) next.title = 'Title must be at least 2 characters.';
    if (!form.startDate) next.startDate = 'Choose a start date.';
    if (!form.dueDate) next.dueDate = 'Choose a due date.';
    else if (form.startDate && form.dueDate < form.startDate) {
      next.dueDate = 'The due date cannot be before the start date.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!validate()) return;

    const payload: Record<string, unknown> = {
      projectId,
      milestoneId: form.milestoneId === '' ? null : form.milestoneId,
      title: form.title.trim(),
      description: form.description.trim() === '' ? null : form.description.trim(),
      priority: form.priority,
      startDate: dateInputToStartIso(form.startDate),
      dueDate: dateInputToEndIso(form.dueDate),
      estimatedHours: form.estimatedHours.trim() === '' ? null : form.estimatedHours.trim(),
      actualHours: form.actualHours.trim() === '' ? null : form.actualHours.trim(),
    };
    if (canAssign) payload.assignedToId = form.assignedToId === '' ? null : form.assignedToId;

    setSubmitting(true);
    try {
      if (isEdit && task) {
        const result = await api<{ task: Task }>(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          body: payload,
        });
        onSaved(result.task, false);
      } else {
        const result = await api<{ task: Task }>('/api/tasks', { method: 'POST', body: payload });
        onSaved(result.task, true);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const map = err.fieldErrors;
        const mapped: FormErrors = {};
        for (const key of Object.keys(form) as Array<keyof FormState>) {
          if (map[key]) mapped[key] = map[key];
        }
        setErrors(mapped);
        if (Object.keys(mapped).length === 0) setError(err.message);
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={isEdit ? 'Edit task' : 'New task'}
      description={
        isEdit
          ? 'Update the task details, assignment, dates or hours. Use the status control to change status.'
          : 'A task belongs to a project and can optionally belong to a milestone.'
      }
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}

        {fixedProject ? (
          <div className="rounded-md border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink-soft">
            Project: {fixedProject.title}
          </div>
        ) : (
          <Select
            label="Project"
            value={form.projectId}
            onChange={(e) => patch({ projectId: e.target.value, milestoneId: '' })}
            error={errors.projectId}
            disabled={submitting || optionsLoading}
          >
            <option value="">{optionsLoading ? 'Loading projects…' : 'Choose a project'}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.title} ({project.projectCode})
              </option>
            ))}
          </Select>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Title"
            value={form.title}
            onChange={(e) => patch({ title: e.target.value })}
            error={errors.title}
            placeholder="e.g. Design the home page"
            disabled={submitting}
            autoFocus
          />
          <Select
            label="Milestone (optional)"
            value={form.milestoneId}
            onChange={(e) => patch({ milestoneId: e.target.value })}
            disabled={submitting || !projectId}
            error={errors.milestoneId}
          >
            <option value="">No milestone</option>
            {milestones.map((milestone) => (
              <option key={milestone.id} value={milestone.id}>
                {milestone.sequence}. {milestone.title}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label htmlFor="task-description" className="mb-1.5 block text-sm font-medium text-ink-soft">
            Description (optional)
          </label>
          <textarea
            id="task-description"
            rows={2}
            value={form.description}
            onChange={(e) => patch({ description: e.target.value })}
            disabled={submitting}
            className="input-base resize-y"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {canAssign && (
            <Select
              label="Assigned employee"
              value={form.assignedToId}
              onChange={(e) => patch({ assignedToId: e.target.value })}
              error={errors.assignedToId}
              disabled={submitting}
            >
              <option value="">Unassigned</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name} ({ROLE_LABELS[user.role]})
                </option>
              ))}
            </Select>
          )}
          <Select
            label="Priority"
            value={form.priority}
            onChange={(e) => patch({ priority: e.target.value as TaskPriority })}
            disabled={submitting}
            className={canAssign ? '' : 'sm:col-span-2'}
          >
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {TASK_PRIORITY_LABELS[p]}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Start date"
            type="date"
            value={form.startDate}
            onChange={(e) => patch({ startDate: e.target.value })}
            error={errors.startDate}
            disabled={submitting}
          />
          <Input
            label="Due date"
            type="date"
            value={form.dueDate}
            onChange={(e) => patch({ dueDate: e.target.value })}
            error={errors.dueDate}
            disabled={submitting}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Estimated hours (optional)"
            type="number"
            min="0"
            step="0.01"
            value={form.estimatedHours}
            onChange={(e) => patch({ estimatedHours: e.target.value })}
            error={errors.estimatedHours}
            disabled={submitting}
          />
          <Input
            label="Actual hours (optional)"
            type="number"
            min="0"
            step="0.01"
            value={form.actualHours}
            onChange={(e) => patch({ actualHours: e.target.value })}
            error={errors.actualHours}
            disabled={submitting}
          />
        </div>

        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {isEdit ? 'Save changes' : 'Create task'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
