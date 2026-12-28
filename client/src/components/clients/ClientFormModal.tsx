import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, getErrorMessage } from '../../lib/api';
import type { Client } from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import {
  ClientFields,
  clientFormToPayload,
  clientToFormState,
  emptyClientForm,
  validateClientForm,
  type ClientFormErrors,
  type ClientFormState,
} from './ClientFields';

interface ClientFormModalProps {
  open: boolean;
  client: Client | null;
  onClose: () => void;
  onSaved: (client: Client, created: boolean) => void;
}

export function ClientFormModal({ open, client, onClose, onSaved }: ClientFormModalProps) {
  const isEdit = client !== null;
  const [form, setForm] = useState<ClientFormState>(emptyClientForm);
  const [errors, setErrors] = useState<ClientFormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(client ? clientToFormState(client) : emptyClientForm);
    setErrors({});
    setError(null);
  }, [open, client]);

  const patch = (p: Partial<ClientFormState>) => setForm((prev) => ({ ...prev, ...p }));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const nextErrors = validateClientForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const payload = clientFormToPayload(form);
      let saved: Client;
      if (isEdit && client) {
        // Do not send status while archived: the API asks for restore instead.
        if (client.status === 'ARCHIVED') delete payload.status;
        const result = await api<{ client: Client }>(`/api/clients/${client.id}`, {
          method: 'PATCH',
          body: payload,
        });
        saved = result.client;
        onSaved(saved, false);
      } else {
        const result = await api<{ client: Client }>('/api/clients', {
          method: 'POST',
          body: payload,
        });
        saved = result.client;
        onSaved(saved, true);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const fieldMap = err.fieldErrors;
        const mapped: ClientFormErrors = {};
        for (const key of Object.keys(emptyClientForm) as Array<keyof ClientFormState>) {
          if (fieldMap[key]) mapped[key] = fieldMap[key];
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
      title={isEdit ? 'Edit client' : 'New client'}
      description={
        isEdit
          ? 'Update the company and contact details.'
          : 'Add a company to the client directory. Company names must be unique.'
      }
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <ClientFields
          value={form}
          onChange={patch}
          errors={errors}
          disabled={submitting}
          statusLocked={isEdit && client?.status === 'ARCHIVED'}
          autoFocus
        />
        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {isEdit ? 'Save changes' : 'Create client'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
