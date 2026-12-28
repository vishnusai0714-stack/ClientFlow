import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { ApiError, api, getErrorMessage } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import type { Client, Enquiry } from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import {
  ClientFields,
  clientFormToPayload,
  emptyClientForm,
  validateClientForm,
  type ClientFormErrors,
  type ClientFormState,
} from '../clients/ClientFields';

interface ConvertEnquiryModalProps {
  open: boolean;
  enquiry: Enquiry;
  onClose: () => void;
  onConverted: (client: Client, enquiry: Enquiry) => void;
}

export function ConvertEnquiryModal({ open, enquiry, onClose, onConverted }: ConvertEnquiryModalProps) {
  const [form, setForm] = useState<ClientFormState>(emptyClientForm);
  const [errors, setErrors] = useState<ClientFormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      ...emptyClientForm,
      companyName: enquiry.companyName,
      contactName: enquiry.contactName,
      email: enquiry.email,
      phone: enquiry.phone,
      serviceRequirements: enquiry.requestedService,
      description: enquiry.description,
    });
    setErrors({});
    setError(null);
  }, [open, enquiry]);

  const patch = (p: Partial<ClientFormState>) => setForm((prev) => ({ ...prev, ...p }));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const nextErrors = validateClientForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const result = await api<{ client: Client; enquiry: Enquiry }>(
        `/api/enquiries/${enquiry.id}/convert`,
        { method: 'POST', body: clientFormToPayload(form) },
      );
      onConverted(result.client, result.enquiry);
    } catch (err) {
      if (err instanceof ApiError) {
        const map = err.fieldErrors;
        const mapped: ClientFormErrors = {};
        for (const key of Object.keys(emptyClientForm) as Array<keyof ClientFormState>) {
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
      title="Convert enquiry to client"
      description="Review the details below and add anything that is missing. The enquiry is kept and linked to the new client."
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="rounded-md border border-line bg-surface-muted/60 px-4 py-3 text-sm">
          <p className="font-medium text-ink">{enquiry.title}</p>
          <p className="mt-0.5 text-[13px] text-muted">
            {enquiry.companyName} · {enquiry.requestedService}
            {enquiry.estimatedBudget !== null && <> · Budget {formatCurrency(enquiry.estimatedBudget)}</>}
            {enquiry.expectedTimeline && <> · Timeline {enquiry.expectedTimeline}</>}
          </p>
          <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-ink-soft">
            <ArrowRight className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            Company name must be unique. If a client with this name already exists, update that
            client instead.
          </p>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        <ClientFields
          value={form}
          onChange={patch}
          errors={errors}
          disabled={submitting}
          autoFocus
        />

        <div className="flex flex-col-reverse gap-2.5 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Create client and mark as converted
          </Button>
        </div>
      </form>
    </Modal>
  );
}
