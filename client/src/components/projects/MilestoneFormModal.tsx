import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, getErrorMessage } from '../../lib/api';
import { dateInputToEndIso, dateInputToStartIso, shiftDateInput, toDateInput } from '../../lib/dateInputs';
import type { Milestone } from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

interface MilestoneFormModalProps {
  open: boolean;
  projectId: string;
  milestone: Milestone | null;
  onClose: () => void;
  onSaved: (milestone: Milestone, created: boolean) => void;
}

interface FormState {
  title: string;
  description: string;
  startDate: string;
  dueDate: string;
}

type FormErrors = Partial<Record<keyof FormState, string>>;

export function MilestoneFormModal({
  open,
  projectId,
  milestone,
  onClose,
  onSaved,
}: MilestoneFormModalProps) {
  const isEdit = milestone !== null;
  const [form, setForm] = useState<FormState>({
    title: '',
    description: '',
    startDate: shiftDateInput(0),
    dueDate: shiftDateInput(7),
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (milestone) {
      setForm({
        title: milestone.title,
        description: milestone.description ?? '',
        startDate: toDateInput(milestone.startDate),
        dueDate: toDateInput(milestone.dueDate),
      });
    } else {
      setForm({
        title: '',
        description: '',
        startDate: shiftDateInput(0),
        dueDate: shiftDateInput(7),
      });
    }
    setErrors({});
    setError(null);
  }, [open, milestone]);

  const patch = (p: Partial<FormState>) => setForm((prev) => ({ ...prev, ...p }));

  const validate = (): boolean => {
    const next: FormErrors = {};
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

    const payload = {
      title: form.title.trim(),
      description: form.description.trim() === '' ? null : form.description.trim(),
      startDate: dateInputToStartIso(form.startDate),
      dueDate: dateInputToEndIso(form.dueDate),
    };

    setSubmitting(true);
    try {
      if (isEdit && milestone) {
        const result = await api<{ milestone: Milestone }>(`/api/milestones/${milestone.id}`, {
          method: 'PATCH',
          body: payload,
        });
        onSaved(result.milestone, false);
      } else {
        const result = await api<{ milestone: Milestone }>(
          `/api/projects/${projectId}/milestones`,
          { method: 'POST', body: payload },
        );
        onSaved(result.milestone, true);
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
      title={isEdit ? 'Edit milestone' : 'New milestone'}
      description="Milestones are ordered steps inside the project. Their progress comes from their tasks."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}

        <Input
          label="Title"
          value={form.title}
          onChange={(e) => patch({ title: e.target.value })}
          error={errors.title}
          placeholder="e.g. Discovery and design"
          disabled={submitting}
          autoFocus
        />

        <div>
          <label htmlFor="milestone-description" className="mb-1.5 block text-sm font-medium text-ink-soft">
            Description (optional)
          </label>
          <textarea
            id="milestone-description"
            rows={2}
            value={form.description}
            onChange={(e) => patch({ description: e.target.value })}
            disabled={submitting}
            className="input-base resize-y"
          />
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

        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {isEdit ? 'Save changes' : 'Create milestone'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
