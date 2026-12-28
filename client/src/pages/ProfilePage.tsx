import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, MonitorSmartphone, RefreshCw } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, getErrorMessage } from '../lib/api';
import { formatDate, formatDateTime } from '../lib/format';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, type SessionInfo } from '../types';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Spinner } from '../components/ui/Spinner';

export function ProfilePage() {
  const { user, logout, logoutAll } = useAuth();
  const navigate = useNavigate();

  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [signingOutAll, setSigningOutAll] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ sessions: SessionInfo[] }>('/api/auth/sessions');
      setSessions(result.sessions);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  if (!user) return null;

  const handleRevoke = async (session: SessionInfo) => {
    if (session.isCurrent) {
      await logout();
      navigate('/login', { replace: true });
      return;
    }
    setBusyId(session.id);
    setError(null);
    try {
      await api(`/api/auth/sessions/${session.id}`, { method: 'DELETE' });
      await loadSessions();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSignOutAll = async () => {
    setSigningOutAll(true);
    try {
      await logoutAll();
      navigate('/login', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
      setSigningOutAll(false);
    }
  };

  const activeSessions = sessions.filter((s) => s.isActive);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Account</p>
        <h1 className="mt-1 font-display text-3xl">My profile</h1>
        <p className="mt-2 max-w-xl text-[15px] text-muted">
          Your account details and the devices that are signed in to ClientFlow.
        </p>
      </div>

      <section className="rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="font-display text-lg">Account details</h2>
        </div>
        <dl className="grid gap-x-8 gap-y-4 px-5 py-5 text-sm sm:grid-cols-2 sm:px-6">
          <div>
            <dt className="text-[12px] font-medium uppercase tracking-[0.1em] text-muted">Name</dt>
            <dd className="mt-1 font-medium text-ink">{user.name}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-medium uppercase tracking-[0.1em] text-muted">Email</dt>
            <dd className="mt-1 font-medium text-ink">{user.email}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-medium uppercase tracking-[0.1em] text-muted">Role</dt>
            <dd className="mt-1">
              <Badge tone="brand">{ROLE_LABELS[user.role]}</Badge>
              <p className="mt-1.5 text-[13px] text-muted">{ROLE_DESCRIPTIONS[user.role]}</p>
            </dd>
          </div>
          <div>
            <dt className="text-[12px] font-medium uppercase tracking-[0.1em] text-muted">Member since</dt>
            <dd className="mt-1 font-medium text-ink">{formatDate(user.createdAt)}</dd>
          </div>
        </dl>
        <div className="border-t border-line px-5 py-3.5 text-[13px] text-muted sm:px-6">
          To change your name, email or password, ask an administrator.
        </div>
      </section>

      <section className="rounded-lg border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <MonitorSmartphone className="h-4 w-4 text-ink-soft" aria-hidden="true" />
            <h2 className="font-display text-lg">Sessions</h2>
            {!loading && (
              <span className="text-[13px] text-muted">
                {activeSessions.length} active
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => void loadSessions()} disabled={loading}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </Button>
            <Button
              size="sm"
              variant="secondary"
              loading={signingOutAll}
              onClick={() => void handleSignOutAll()}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out everywhere
            </Button>
          </div>
        </div>

        {error && (
          <div className="px-5 pt-4 sm:px-6">
            <Alert tone="error">{error}</Alert>
          </div>
        )}

        {loading && sessions.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-10 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading sessions…
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-muted">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
            No sessions found.
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {sessions.map((session) => (
              <li
                key={session.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink">
                      Signed in {formatDateTime(session.createdAt)}
                    </span>
                    {session.isCurrent && <Badge tone="brand">This device</Badge>}
                    {!session.isActive && <Badge tone="neutral">Ended</Badge>}
                  </div>
                  <p className="mt-1 text-[13px] text-muted">
                    {session.isActive
                      ? `Session expires ${formatDateTime(session.expiresAt)}`
                      : session.revokedAt
                        ? `Revoked ${formatDateTime(session.revokedAt)}`
                        : `Expired ${formatDateTime(session.expiresAt)}`}
                  </p>
                </div>
                {session.isActive && (
                  <Button
                    size="sm"
                    variant={session.isCurrent ? 'secondary' : 'ghost'}
                    loading={busyId === session.id}
                    onClick={() => void handleRevoke(session)}
                  >
                    {session.isCurrent ? 'Sign out' : 'Revoke'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
