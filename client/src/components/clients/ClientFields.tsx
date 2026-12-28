import type { ClientStatus } from '../../types';
import { Input, Select } from '../ui/Input';

export interface ClientFormState {
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  website: string;
  industry: string;
  location: string;
  address: string;
  serviceRequirements: string;
  description: string;
  status: ClientStatus;
}

export type ClientFormErrors = Partial<Record<keyof ClientFormState, string>>;

export const emptyClientForm: ClientFormState = {
  companyName: '',
  contactName: '',
  email: '',
  phone: '',
  website: '',
  industry: '',
  location: '',
  address: '',
  serviceRequirements: '',
  description: '',
  status: 'ACTIVE',
};

interface ClientFieldsProps {
  value: ClientFormState;
  onChange: (patch: Partial<ClientFormState>) => void;
  errors: ClientFormErrors;
  disabled?: boolean;
  statusLocked?: boolean;
  autoFocus?: boolean;
}

export function ClientFields({
  value,
  onChange,
  errors,
  disabled = false,
  statusLocked = false,
  autoFocus = false,
}: ClientFieldsProps) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Company name"
          value={value.companyName}
          onChange={(e) => onChange({ companyName: e.target.value })}
          error={errors.companyName}
          placeholder="e.g. Harbor Dental"
          disabled={disabled}
          autoFocus={autoFocus}
          className="sm:col-span-2"
        />
        <Input
          label="Primary contact"
          value={value.contactName}
          onChange={(e) => onChange({ contactName: e.target.value })}
          error={errors.contactName}
          placeholder="Full name"
          disabled={disabled}
        />
        <Input
          label="Email address"
          type="email"
          value={value.email}
          onChange={(e) => onChange({ email: e.target.value })}
          error={errors.email}
          placeholder="name@company.com"
          disabled={disabled}
        />
        <Input
          label="Phone number"
          value={value.phone}
          onChange={(e) => onChange({ phone: e.target.value })}
          error={errors.phone}
          placeholder="+1 555 0100"
          disabled={disabled}
        />
        <Input
          label="Website"
          value={value.website}
          onChange={(e) => onChange({ website: e.target.value })}
          error={errors.website}
          placeholder="company.com"
          disabled={disabled}
        />
        <Input
          label="Industry"
          value={value.industry}
          onChange={(e) => onChange({ industry: e.target.value })}
          error={errors.industry}
          placeholder="e.g. Healthcare"
          disabled={disabled}
        />
        <Input
          label="Company location"
          value={value.location}
          onChange={(e) => onChange({ location: e.target.value })}
          error={errors.location}
          placeholder="City, region"
          disabled={disabled}
        />
        <Input
          label="Address"
          value={value.address}
          onChange={(e) => onChange({ address: e.target.value })}
          error={errors.address}
          placeholder="Street address"
          disabled={disabled}
          className="sm:col-span-2"
        />
        <Input
          label="Service requirements"
          value={value.serviceRequirements}
          onChange={(e) => onChange({ serviceRequirements: e.target.value })}
          error={errors.serviceRequirements}
          placeholder="What the client needs from us"
          disabled={disabled}
          className="sm:col-span-2"
        />
        <div className="sm:col-span-2">
          <label htmlFor="client-description" className="mb-1.5 block text-sm font-medium text-ink-soft">
            Internal description or notes
          </label>
          <textarea
            id="client-description"
            rows={3}
            value={value.description}
            onChange={(e) => onChange({ description: e.target.value })}
            disabled={disabled}
            placeholder="Context for the team (not shown to the client)"
            className="input-base resize-y"
          />
          {errors.description && <p className="mt-1.5 text-[13px] text-danger">{errors.description}</p>}
        </div>
        <Select
          label="Client status"
          value={value.status}
          onChange={(e) => onChange({ status: e.target.value as ClientStatus })}
          error={errors.status}
          hint={
            statusLocked
              ? 'Archived clients must be restored before their status can change.'
              : 'Use the archive action to archive a client.'
          }
          disabled={disabled || statusLocked}
          className="sm:col-span-2 sm:max-w-xs"
        >
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </Select>
      </div>
    </div>
  );
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateClientForm(value: ClientFormState): ClientFormErrors {
  const errors: ClientFormErrors = {};
  if (value.companyName.trim().length < 2) errors.companyName = 'Company name must be at least 2 characters.';
  if (value.contactName.trim().length < 2) errors.contactName = 'Contact name must be at least 2 characters.';
  if (!EMAIL_PATTERN.test(value.email.trim())) errors.email = 'Enter a valid email address.';
  if (value.phone.trim().length < 5) errors.phone = 'Enter a valid phone number.';
  return errors;
}

/** Build the API body from the form. Empty optional fields are sent as null. */
export function clientFormToPayload(value: ClientFormState): Record<string, unknown> {
  const optional = (v: string) => (v.trim() === '' ? null : v.trim());
  return {
    companyName: value.companyName.trim(),
    contactName: value.contactName.trim(),
    email: value.email.trim().toLowerCase(),
    phone: value.phone.trim(),
    website: optional(value.website),
    industry: optional(value.industry),
    location: optional(value.location),
    address: optional(value.address),
    serviceRequirements: optional(value.serviceRequirements),
    description: optional(value.description),
    status: value.status,
  };
}

export function clientToFormState(client: {
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  website: string | null;
  industry: string | null;
  location: string | null;
  address: string | null;
  serviceRequirements: string | null;
  description: string | null;
  status: ClientStatus;
}): ClientFormState {
  return {
    companyName: client.companyName,
    contactName: client.contactName,
    email: client.email,
    phone: client.phone,
    website: client.website ?? '',
    industry: client.industry ?? '',
    location: client.location ?? '',
    address: client.address ?? '',
    serviceRequirements: client.serviceRequirements ?? '',
    description: client.description ?? '',
    status: client.status === 'ARCHIVED' ? 'ACTIVE' : client.status,
  };
}
