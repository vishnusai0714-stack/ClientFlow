import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, getErrorMessage } from '../../lib/api';
import { useLinkTargets } from '../../lib/useLinkTargets';
import {
  FOLLOW_UP_PRIORITIES,
  FOLLOW_UP_PRIORITY_LABELS,
  ROLE_LABELS,
  type AssignableUser,
  type FollowUp,
  type FollowUpPriority,
} from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Modal } from '../ui/Modal';

interface FollowUpFormModalProps {
  open: boolean;
  followUp: FollowUp | null;
  /** Created from a client page: linked to this client. */
  fixedClient?: { id: string; companyName: string };
  /** Created from an enquiry page: linked to this enquiry. */
  fixedEnquiry?: { id: string; title: string };
  users: AssignableUser[];
  canAssign: boolean;
  onClose: () => void;
  onSaved: (followUp: FollowUp, created: boolean) => void;
}

interface FormState {
  title: string;
  description: string;
  priority: FollowUpPriority;
  date: string;
  time: string;
  nextAction: string;
  assignedToId: string;
  clientId: string;
  enquiryId: string;
}

type FormErrors = Partial<Record<'title' | 'date' | 'clientId' | 'assignedToId', string>>;

function toDateInput(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function toTimeInput(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

const emptyForm: FormState = {
  title: '',
  description: '',
  priority: 'MEDIUM',
  date: '',
  time: '',
  nextAction: '',
  assignedToId: '',
  clientId: '',
  enquiryId: '',
};

export function FollowUpFormModal({
  open,
  followUp,
  fixedClient,
  fixedEnquiry,
  users,
  canAssign,
  onClose,
  onSaved,
}: FollowUpFormModalProps) {
  const isEdit = followUp !== null;
  const needsTargets = !isEdit && !fixedClient && !fixedEnquiry;
  const targets = useLinkTargets(open && needsTargets);

  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (followUp) {
      const scheduled = new Date(followUp.scheduledAt);
      setForm({
        title: followUp.title,
        description: followUp.description ?? '',
        priority: followUp.priority,
        date: toDateInput(scheduled),
        time: toTimeInput(scheduled),
        nextAction: followUp.nextAction ?? '',
        assignedToId: followUp.assignedToId ?? '',
        clientId: followUp.clientId ?? '',
        enquiryId: followUp.enquiryId ?? '',
      });
    } else {
      setForm({
        ...emptyForm,
        date: toDateInput(new Date()),
        clientId: fixedClient?.id ?? '',
        enquiryId: fixedEnquiry?.id ?? '',
      });
    }
    setErrors({});
    setError(null);
  }, [open, followUp, fixedClient, fixedEnquiry]);

  const patch = (p: Partial<FormState>) => setForm((prev) => ({ ...prev, ...p }));

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (form.title.trim().length < 3) next.title = 'Title must be at least 3 characters.';
    if (!form.date) next.date = 'Choose a follow-up date.';
    if (!isEdit && !fixedClient && !fixedEnquiry && !form.clientId && !form.enquiryId) {
      next.clientId = 'Choose a client or an enquiry for this follow-up.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!validate()) return;

    // Without a time, the follow-up is due at the end of the chosen day.
    const localDate = new Date(`${form.date}T${form.time || '23:59'}:00`);
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      description: form.description.trim() === '' ? null : form.description.trim(),
      priority: form.priority,
      scheduledAt: localDate.toISOString(),
      nextAction: form.nextAction.trim() === '' ? null : form.nextAction.trim(),
    };

    if (isEdit) {
      if (canAssign) payload.assignedToId = form.assignedToId === '' ? null : form.assignedToId;
    } else if (fixedClient) {
      payload.clientId = fixedClient.id;
    } else if (fixedEnquiry) {
      payload.enquiryId = fixedEnquiry.id;
    } else {
      payload.clientId = form.clientId === '' ? null : form.clientId;
      payload.enquiryId = form.enquiryId === '' ? null : form.enquiryId;
    }
    if (!isEdit && canAssign) {
      payload.assignedToId = form.assignedToId === '' ? null : form.assignedToId;
    }

    setSubmitting(true);
    try {
      let saved: FollowUp;
      if (isEdit && followUp) {
        const result = await api<{ followUp: FollowUp }>(`/api/follow-ups/${followUp.id}`, {
          method: 'PATCH',
          body: payload,
        });
        saved = result.followUp;
        onSaved(saved, false);
      } else {
        const result = await api<{ followUp: FollowUp }>('/api/follow-ups', {
          method: 'POST',
          body: payload,
        });
        saved = result.followUp;
        onSaved(saved, true);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const map = err.fieldErrors;
        const mapped: FormErrors = {};
        if (map.title) mapped.title = map.title;
        if (map.scheduledAt) mapped.date = map.scheduledAt;
        if (map.clientId || map.enquiryId) mapped.clientId = map.clientId ?? map.enquiryId;
        if (map.assignedToId) mapped.assignedToId = map.assignedToId;
        setErrors(mapped);
        if (Object.keys(mapped).length === 0) setError(err.message);
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const fixedTargetLabel = fixedClient
    ? `Client: ${fixedClient.companyName}`
    : fixedEnquiry
      ? `Enquiry: ${fixedEnquiry.title}`
      : null;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={isEdit ? 'Edit follow-up' : 'New follow-up'}
      description={
        isEdit
          ? 'Change details, assignment or the scheduled date and time.'
          : 'A follow-up needs a client or an enquiry, and a scheduled date.'
      }
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}

        {fixedTargetLabel && (
          <div className="rounded-md border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink-soft">
            {fixedTargetLabel}
          </div>
        )}

        <Input
          label="Title"
          value={form.title}
          onChange={(e) => patch({ title: e.target.value })}
          error={errors.title}
          placeholder="e.g. Call about the proposal"
          disabled={submitting}
          autoFocus
        />

        <div>
          <label htmlFor="follow-up-description" className="mb-1.5 block text-sm font-medium text-ink-soft">
            Description (optional)
          </label>
          <textarea
            id="follow-up-description"
            rows={2}
            value={form.description}
            onChange={(e) => patch({ description: e.target.value })}
            disabled={submitting}
            placeholder="What is this follow-up about?"
            className="input-base resize-y"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Follow-up date"
            type="date"
            value={form.date}
            onChange={(e) => patch({ date: e.target.value })}
            error={errors.date}
            disabled={submitting}
          />
          <Input
            label="Time (optional)"
            type="time"
            value={form.time}
            onChange={(e) => patch({ time: e.target.value })}
            hint="Empty = end of day"
            disabled={submitting}
          />
          <Select
            label="Priority"
            value={form.priority}
            onChange={(e) => patch({ priority: e.target.value as FollowUpPriority })}
            disabled={submitting}
          >
            {FOLLOW_UP_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {FOLLOW_UP_PRIORITY_LABELS[p]}
              </option>
            ))}
          </Select>
        </div>

        <Input
          label="Next action (optional)"
          value={form.nextAction}
          onChange={(e) => patch({ nextAction: e.target.value })}
          placeholder="e.g. Ask for a decision date"
          disabled={submitting}
        />

        {needsTargets && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Client"
              value={form.clientId}
              onChange={(e) => patch({ clientId: e.target.value })}
              error={errors.clientId}
              disabled={submitting || targets.loading}
            >
              <option value="">No client</option>
              {targets.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
            <Select
              label="Enquiry (optional)"
              value={form.enquiryId}
              onChange={(e) => patch({ enquiryId: e.target.value })}
              disabled={submitting || targets.loading}
            >
              <option value="">No enquiry</option>
              {targets.enquiries.map((en) => (
                <option key={en.id} value={en.id}>
                  {en.label}
                </option>
              ))}
            </Select>
          </div>
        )}

        {canAssign && (
          <Select
            label="Assigned employee"
            value={form.assignedToId}
            onChange={(e) => patch({ assignedToId: e.target.value })}
            error={errors.assignedToId}
            disabled={submitting}
            className="sm:max-w-xs"
          >
            <option value="">Unassigned</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({ROLE_LABELS[u.role]})
              </option>
            ))}
          </Select>
        )}

        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {isEdit ? 'Save changes' : 'Create follow-up'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
