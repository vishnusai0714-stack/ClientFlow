import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, getErrorMessage } from '../../lib/api';
import { dateInputToEndIso, dateInputToStartIso, shiftDateInput, toDateInput } from '../../lib/dateInputs';
import {
  PROJECT_PRIORITIES,
  PROJECT_PRIORITY_LABELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  ROLE_LABELS,
  type AssignableUser,
  type Client,
  type Project,
  type ProjectPriority,
  type ProjectStatus,
} from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Modal } from '../ui/Modal';

interface ProjectFormModalProps {
  open: boolean;
  project: Project | null;
  onClose: () => void;
  onSaved: (project: Project, created: boolean) => void;
}

interface FormState {
  title: string;
  projectCode: string;
  clientId: string;
  description: string;
  scope: string;
  serviceCategory: string;
  projectManagerId: string;
  startDate: string;
  deadline: string;
  estimatedBudget: string;
  actualCost: string;
  priority: ProjectPriority;
  status: ProjectStatus;
}

type FormErrors = Partial<Record<keyof FormState, string>>;

function emptyForm(): FormState {
  return {
    title: '',
    projectCode: '',
    clientId: '',
    description: '',
    scope: '',
    serviceCategory: '',
    projectManagerId: '',
    startDate: shiftDateInput(0),
    deadline: shiftDateInput(14),
    estimatedBudget: '',
    actualCost: '',
    priority: 'MEDIUM',
    status: 'PLANNING',
  };
}

