import { useEffect, useState } from 'react';
import { api, getErrorMessage } from '../../lib/api';
import { ROLE_LABELS, type AssignableUser, type ClientAssignment } from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Spinner } from '../ui/Spinner';

interface AssignmentsModalProps {
  open: boolean;
  clientId: string;
  clientName: string;
  current: ClientAssignment[];
  onClose: () => void;
  onSaved: (assignments: ClientAssignment[]) => void;
}

export function AssignmentsModal({
  open,
  clientId,
  clientName,
  current,
  onClose,
  onSaved,
}: AssignmentsModalProps) {
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelected(new Set(current.map((a) => a.userId)));
    setError(null);
    setLoading(true);
    api<{ users: AssignableUser[] }>('/api/users/assignable')
      .then((result) => setUsers(result.users))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [open, current]);

  const toggle = (userId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const result = await api<{ assignments: ClientAssignment[] }>(
        `/api/clients/${clientId}/assignments`,
        { method: 'PUT', body: { userIds: [...selected] } },
      );
      onSaved(result.assignments);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Assign client"
      description={`Choose who works with ${clientName}. Employees see only the clients assigned to them.`}
      maxWidth="max-w-md"
    >
      {error && (
        <div className="mb-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2.5 py-8 text-sm text-muted" role="status">
          <Spinner className="h-4 w-4 text-brand" />
          Loading team…
        </div>
      ) : users.length === 0 ? (
        <p className="py-4 text-sm text-muted">No active users are available.</p>
      ) : (
        <div className="max-h-72 space-y-1 overflow-y-auto rounded-md border border-line p-1.5">
          {users.map((user) => (
            <label
              key={user.id}
              className="flex cursor-pointer items-start gap-3 rounded-md px-2.5 py-2 text-sm hover:bg-surface-muted/60"
            >
              <input
                type="checkbox"
                checked={selected.has(user.id)}
                onChange={() => toggle(user.id)}
                disabled={saving}
                className="mt-0.5 h-4 w-4 rounded border-line-strong accent-brand"
              />
              <span>
                <span className="block font-medium text-ink">{user.name}</span>
                <span className="block text-[13px] text-muted">
                  {ROLE_LABELS[user.role]} · {user.email}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}

      <div className="mt-5 flex justify-end gap-2.5 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button loading={saving} disabled={loading} onClick={() => void handleSave()}>
          Save assignments
        </Button>
      </div>
    </Modal>
  );
}
