import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  Inbox,
  Pencil,
  UserRound,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, getErrorMessage } from '../lib/api';
import { formatDate, formatDateTime, formatTime } from '../lib/format';
import {
  FOLLOW_UP_NEXT_STATUSES,
  FOLLOW_UP_STATUS_LABELS,
  ROLE_LABELS,
  type AssignableUser,
  type FollowUp,
  type FollowUpStatus,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Select } from '../components/ui/Input';
import { Spinner } from '../components/ui/Spinner';
import {
  FollowUpDueBadge,
  FollowUpPriorityBadge,
  FollowUpStatusBadge,
} from '../components/statusBadges';
import { FollowUpFormModal } from '../components/follow-ups/FollowUpFormModal';

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] font-medium uppercase tracking-[0.1em] text-muted">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{children}</dd>
    </div>
  );
}

export function FollowUpDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { user, can } = useAuth();
  const canManage = can('follow-ups:manage');
  const canAssign = can('follow-ups:assign');

  const [followUp, setFollowUp] = useState<FollowUp | null>(null);
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [nextAction, setNextAction] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState<string | null>(null);
  const [assignBusy, setAssignBusy] = useState(false);
  const [notesBusy, setNotesBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const loadFollowUp = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await api<{ followUp: FollowUp }>(`/api/follow-ups/${id}`);
      setFollowUp(result.followUp);
      setNextAction(result.followUp.nextAction ?? '');
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadFollowUp();
  }, [loadFollowUp]);

  useEffect(() => {
    if (!canAssign) return;
    api<{ users: AssignableUser[] }>('/api/users/assignable')
      .then((result) => setUsers(result.users))
      .catch(() => {
        // The assignee list is optional.
      });
  }, [canAssign]);

  const handleStatus = async (status: FollowUpStatus) => {
    if (!followUp) return;
    setStatusBusy(status);
    setActionError(null);
    setNotice(null);
    try {
      const result = await api<{ followUp: FollowUp }>(`/api/follow-ups/${followUp.id}/status`, {
        method: 'PATCH',
        body: { status },
      });
      setFollowUp(result.followUp);
      setNotice(
        status === 'COMPLETED'
          ? 'Follow-up marked as completed.'
          : `Status changed to ${FOLLOW_UP_STATUS_LABELS[status]}.`,
      );
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setStatusBusy(null);
    }
  };

  const handleAssign = async (value: string) => {
    if (!followUp) return;
    setAssignBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await api<{ followUp: FollowUp }>(`/api/follow-ups/${followUp.id}`, {
        method: 'PATCH',
        body: { assignedToId: value === '' ? null : value },
      });
      setFollowUp(result.followUp);
      setNotice(
        result.followUp.assignedTo
          ? `Follow-up assigned to ${result.followUp.assignedTo.name}.`
          : 'Follow-up is unassigned.',
      );
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setAssignBusy(false);
    }
  };

  const handleSaveNextAction = async () => {
    if (!followUp) return;
    setNotesBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await api<{ followUp: FollowUp }>(`/api/follow-ups/${followUp.id}`, {
        method: 'PATCH',
        body: { nextAction: nextAction.trim() === '' ? null : nextAction.trim() },
      });
      setFollowUp(result.followUp);
      setNextAction(result.followUp.nextAction ?? '');
      setNotice('Next action saved.');
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setNotesBusy(false);
    }
  };

  const handleSaved = (saved: FollowUp) => {
    setFormOpen(false);
    setFollowUp(saved);
    setNextAction(saved.nextAction ?? '');
    setNotice('Follow-up updated.');
  };

  if (loading && !followUp) {
    return (
      <div className="flex items-center justify-center gap-2.5 py-20 text-sm text-muted" role="status">
        <Spinner className="h-4 w-4 text-brand" />
        Loading follow-up…
      </div>
    );
  }

  if (loadError || !followUp) {
    return (
      <div className="space-y-4">
        <Link to="/follow-ups" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to follow-ups
        </Link>
        <Alert tone="error">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{loadError ?? 'Follow-up not found.'}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadFollowUp()}>
              Try again
            </Button>
          </div>
        </Alert>
      </div>
    );
  }

  const isMine = followUp.assignedToId === user?.id;
  const isActive = followUp.status === 'PENDING' || followUp.status === 'IN_PROGRESS';
  const canAct = isActive && (canManage || isMine);
  const nextStatuses = FOLLOW_UP_NEXT_STATUSES[followUp.status];
  const canEditNextAction = isActive && (canManage || isMine);
  const canAssignNow = canAssign && isActive;

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/follow-ups"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to follow-ups
        </Link>
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl">{followUp.title}</h1>
            <FollowUpStatusBadge status={followUp.status} />
            <FollowUpPriorityBadge priority={followUp.priority} />
            <FollowUpDueBadge followUp={followUp} />
          </div>
          <p className="mt-2 text-[15px] text-muted">
            Scheduled {formatDate(followUp.scheduledAt)} at {formatTime(followUp.scheduledAt)}
            {followUp.assignedTo ? ` · Assigned to ${followUp.assignedTo.name}` : ' · Unassigned'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && isActive && (
            <Button variant="secondary" onClick={() => setFormOpen(true)}>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit follow-up
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="rounded-lg border border-line bg-surface lg:col-span-2">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="font-display text-lg">Follow-up details</h2>
          </div>
          <dl className="grid gap-x-8 gap-y-5 px-5 py-5 sm:grid-cols-2 sm:px-6">
            <div className="sm:col-span-2">
              <DetailRow label="Description">
                {followUp.description ? (
                  <span className="whitespace-pre-line">{followUp.description}</span>
                ) : (
                  <span className="text-muted">No description.</span>
                )}
              </DetailRow>
            </div>
            <DetailRow label="Scheduled for">
              {formatDateTime(followUp.scheduledAt)}
            </DetailRow>
            <DetailRow label="Priority">
              <FollowUpPriorityBadge priority={followUp.priority} />
            </DetailRow>
            <DetailRow label="Linked client">
              {followUp.client ? (
                <Link
                  to={`/clients/${followUp.client.id}`}
                  className="inline-flex items-center gap-1.5 text-brand hover:underline"
                >
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {followUp.client.companyName}
                </Link>
              ) : (
                <span className="text-muted">None</span>
              )}
            </DetailRow>
            <DetailRow label="Linked enquiry">
              {followUp.enquiry ? (
                <Link
                  to={`/enquiries/${followUp.enquiry.id}`}
                  className="inline-flex items-center gap-1.5 text-brand hover:underline"
                >
                  <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
                  {followUp.enquiry.title}
                </Link>
              ) : (
                <span className="text-muted">None</span>
              )}
            </DetailRow>
            <DetailRow label="Created by">{followUp.createdBy.name}</DetailRow>
            <DetailRow label="Completed at">
              {followUp.completedAt ? (
                formatDateTime(followUp.completedAt)
              ) : (
                <span className="text-muted">Not completed</span>
              )}
            </DetailRow>
          </dl>
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line px-5 py-3.5 text-[13px] text-muted sm:px-6">
            <span>Created {formatDateTime(followUp.createdAt)}</span>
            <span>Updated {formatDateTime(followUp.updatedAt)}</span>
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-ink-soft" aria-hidden="true" />
              <h2 className="font-display text-lg">Status</h2>
            </div>

            {isActive ? (
              canAct ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {nextStatuses.map((status) => (
                    <Button
                      key={status}
                      size="sm"
                      variant={
                        status === 'COMPLETED' ? 'primary' : status === 'CANCELLED' ? 'danger' : 'secondary'
                      }
                      loading={statusBusy === status}
                      disabled={statusBusy !== null && statusBusy !== status}
                      onClick={() => void handleStatus(status)}
                    >
                      {status === 'COMPLETED' && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      {status === 'CANCELLED' && <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                      {status === 'IN_PROGRESS'
                        ? 'Start (in progress)'
                        : status === 'COMPLETED'
                          ? 'Mark completed'
                          : 'Cancel follow-up'}
                    </Button>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted">
                  Only the assigned employee or a manager can change the status.
                </p>
              )
            ) : (
              <p className="mt-3 text-sm text-muted">
                {followUp.status === 'COMPLETED'
                  ? `This follow-up is complete${followUp.completedAt ? ` (${formatDateTime(followUp.completedAt)})` : ''}.`
                  : 'This follow-up was cancelled. It can no longer be changed.'}
              </p>
            )}
          </section>

          <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <UserRound className="h-4 w-4 text-ink-soft" aria-hidden="true" />
              <h2 className="font-display text-lg">Assignment</h2>
            </div>
            {canAssign ? (
              <>
                <Select
                  aria-label="Assigned employee"
                  className="mt-4"
                  value={followUp.assignedToId ?? ''}
                  disabled={assignBusy || !canAssignNow}
                  onChange={(e) => void handleAssign(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {followUp.assignedTo && !users.some((u) => u.id === followUp.assignedToId) && (
                    <option value={followUp.assignedTo.id}>
                      {followUp.assignedTo.name} ({ROLE_LABELS[followUp.assignedTo.role]})
                    </option>
                  )}
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({ROLE_LABELS[u.role]})
                    </option>
                  ))}
                </Select>
                <p className="mt-2 text-[13px] text-muted">
                  {!canAssignNow
                    ? 'Closed follow-ups cannot be reassigned.'
                    : assignBusy
                      ? 'Saving…'
                      : 'The assignee sees this follow-up, can change its status and update the next action.'}
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm text-ink-soft">
                {followUp.assignedTo ? followUp.assignedTo.name : <span className="text-muted">Unassigned</span>}
              </p>
            )}
          </section>

          <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-lg">Next action</h2>
            {canEditNextAction ? (
              <>
                <label htmlFor="next-action" className="sr-only">
                  Next action
                </label>
                <textarea
                  id="next-action"
                  rows={2}
                  value={nextAction}
                  onChange={(e) => setNextAction(e.target.value)}
                  placeholder="What should happen next?"
                  className="input-base mt-3 resize-y"
                  disabled={notesBusy}
                />
                <div className="mt-3 flex justify-end">
                  <Button
                    size="sm"
                    loading={notesBusy}
                    disabled={nextAction === (followUp.nextAction ?? '')}
                    onClick={() => void handleSaveNextAction()}
                  >
                    Save next action
                  </Button>
                </div>
              </>
            ) : (
              <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">
                {followUp.nextAction ?? <span className="text-muted">No next action set.</span>}
              </p>
            )}
          </section>
        </div>
      </div>

      {canManage && (
        <FollowUpFormModal
          open={formOpen}
          followUp={followUp}
          users={users}
          canAssign={canAssign}
          onClose={() => setFormOpen(false)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}
