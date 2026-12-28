import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, getErrorMessage } from '../../lib/api';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, type Role, type User } from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Modal } from '../ui/Modal';

interface UserFormModalProps {
  open: boolean;
  user: User | null;
  onClose: () => void;
  onSaved: (user: User) => void;
}

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  role?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function UserFormModal({ open, user, onClose, onSaved }: UserFormModalProps) {
  const isEdit = user !== null;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('EMPLOYEE');
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(user?.name ?? '');
    setEmail(user?.email ?? '');
    setRole(user?.role ?? 'EMPLOYEE');
    setPassword('');
    setIsActive(user?.isActive ?? true);
    setError(null);
    setFieldErrors({});
  }, [open, user]);

  const validate = (): boolean => {
    const next: FieldErrors = {};
    if (name.trim().length < 2) next.name = 'Name must be at least 2 characters.';
    if (!EMAIL_PATTERN.test(email.trim())) next.email = 'Enter a valid email address.';
    if (!isEdit || password.length > 0) {
      if (password.length < 8) next.password = 'Password must be at least 8 characters.';
      else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        next.password = 'Password must include a letter and a number.';
      }
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      let saved: User;
      if (isEdit && user) {
        const payload: Record<string, unknown> = {};
        if (name.trim() !== user.name) payload.name = name.trim();
        if (email.trim().toLowerCase() !== user.email) payload.email = email.trim().toLowerCase();
        if (role !== user.role) payload.role = role;
        if (isActive !== user.isActive) payload.isActive = isActive;
        if (password.length > 0) payload.password = password;

        if (Object.keys(payload).length === 0) {
          onClose();
          return;
        }
        const result = await api<{ user: User }>(`/api/users/${user.id}`, {
          method: 'PATCH',
          body: payload,
        });
        saved = result.user;
      } else {
        const result = await api<{ user: User }>('/api/users', {
          method: 'POST',
          body: { name: name.trim(), email: email.trim().toLowerCase(), password, role },
        });
        saved = result.user;
      }
      onSaved(saved);
    } catch (err) {
      if (err instanceof ApiError) {
        const fields: FieldErrors = {};
        const map = err.fieldErrors;
        for (const key of ['name', 'email', 'password', 'role'] as const) {
          if (map[key]) fields[key] = map[key];
        }
        setFieldErrors(fields);
        if (Object.keys(fields).length === 0) setError(err.message);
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
      title={isEdit ? 'Edit user' : 'Create user'}
      description={
        isEdit
          ? 'Change account details, role or status.'
          : 'The user signs in with this email and password.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}

        <Input
          label="Full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={fieldErrors.name}
          placeholder="e.g. Aisha Khan"
          autoComplete="off"
          disabled={submitting}
          autoFocus
        />

        <Input
          label="Email address"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
          placeholder="name@basixera.com"
          autoComplete="off"
          disabled={submitting}
        />

        <Select
          label="Role"
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
          error={fieldErrors.role}
          hint={ROLE_DESCRIPTIONS[role]}
          disabled={submitting}
        >
          {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </Select>

        <Input
          label={isEdit ? 'New password (optional)' : 'Password'}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
          hint={
            isEdit
              ? 'Leave blank to keep the current password. Setting a password signs the user out everywhere.'
              : 'At least 8 characters, with a letter and a number.'
          }
          autoComplete="new-password"
          disabled={submitting}
        />

        {isEdit && (
          <label className="flex items-start gap-2.5 rounded-md border border-line bg-surface-muted/50 px-3.5 py-3 text-sm">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              disabled={submitting}
              className="mt-0.5 h-4 w-4 rounded border-line-strong accent-brand"
            />
            <span>
              <span className="block font-medium text-ink">Account is active</span>
              <span className="block text-[13px] text-muted">
                A deactivated user cannot sign in, and all their sessions end at once.
              </span>
            </span>
          </label>
        )}

        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {isEdit ? 'Save changes' : 'Create user'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
