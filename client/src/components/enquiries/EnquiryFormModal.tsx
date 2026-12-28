import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, getErrorMessage } from '../../lib/api';
import {
  ENQUIRY_SOURCES,
  ENQUIRY_SOURCE_LABELS,
  ROLE_LABELS,
  type AssignableUser,
  type Enquiry,
  type EnquirySource,
} from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Modal } from '../ui/Modal';

interface EnquiryFormModalProps {
  open: boolean;
  enquiry: Enquiry | null;
  users: AssignableUser[];
  canAssign: boolean;
  onClose: () => void;
  onSaved: (enquiry: Enquiry, created: boolean) => void;
}

interface FormState {
  title: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  requestedService: string;
  source: EnquirySource;
  description: string;
  estimatedBudget: string;
  expectedTimeline: string;
  internalNotes: string;
  assignedToId: string;
  receivedDate: string;
}

type FormErrors = Partial<Record<keyof FormState, string>>;

const emptyForm: FormState = {
  title: '',
  companyName: '',
  contactName: '',
  email: '',
  phone: '',
  requestedService: '',
  source: 'WEBSITE',
  description: '',
  estimatedBudget: '',
  expectedTimeline: '',
  internalNotes: '',
  assignedToId: '',
  receivedDate: '',
};

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EnquiryFormModal({
  open,
  enquiry,
  users,
  canAssign,
  onClose,
  onSaved,
}: EnquiryFormModalProps) {
  const isEdit = enquiry !== null;
  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (enquiry) {
      setForm({
        title: enquiry.title,
        companyName: enquiry.companyName,
        contactName: enquiry.contactName,
        email: enquiry.email,
        phone: enquiry.phone,
        requestedService: enquiry.requestedService,
        source: enquiry.source,
        description: enquiry.description,
        estimatedBudget: enquiry.estimatedBudget ?? '',
        expectedTimeline: enquiry.expectedTimeline ?? '',
        internalNotes: enquiry.internalNotes ?? '',
        assignedToId: enquiry.assignedToId ?? '',
        receivedDate: '',
      });
    } else {
      setForm({ ...emptyForm, receivedDate: todayIso() });
    }
    setErrors({});
    setError(null);
  }, [open, enquiry]);

  const patch = (p: Partial<FormState>) => setForm((prev) => ({ ...prev, ...p }));

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (form.title.trim().length < 3) next.title = 'Title must be at least 3 characters.';
    if (form.companyName.trim().length < 2) next.companyName = 'Company name must be at least 2 characters.';
    if (form.contactName.trim().length < 2) next.contactName = 'Contact name must be at least 2 characters.';
    if (!EMAIL_PATTERN.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (form.phone.trim().length < 5) next.phone = 'Enter a valid phone number.';
    if (form.requestedService.trim().length < 2) next.requestedService = 'Enter the requested service.';
    if (form.description.trim().length < 5) next.description = 'Description must be at least 5 characters.';
    if (form.estimatedBudget.trim() !== '' && !/^\d{1,10}(\.\d{1,2})?$/.test(form.estimatedBudget.trim())) {
      next.estimatedBudget = 'Enter an amount with up to 2 decimal places, for example 12500 or 12500.50.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!validate()) return;

    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      companyName: form.companyName.trim(),
      contactName: form.contactName.trim(),
      email: form.email.trim().toLowerCase(),
      phone: form.phone.trim(),
      requestedService: form.requestedService.trim(),
      source: form.source,
      description: form.description.trim(),
      estimatedBudget: form.estimatedBudget.trim() === '' ? null : form.estimatedBudget.trim(),
      expectedTimeline: form.expectedTimeline.trim() === '' ? null : form.expectedTimeline.trim(),
      internalNotes: form.internalNotes.trim() === '' ? null : form.internalNotes.trim(),
    };
    if (canAssign) payload.assignedToId = form.assignedToId === '' ? null : form.assignedToId;
    if (!isEdit && form.receivedDate) {
      payload.receivedAt = new Date(`${form.receivedDate}T12:00:00`).toISOString();
    }

    setSubmitting(true);
    try {
      let saved: Enquiry;
      if (isEdit && enquiry) {
        const result = await api<{ enquiry: Enquiry }>(`/api/enquiries/${enquiry.id}`, {
          method: 'PATCH',
          body: payload,
        });
        saved = result.enquiry;
        onSaved(saved, false);
      } else {
        const result = await api<{ enquiry: Enquiry }>('/api/enquiries', {
          method: 'POST',
          body: payload,
        });
        saved = result.enquiry;
        onSaved(saved, true);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const map = err.fieldErrors;
        const mapped: FormErrors = {};
        for (const key of Object.keys(emptyForm) as Array<keyof FormState>) {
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
      title={isEdit ? 'Edit enquiry' : 'New enquiry'}
      description={
        isEdit
          ? 'Update the enquiry information. Use the status controls on the enquiry page to move it forward.'
          : 'Record an incoming business opportunity. New enquiries start with status New.'
      }
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}

        <Input
          label="Enquiry title"
          value={form.title}
          onChange={(e) => patch({ title: e.target.value })}
          error={errors.title}
          placeholder="e.g. New website and booking system"
          disabled={submitting}
          autoFocus
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Company name"
            value={form.companyName}
            onChange={(e) => patch({ companyName: e.target.value })}
            error={errors.companyName}
            disabled={submitting}
          />
          <Input
            label="Contact person"
            value={form.contactName}
            onChange={(e) => patch({ contactName: e.target.value })}
            error={errors.contactName}
            disabled={submitting}
          />
          <Input
            label="Email address"
            type="email"
            value={form.email}
            onChange={(e) => patch({ email: e.target.value })}
            error={errors.email}
            disabled={submitting}
          />
          <Input
            label="Phone number"
            value={form.phone}
            onChange={(e) => patch({ phone: e.target.value })}
            error={errors.phone}
            disabled={submitting}
          />
          <Input
            label="Requested service"
            value={form.requestedService}
            onChange={(e) => patch({ requestedService: e.target.value })}
            error={errors.requestedService}
            placeholder="e.g. Website redesign"
            disabled={submitting}
          />
          <Select
            label="Enquiry source"
            value={form.source}
            onChange={(e) => patch({ source: e.target.value as EnquirySource })}
            error={errors.source}
            disabled={submitting}
          >
            {ENQUIRY_SOURCES.map((source) => (
              <option key={source} value={source}>
                {ENQUIRY_SOURCE_LABELS[source]}
              </option>
            ))}
          </Select>
          <Input
            label="Estimated budget in ₹ (optional)"
            inputMode="decimal"
            value={form.estimatedBudget}
            onChange={(e) => patch({ estimatedBudget: e.target.value })}
            error={errors.estimatedBudget}
            placeholder="e.g. 12500"
            disabled={submitting}
          />
          <Input
            label="Expected timeline (optional)"
            value={form.expectedTimeline}
            onChange={(e) => patch({ expectedTimeline: e.target.value })}
            error={errors.expectedTimeline}
            placeholder="e.g. 6 weeks"
            disabled={submitting}
          />
          {!isEdit && (
            <Input
              label="Received date"
              type="date"
              value={form.receivedDate}
              onChange={(e) => patch({ receivedDate: e.target.value })}
              error={errors.receivedDate}
              disabled={submitting}
            />
          )}
          {canAssign && (
            <Select
              label="Assigned employee"
              value={form.assignedToId}
              onChange={(e) => patch({ assignedToId: e.target.value })}
              error={errors.assignedToId}
              disabled={submitting}
              className={isEdit ? 'sm:col-span-2 sm:max-w-xs' : ''}
            >
              <option value="">Unassigned</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name} ({ROLE_LABELS[user.role]})
                </option>
              ))}
            </Select>
          )}
        </div>

        <div>
          <label htmlFor="enquiry-description" className="mb-1.5 block text-sm font-medium text-ink-soft">
            Enquiry description
          </label>
          <textarea
            id="enquiry-description"
            rows={3}
            value={form.description}
            onChange={(e) => patch({ description: e.target.value })}
            disabled={submitting}
            placeholder="What the prospect asked for"
            className={`input-base resize-y ${errors.description ? 'border-danger' : ''}`}
          />
          {errors.description && <p className="mt-1.5 text-[13px] text-danger">{errors.description}</p>}
        </div>

        <div>
          <label htmlFor="enquiry-notes" className="mb-1.5 block text-sm font-medium text-ink-soft">
            Internal notes (optional)
          </label>
          <textarea
            id="enquiry-notes"
            rows={2}
            value={form.internalNotes}
            onChange={(e) => patch({ internalNotes: e.target.value })}
            disabled={submitting}
            placeholder="Notes for the team"
            className="input-base resize-y"
          />
        </div>

        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {isEdit ? 'Save changes' : 'Create enquiry'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
