import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, getErrorMessage } from '../../lib/api';
import { useLinkTargets } from '../../lib/useLinkTargets';
import {
  COMMUNICATION_TYPES,
  COMMUNICATION_TYPE_LABELS,
  type Communication,
  type CommunicationType,
} from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Modal } from '../ui/Modal';

interface CommunicationFormModalProps {
  open: boolean;
  communication: Communication | null;
  fixedClient?: { id: string; companyName: string };
  fixedEnquiry?: { id: string; title: string };
  onClose: () => void;
  onSaved: (communication: Communication, created: boolean) => void;
}

interface FormState {
  type: CommunicationType;
  subject: string;
  description: string;
  communicatedAt: string;
  durationMinutes: string;
  participants: string;
  outcome: string;
  nextAction: string;
  clientId: string;
  enquiryId: string;
}

type FormErrors = Partial<Record<'type' | 'subject' | 'description' | 'communicatedAt' | 'durationMinutes' | 'clientId', string>>;

function toLocalDateTimeInput(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}T${hours}:${minutes}`;
}

function emptyForm(): FormState {
  return {
    type: 'PHONE_CALL',
    subject: '',
    description: '',
    communicatedAt: toLocalDateTimeInput(new Date()),
    durationMinutes: '',
    participants: '',
    outcome: '',
    nextAction: '',
    clientId: '',
    enquiryId: '',
  };
}

export function CommunicationFormModal({
  open,
  communication,
  fixedClient,
  fixedEnquiry,
  onClose,
  onSaved,
}: CommunicationFormModalProps) {
  const isEdit = communication !== null;
  const needsTargets = !isEdit && !fixedClient && !fixedEnquiry;
  const targets = useLinkTargets(open && needsTargets);

  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (communication) {
      setForm({
        type: communication.type,
        subject: communication.subject,
        description: communication.description,
        communicatedAt: toLocalDateTimeInput(new Date(communication.communicatedAt)),
        durationMinutes: communication.durationMinutes === null ? '' : String(communication.durationMinutes),
        participants: communication.participants ?? '',
        outcome: communication.outcome ?? '',
        nextAction: communication.nextAction ?? '',
        clientId: communication.clientId ?? '',
        enquiryId: communication.enquiryId ?? '',
      });
    } else {
      setForm({
        ...emptyForm(),
        clientId: fixedClient?.id ?? '',
        enquiryId: fixedEnquiry?.id ?? '',
      });
    }
    setErrors({});
    setError(null);
  }, [open, communication, fixedClient, fixedEnquiry]);

  const patch = (p: Partial<FormState>) => setForm((prev) => ({ ...prev, ...p }));

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (form.subject.trim().length < 2) next.subject = 'Subject must be at least 2 characters.';
    if (form.description.trim().length < 2) next.description = 'Add a short summary of the discussion.';
    if (!form.communicatedAt || Number.isNaN(new Date(form.communicatedAt).getTime())) {
      next.communicatedAt = 'Choose the date and time of the communication.';
    }
    if (form.durationMinutes.trim() !== '') {
      const minutes = Number(form.durationMinutes);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
        next.durationMinutes = 'Enter a whole number of minutes between 1 and 1440.';
      }
    }
    if (!isEdit && !fixedClient && !fixedEnquiry && !form.clientId && !form.enquiryId) {
      next.clientId = 'Choose a client or an enquiry.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!validate()) return;

    const payload: Record<string, unknown> = {
      type: form.type,
      subject: form.subject.trim(),
      description: form.description.trim(),
      communicatedAt: new Date(form.communicatedAt).toISOString(),
      durationMinutes: form.durationMinutes.trim() === '' ? null : Number(form.durationMinutes),
      participants: form.participants.trim() === '' ? null : form.participants.trim(),
      outcome: form.outcome.trim() === '' ? null : form.outcome.trim(),
      nextAction: form.nextAction.trim() === '' ? null : form.nextAction.trim(),
    };

    if (!isEdit) {
      if (fixedClient) payload.clientId = fixedClient.id;
      else if (fixedEnquiry) payload.enquiryId = fixedEnquiry.id;
      else {
        payload.clientId = form.clientId === '' ? null : form.clientId;
        payload.enquiryId = form.enquiryId === '' ? null : form.enquiryId;
      }
    }

    setSubmitting(true);
    try {
      let saved: Communication;
      if (isEdit && communication) {
        const result = await api<{ communication: Communication }>(
          `/api/communications/${communication.id}`,
          { method: 'PATCH', body: payload },
        );
        saved = result.communication;
        onSaved(saved, false);
      } else {
        const result = await api<{ communication: Communication }>('/api/communications', {
          method: 'POST',
          body: payload,
        });
        saved = result.communication;
        onSaved(saved, true);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const map = err.fieldErrors;
        const mapped: FormErrors = {};
        for (const key of [
          'type',
          'subject',
          'description',
          'communicatedAt',
          'durationMinutes',
        ] as const) {
          if (map[key]) mapped[key] = map[key];
        }
        if (map.clientId || map.enquiryId) mapped.clientId = map.clientId ?? map.enquiryId;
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
      title={isEdit ? 'Edit communication' : 'Log communication'}
      description={
        isEdit
          ? 'Correct the details of this interaction. The linked client and enquiry do not change.'
          : 'Record an interaction that already happened. ClientFlow keeps the history; it does not send messages.'
      }
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}

        {fixedTargetLabel && (
          <div className="rounded-md border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink-soft">
            {fixedTargetLabel}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Communication type"
            value={form.type}
            onChange={(e) => patch({ type: e.target.value as CommunicationType })}
            error={errors.type}
            disabled={submitting}
          >
            {COMMUNICATION_TYPES.map((type) => (
              <option key={type} value={type}>
                {COMMUNICATION_TYPE_LABELS[type]}
              </option>
            ))}
          </Select>
          <Input
            label="Date and time"
            type="datetime-local"
            value={form.communicatedAt}
            onChange={(e) => patch({ communicatedAt: e.target.value })}
            error={errors.communicatedAt}
            disabled={submitting}
          />
        </div>

        <Input
          label="Subject"
          value={form.subject}
          onChange={(e) => patch({ subject: e.target.value })}
          error={errors.subject}
          placeholder="e.g. Proposal follow-up call"
          disabled={submitting}
          autoFocus
        />

        <div>
          <label htmlFor="communication-description" className="mb-1.5 block text-sm font-medium text-ink-soft">
            Description or discussion summary
          </label>
          <textarea
            id="communication-description"
            rows={3}
            value={form.description}
            onChange={(e) => patch({ description: e.target.value })}
            disabled={submitting}
            placeholder="What was discussed?"
            className={`input-base resize-y ${errors.description ? 'border-danger' : ''}`}
          />
          {errors.description && <p className="mt-1.5 text-[13px] text-danger">{errors.description}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Duration in minutes (optional)"
            type="number"
            min={1}
            max={1440}
            value={form.durationMinutes}
            onChange={(e) => patch({ durationMinutes: e.target.value })}
            error={errors.durationMinutes}
            placeholder="e.g. 30"
            disabled={submitting}
          />
          <Input
            label="Participants (optional)"
            value={form.participants}
            onChange={(e) => patch({ participants: e.target.value })}
            placeholder="e.g. Lina Park, Max Manager"
            disabled={submitting}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Outcome (optional)"
            value={form.outcome}
            onChange={(e) => patch({ outcome: e.target.value })}
            placeholder="e.g. Positive, proposal requested"
            disabled={submitting}
          />
          <Input
            label="Next action (optional)"
            value={form.nextAction}
            onChange={(e) => patch({ nextAction: e.target.value })}
            placeholder="e.g. Send proposal by Friday"
            disabled={submitting}
          />
        </div>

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

        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {isEdit ? 'Save changes' : 'Save communication'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