export function ProjectFormModal({ open, project, onClose, onSaved }: ProjectFormModalProps) {
  const isEdit = project !== null;
  const [form, setForm] = useState<FormState>(emptyForm);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (project) {
      setForm({
        title: project.title,
        projectCode: project.projectCode,
        clientId: project.clientId,
        description: project.description ?? '',
        scope: project.scope ?? '',
        serviceCategory: project.serviceCategory ?? '',
        projectManagerId: project.projectManagerId ?? '',
        startDate: toDateInput(project.startDate),
        deadline: toDateInput(project.deadline),
        estimatedBudget: project.estimatedBudget ?? '',
        actualCost: project.actualCost ?? '',
        priority: project.priority,
        status: project.status,
      });
    } else {
      setForm(emptyForm());
    }
    setErrors({});
    setError(null);

    setOptionsLoading(true);
    Promise.all([
      api<Client[]>('/api/clients?pageSize=100&sortBy=name&sortOrder=asc').catch(() => [] as Client[]),
      api<{ users: AssignableUser[] }>('/api/users/assignable')
        .then((result) => result.users)
        .catch(() => [] as AssignableUser[]),
    ])
      .then(([clientList, userList]) => {
        setClients(clientList);
        setUsers(userList);
      })
      .finally(() => setOptionsLoading(false));
  }, [open, project]);

  const patch = (p: Partial<FormState>) => setForm((prev) => ({ ...prev, ...p }));

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (form.title.trim().length < 3) next.title = 'Title must be at least 3 characters.';
    if (form.projectCode.trim().length < 2) next.projectCode = 'Enter a project code.';
    if (!form.clientId) next.clientId = 'Choose a client.';
    if (!form.startDate) next.startDate = 'Choose a start date.';
    if (!form.deadline) next.deadline = 'Choose a deadline.';
    else if (form.startDate && form.deadline < form.startDate) {
      next.deadline = 'The deadline cannot be before the start date.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!validate()) return;

    const payload = {
      title: form.title.trim(),
      projectCode: form.projectCode.trim(),
      clientId: form.clientId,
      description: form.description.trim() === '' ? null : form.description.trim(),
      scope: form.scope.trim() === '' ? null : form.scope.trim(),
      serviceCategory: form.serviceCategory.trim() === '' ? null : form.serviceCategory.trim(),
      projectManagerId: form.projectManagerId === '' ? null : form.projectManagerId,
      startDate: dateInputToStartIso(form.startDate),
      deadline: dateInputToEndIso(form.deadline),
      estimatedBudget: form.estimatedBudget.trim() === '' ? null : form.estimatedBudget.trim(),
      actualCost: form.actualCost.trim() === '' ? null : form.actualCost.trim(),
      priority: form.priority,
      status: form.status,
    };

    setSubmitting(true);
    try {
      if (isEdit && project) {
        const result = await api<{ project: Project }>(`/api/projects/${project.id}`, {
          method: 'PATCH',
          body: payload,
        });
        onSaved(result.project, false);
      } else {
        const result = await api<{ project: Project }>('/api/projects', {
          method: 'POST',
          body: payload,
        });
        onSaved(result.project, true);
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
      title={isEdit ? 'Edit project' : 'New project'}
      description={
        isEdit
          ? 'Update the project details, dates, budget, priority or status.'
          : 'A project belongs to one client and has a unique project code.'
      }
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}

        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Project title"
            value={form.title}
            onChange={(e) => patch({ title: e.target.value })}
            error={errors.title}
            placeholder="e.g. Website redesign"
            disabled={submitting}
            autoFocus
            className="sm:col-span-2"
          />
          <Input
            label="Project code"
            value={form.projectCode}
            onChange={(e) => patch({ projectCode: e.target.value.toUpperCase() })}
            error={errors.projectCode}
            placeholder="e.g. HF-2026-01"
            hint="Unique"
            disabled={submitting}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Client"
            value={form.clientId}
            onChange={(e) => patch({ clientId: e.target.value })}
            error={errors.clientId}
            disabled={submitting || optionsLoading}
          >
            <option value="">{optionsLoading ? 'Loading clients…' : 'Choose a client'}</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.companyName}
              </option>
            ))}
          </Select>
          <Select
            label="Project manager"
            value={form.projectManagerId}
            onChange={(e) => patch({ projectManagerId: e.target.value })}
            disabled={submitting || optionsLoading}
          >
            <option value="">Unassigned</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({ROLE_LABELS[u.role]})
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="project-description" className="mb-1.5 block text-sm font-medium text-ink-soft">
              Description (optional)
            </label>
            <textarea
              id="project-description"
              rows={2}
              value={form.description}
              onChange={(e) => patch({ description: e.target.value })}
              disabled={submitting}
              className="input-base resize-y"
            />
          </div>
          <div>
            <label htmlFor="project-scope" className="mb-1.5 block text-sm font-medium text-ink-soft">
              Scope of work (optional)
            </label>
            <textarea
              id="project-scope"
              rows={2}
              value={form.scope}
              onChange={(e) => patch({ scope: e.target.value })}
              disabled={submitting}
              className="input-base resize-y"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Service category"
            value={form.serviceCategory}
            onChange={(e) => patch({ serviceCategory: e.target.value })}
            placeholder="e.g. Web development"
            disabled={submitting}
          />
          <Select
            label="Priority"
            value={form.priority}
            onChange={(e) => patch({ priority: e.target.value as ProjectPriority })}
            disabled={submitting}
          >
            {PROJECT_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PROJECT_PRIORITY_LABELS[p]}
              </option>
            ))}
          </Select>
          <Select
            label="Status"
            value={form.status}
            onChange={(e) => patch({ status: e.target.value as ProjectStatus })}
            disabled={submitting}
          >
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABELS[s]}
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
            label="Deadline"
            type="date"
            value={form.deadline}
            onChange={(e) => patch({ deadline: e.target.value })}
            error={errors.deadline}
            disabled={submitting}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Estimated budget in ₹ (optional)"
            type="number"
            min="0"
            step="0.01"
            value={form.estimatedBudget}
            onChange={(e) => patch({ estimatedBudget: e.target.value })}
            error={errors.estimatedBudget}
            disabled={submitting}
          />
          <Input
            label="Actual cost in ₹ (optional)"
            type="number"
            min="0"
            step="0.01"
            value={form.actualCost}
            onChange={(e) => patch({ actualCost: e.target.value })}
            error={errors.actualCost}
            disabled={submitting}
          />
        </div>

        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {isEdit ? 'Save changes' : 'Create project'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
