import { useEffect, useState } from 'react';
import { api, getErrorMessage } from '../../lib/api';
import { ROLE_LABELS, type AssignableUser, type ProjectMember } from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Select } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Spinner } from '../ui/Spinner';

interface ProjectTeamModalProps {
  open: boolean;
  projectId: string;
  projectTitle: string;
  projectManagerId: string | null;
  members: ProjectMember[];
  onClose: () => void;
  onSaved: (team: { projectManager: AssignableUser | null; members: ProjectMember[] }) => void;
}

export function ProjectTeamModal({
  open,
  projectId,
  projectTitle,
  projectManagerId,
  members,
  onClose,
  onSaved,
}: ProjectTeamModalProps) {
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [managerId, setManagerId] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setManagerId(projectManagerId ?? '');
    setSelected(new Set(members.map((m) => m.userId)));
    setError(null);
    setLoading(true);
    api<{ users: AssignableUser[] }>('/api/users/assignable')
      .then((result) => setUsers(result.users))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [open, projectManagerId, members]);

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
      const result = await api<{ projectManager: AssignableUser | null; members: ProjectMember[] }>(
        `/api/projects/${projectId}/team`,
        {
          method: 'PUT',
          body: { projectManagerId: managerId === '' ? null : managerId, memberIds: [...selected] },
        },
      );
      onSaved(result);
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
      title="Manage project team"
      description={`Choose the manager and team members for ${projectTitle}. Employees see only projects where they are the manager or a member.`}
      maxWidth="max-w-lg"
    >
      {error && (
        <div className="mb-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2.5 py-8 text-sm text-muted" role="status">
          <Spinner className="h-4 w-4 text-brand" />
          Loading team options…
        </div>
      ) : (
        <div className="space-y-4">
          <Select
            label="Project manager"
            value={managerId}
            onChange={(e) => setManagerId(e.target.value)}
            disabled={saving}
          >
            <option value="">Unassigned</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name} ({ROLE_LABELS[user.role]})
              </option>
            ))}
          </Select>

          <div>
            <p className="mb-1.5 text-sm font-medium text-ink-soft">Team members</p>
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-line p-1.5">
              {users.map((user) => {
                const isManager = user.id === managerId;
                return (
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
                      <span className="block font-medium text-ink">
                        {user.name}
                        {isManager && <span className="ml-2 text-[12px] text-muted">Manager</span>}
                      </span>
                      <span className="block text-[13px] text-muted">
                        {ROLE_LABELS[user.role]} · {user.email}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="mt-5 flex justify-end gap-2.5 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button loading={saving} disabled={loading} onClick={() => void handleSave()}>
          Save team
        </Button>
      </div>
    </Modal>
  );
}
