import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  CalendarClock,
  Inbox,
  MessagesSquare,
  Pencil,
  Plus,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, apiPage, getErrorMessage } from '../lib/api';
import { formatCurrency, formatDate, formatDateTime } from '../lib/format';
import {
  CONVERTIBLE_ENQUIRY_STATUSES,
  ENQUIRY_NEXT_STATUSES,
  ENQUIRY_SOURCE_LABELS,
  ENQUIRY_STATUS_LABELS,
  ROLE_LABELS,
  type AssignableUser,
  type Client,
  type Communication,
  type Enquiry,
  type EnquiryStatus,
  type FollowUp,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Select } from '../components/ui/Input';
import { Spinner } from '../components/ui/Spinner';
import { EnquiryStatusBadge } from '../components/statusBadges';
import { EnquiryFormModal } from '../components/enquiries/EnquiryFormModal';
import { ConvertEnquiryModal } from '../components/enquiries/ConvertEnquiryModal';
import { FollowUpList } from '../components/follow-ups/FollowUpList';
import { FollowUpFormModal } from '../components/follow-ups/FollowUpFormModal';
import { CommunicationList } from '../components/communications/CommunicationList';
import { CommunicationFormModal } from '../components/communications/CommunicationFormModal';
import { DocumentSection } from '../components/documents/DocumentSection';

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] font-medium uppercase tracking-[0.1em] text-muted">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{children}</dd>
    </div>
  );
}

export function EnquiryDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const canManage = can('enquiries:manage');
  const canAssign = can('enquiries:assign');
  const canConvert = can('enquiries:convert');
  const canArchive = can('enquiries:archive');
  const canRestore = can('enquiries:restore');
  const canReadFollowUps = can('follow-ups:read');
  const canManageFollowUps = can('follow-ups:manage');
  const canAssignFollowUps = can('follow-ups:assign');
  const canReadCommunications = can('communications:read');
  const canManageCommunications = can('communications:manage');

  const [enquiry, setEnquiry] = useState<Enquiry | null>(null);
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState<string | null>(null);
  const [assignBusy, setAssignBusy] = useState(false);
  const [notesBusy, setNotesBusy] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [followUpsLoading, setFollowUpsLoading] = useState(true);
  const [followUpsError, setFollowUpsError] = useState<string | null>(null);
  const [followUpFormOpen, setFollowUpFormOpen] = useState(false);
  const [completingFollowUpId, setCompletingFollowUpId] = useState<string | null>(null);
  const [communications, setCommunications] = useState<Communication[]>([]);
  const [commsLoading, setCommsLoading] = useState(true);
  const [commsError, setCommsError] = useState<string | null>(null);
  const [commFormOpen, setCommFormOpen] = useState(false);
  const [editingComm, setEditingComm] = useState<Communication | null>(null);

  const loadEnquiry = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await api<{ enquiry: Enquiry }>(`/api/enquiries/${id}`);
      setEnquiry(result.enquiry);
      setNotes(result.enquiry.internalNotes ?? '');
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadEnquiry();
  }, [loadEnquiry]);

  useEffect(() => {
    if (!canAssign) return;
    api<{ users: AssignableUser[] }>('/api/users/assignable')
      .then((result) => setUsers(result.users))
      .catch(() => {
        // The assignee list is optional for viewing.
      });
  }, [canAssign]);

  const loadFollowUps = useCallback(async () => {
    if (!id) return;
    setFollowUpsLoading(true);
    setFollowUpsError(null);
    try {
      const result = await apiPage<FollowUp>(
        `/api/follow-ups?enquiryId=${id}&pageSize=100&sortBy=scheduledAt&sortOrder=asc`,
      );
      setFollowUps(result.items);
    } catch (err) {
      setFollowUpsError(getErrorMessage(err));
    } finally {
      setFollowUpsLoading(false);
    }
  }, [id]);

  const loadCommunications = useCallback(async () => {
    if (!id) return;
    setCommsLoading(true);
    setCommsError(null);
    try {
      const result = await apiPage<Communication>(
        `/api/communications?enquiryId=${id}&pageSize=50&sortBy=communicatedAt&sortOrder=desc`,
      );
      setCommunications(result.items);
    } catch (err) {
      setCommsError(getErrorMessage(err));
    } finally {
      setCommsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadFollowUps();
    void loadCommunications();
  }, [loadFollowUps, loadCommunications]);

  const handleCompleteFollowUp = async (followUp: FollowUp) => {
    setCompletingFollowUpId(followUp.id);
    setActionError(null);
    setNotice(null);
    try {
      await api(`/api/follow-ups/${followUp.id}/status`, {
        method: 'PATCH',
        body: { status: 'COMPLETED' },
      });
      setNotice(`Follow-up "${followUp.title}" was marked as completed.`);
      await loadFollowUps();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setCompletingFollowUpId(null);
    }
  };

  const applyEnquiry = (updated: Enquiry) => {
    setEnquiry(updated);
  };

  const isAssignedToMe = !!enquiry && !!user && enquiry.assignedToId === user.id;
  const isArchived = !!enquiry?.archivedAt;

  const handleSaved = (saved: Enquiry) => {
    setFormOpen(false);
    applyEnquiry(saved);
    setNotes(saved.internalNotes ?? '');
    setNotice('Enquiry updated.');
  };

  const handleAssign = async (value: string) => {
    if (!enquiry) return;
    setAssignBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await api<{ enquiry: Enquiry }>(`/api/enquiries/${enquiry.id}`, {
        method: 'PATCH',
        body: { assignedToId: value === '' ? null : value },
      });
      applyEnquiry(result.enquiry);
      setNotice(
        result.enquiry.assignedTo
          ? `Enquiry assigned to ${result.enquiry.assignedTo.name}.`
          : 'Enquiry is unassigned.',
      );
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setAssignBusy(false);
    }
  };

  const handleStatus = async (status: EnquiryStatus) => {
    if (!enquiry) return;
    setStatusBusy(status);
    setActionError(null);
    setNotice(null);
    try {
      const result = await api<{ enquiry: Enquiry }>(`/api/enquiries/${enquiry.id}/status`, {
        method: 'PATCH',
        body: { status },
      });
      applyEnquiry(result.enquiry);
      setNotice(`Status changed to ${ENQUIRY_STATUS_LABELS[status]}.`);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setStatusBusy(null);
    }
  };

  const handleSaveNotes = async () => {
    if (!enquiry) return;
    setNotesBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await api<{ enquiry: Enquiry }>(`/api/enquiries/${enquiry.id}`, {
        method: 'PATCH',
        body: { internalNotes: notes.trim() === '' ? null : notes.trim() },
      });
      applyEnquiry(result.enquiry);
      setNotes(result.enquiry.internalNotes ?? '');
      setNotice('Internal notes saved.');
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setNotesBusy(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!enquiry) return;
    setArchiveBusy(true);
    setActionError(null);
    setNotice(null);
    const archive = enquiry.archivedAt === null;
    try {
      const result = await api<{ enquiry: Enquiry }>(
        `/api/enquiries/${enquiry.id}/${archive ? 'archive' : 'restore'}`,
        { method: 'PATCH' },
      );
      applyEnquiry(result.enquiry);
      setNotice(archive ? 'Enquiry archived.' : 'Enquiry restored.');
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setArchiveBusy(false);
    }
  };

  const handleConverted = (client: Client, updated: Enquiry) => {
    setConvertOpen(false);
    applyEnquiry(updated);
    navigate(`/clients/${client.id}`, {
      state: { notice: `Enquiry "${updated.title}" was converted. Review the new client record.` },
    });
  };

  if (loading && !enquiry) {
    return (
      <div className="flex items-center justify-center gap-2.5 py-20 text-sm text-muted" role="status">
        <Spinner className="h-4 w-4 text-brand" />
        Loading enquiry…
      </div>
    );
  }

  if (loadError || !enquiry) {
    return (
      <div className="space-y-4">
        <Link to="/enquiries" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to enquiries
        </Link>
        <Alert tone="error">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{loadError ?? 'Enquiry not found.'}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadEnquiry()}>
              Try again
            </Button>
          </div>
        </Alert>
      </div>
    );
  }

  const nextStatuses = ENQUIRY_NEXT_STATUSES[enquiry.status];
  const canChangeStatus = !isArchived && nextStatuses.length > 0 && (canManage || isAssignedToMe);
  const canEditNotes = !isArchived && (canManage || isAssignedToMe);
  const canConvertNow =
    canConvert && !isArchived && CONVERTIBLE_ENQUIRY_STATUSES.includes(enquiry.status);
  const openFollowUps = followUps.filter((f) => f.status === 'PENDING' || f.status === 'IN_PROGRESS');
  const closedFollowUps = followUps.filter((f) => f.status === 'COMPLETED' || f.status === 'CANCELLED');
  const canCreateFollowUp = canManageFollowUps || isAssignedToMe;
  const canCreateCommunication = canManageCommunications || isAssignedToMe;
  const canCompleteFollowUp = (f: FollowUp) =>
    canManageFollowUps || (!!user && f.assignedToId === user.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/enquiries"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to enquiries
        </Link>
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}
      {isArchived && (
        <Alert tone="info">
          This enquiry is archived. {canRestore ? 'Restore it to change its status or details.' : 'An administrator can restore it.'}
        </Alert>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-3xl">{enquiry.title}</h1>
            <EnquiryStatusBadge status={enquiry.status} />
            {isArchived && <Badge tone="neutral">Archived</Badge>}
          </div>
          <p className="mt-2 text-[15px] text-muted">
            {enquiry.companyName} · {enquiry.contactName} · Received {formatDate(enquiry.receivedAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && !isArchived && (
            <Button variant="secondary" onClick={() => setFormOpen(true)}>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit enquiry
            </Button>
          )}
          {canConvertNow && (
            <Button onClick={() => setConvertOpen(true)}>
              <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
              Convert to client
            </Button>
          )}
          {canArchive && !isArchived && (
            <Button variant="ghost" loading={archiveBusy} onClick={() => void handleArchiveToggle()}>
              <Archive className="h-4 w-4" aria-hidden="true" />
              Archive
            </Button>
          )}
          {canRestore && isArchived && (
            <Button variant="secondary" loading={archiveBusy} onClick={() => void handleArchiveToggle()}>
              <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
              Restore
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="rounded-lg border border-line bg-surface">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="font-display text-lg">Enquiry information</h2>
            </div>
            <dl className="grid gap-x-8 gap-y-5 px-5 py-5 sm:grid-cols-2 sm:px-6">
              <DetailRow label="Company">{enquiry.companyName}</DetailRow>
              <DetailRow label="Contact person">{enquiry.contactName}</DetailRow>
              <DetailRow label="Email">
                <a href={`mailto:${enquiry.email}`} className="text-brand hover:underline">
                  {enquiry.email}
                </a>
              </DetailRow>
              <DetailRow label="Phone">
                <a href={`tel:${enquiry.phone}`} className="text-brand hover:underline">
                  {enquiry.phone}
                </a>
              </DetailRow>
              <DetailRow label="Requested service">{enquiry.requestedService}</DetailRow>
              <DetailRow label="Enquiry source">{ENQUIRY_SOURCE_LABELS[enquiry.source]}</DetailRow>
              <DetailRow label="Estimated budget">
                {enquiry.estimatedBudget !== null ? (
                  formatCurrency(enquiry.estimatedBudget)
                ) : (
                  <span className="text-muted">Not provided</span>
                )}
              </DetailRow>
              <DetailRow label="Expected timeline">
                {enquiry.expectedTimeline ?? <span className="text-muted">Not provided</span>}
              </DetailRow>
              <div className="sm:col-span-2">
                <DetailRow label="Enquiry description">
                  <span className="whitespace-pre-line">{enquiry.description}</span>
                </DetailRow>
              </div>
            </dl>
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line px-5 py-3.5 text-[13px] text-muted sm:px-6">
              <span>Received {formatDateTime(enquiry.receivedAt)}</span>
              <span>Created {formatDateTime(enquiry.createdAt)}</span>
              <span>Updated {formatDateTime(enquiry.updatedAt)}</span>
              {enquiry.convertedAt && <span>Converted {formatDateTime(enquiry.convertedAt)}</span>}
            </div>
          </section>

          <section className="rounded-lg border border-line bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="font-display text-lg">Internal notes</h2>
              <span className="text-[13px] text-muted">Visible to the team only</span>
            </div>
            <div className="px-5 py-5 sm:px-6">
              {canEditNotes ? (
                <>
                  <label htmlFor="internal-notes" className="sr-only">
                    Internal notes
                  </label>
                  <textarea
                    id="internal-notes"
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add context for the team: call notes, next steps, preferences..."
                    className="input-base resize-y"
                    disabled={notesBusy}
                  />
                  <div className="mt-3 flex justify-end">
                    <Button
                      size="sm"
                      loading={notesBusy}
                      disabled={notes === (enquiry.internalNotes ?? '')}
                      onClick={() => void handleSaveNotes()}
                    >
                      Save notes
                    </Button>
                  </div>
                </>
              ) : (
                <p className="whitespace-pre-line text-sm text-ink-soft">
                  {enquiry.internalNotes ?? <span className="text-muted">No internal notes yet.</span>}
                </p>
              )}
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg">Status</h2>
              <EnquiryStatusBadge status={enquiry.status} />
            </div>

            {enquiry.status === 'CONVERTED' && enquiry.convertedClient ? (
              <div className="mt-4">
                <p className="text-sm text-muted">
                  This enquiry became a client{enquiry.convertedAt ? ` on ${formatDate(enquiry.convertedAt)}` : ''}.
                </p>
                <Link
                  to={`/clients/${enquiry.convertedClient.id}`}
                  className="mt-3 flex items-center justify-between gap-3 rounded-md border border-line bg-canvas/40 px-3.5 py-3 hover:border-line-strong hover:bg-surface-muted/60"
                >
                  <span className="truncate text-sm font-medium text-ink">
                    {enquiry.convertedClient.companyName}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                </Link>
              </div>
            ) : enquiry.status === 'LOST' ? (
              <p className="mt-3 text-sm text-muted">This enquiry is closed as lost.</p>
            ) : isArchived ? (
              <p className="mt-3 text-sm text-muted">Restore the enquiry to change its status.</p>
            ) : (
              <>
                {canConvertNow && (
                  <div className="mt-4 rounded-md border border-brand/20 bg-brand-soft px-3.5 py-3">
                    <p className="text-sm font-medium text-ink">Ready to become a client</p>
                    <p className="mt-1 text-[13px] text-ink-soft">
                      Review the details, create the client record and keep this enquiry linked to it.
                    </p>
                    <Button className="mt-3 w-full" onClick={() => setConvertOpen(true)}>
                      <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                      Convert to client
                    </Button>
                  </div>
                )}

                {canChangeStatus ? (
                  <div className="mt-4">
                    <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.1em] text-muted">
                      Move to
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {nextStatuses.map((status) => (
                        <Button
                          key={status}
                          size="sm"
                          variant={status === 'LOST' ? 'danger' : 'secondary'}
                          loading={statusBusy === status}
                          disabled={statusBusy !== null && statusBusy !== status}
                          onClick={() => void handleStatus(status)}
                        >
                          {ENQUIRY_STATUS_LABELS[status]}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-muted">
                    {canManage || isAssignedToMe
                      ? 'No further status changes are available.'
                      : 'Only the assigned employee or a manager can change the status.'}
                  </p>
                )}
              </>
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
                  value={enquiry.assignedToId ?? ''}
                  disabled={assignBusy || isArchived}
                  onChange={(e) => void handleAssign(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {enquiry.assignedTo &&
                    !users.some((u) => u.id === enquiry.assignedToId) && (
                      <option value={enquiry.assignedTo.id}>
                        {enquiry.assignedTo.name} ({ROLE_LABELS[enquiry.assignedTo.role]})
                      </option>
                    )}
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({ROLE_LABELS[u.role]})
                    </option>
                  ))}
                </Select>
                <p className="mt-2 text-[13px] text-muted">
                  {isArchived
                    ? 'Restore the enquiry to change the assignee.'
                    : assignBusy
                      ? 'Saving…'
                      : 'The assigned employee can view this enquiry, update its status and add notes.'}
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm text-ink-soft">
                {enquiry.assignedTo ? (
                  <>
                    {enquiry.assignedTo.name}{' '}
                    <span className="text-muted">({ROLE_LABELS[enquiry.assignedTo.role]})</span>
                  </>
                ) : (
                  <span className="text-muted">Unassigned</span>
                )}
              </p>
            )}
          </section>

          <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-ink-soft" aria-hidden="true" />
              <h2 className="font-display text-lg">Next step</h2>
            </div>
            <p className="mt-2 text-sm text-muted">
              {enquiry.status === 'NEW' && 'Contact the prospect, then move the enquiry to Contacted.'}
              {enquiry.status === 'CONTACTED' && 'Once the need is clear, qualify the enquiry.'}
              {enquiry.status === 'QUALIFIED' && 'Send a proposal, or convert the enquiry when the company confirms.'}
              {enquiry.status === 'PROPOSAL_SENT' && 'Follow up on the proposal. Convert it when the deal is confirmed.'}
              {enquiry.status === 'CONVERTED' && 'This enquiry is complete and linked to its client record.'}
              {enquiry.status === 'LOST' && 'This enquiry is closed. Archive it to keep the pipeline clean.'}
            </p>
          </section>
        </div>
      </div>

      {canReadFollowUps && (
        <section className="rounded-lg border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg">
                <CalendarClock className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                Follow-ups
              </h2>
              <p className="mt-0.5 text-[13px] text-muted">
                Upcoming follow-ups and closed items for this enquiry.
              </p>
            </div>
            {canCreateFollowUp && (
              <Button size="sm" onClick={() => setFollowUpFormOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New follow-up
              </Button>
            )}
          </div>
          {followUpsLoading && followUps.length === 0 ? (
            <div className="flex items-center justify-center gap-2.5 px-6 py-10 text-sm text-muted" role="status">
              <Spinner className="h-4 w-4 text-brand" />
              Loading follow-ups…
            </div>
          ) : followUpsError ? (
            <div className="px-5 py-6">
              <Alert tone="error">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span>{followUpsError}</span>
                  <Button size="sm" variant="secondary" onClick={() => void loadFollowUps()}>
                    Try again
                  </Button>
                </div>
              </Alert>
            </div>
          ) : (
            <>
              <div className="border-b border-line bg-canvas/40 px-5 py-2.5 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted sm:px-6">
                Upcoming and open ({openFollowUps.length})
              </div>
              <FollowUpList
                followUps={openFollowUps}
                emptyText="No open follow-ups for this enquiry."
                onComplete={(f) => void handleCompleteFollowUp(f)}
                canComplete={canCompleteFollowUp}
                completingId={completingFollowUpId}
              />
              {closedFollowUps.length > 0 && (
                <>
                  <div className="border-y border-line bg-canvas/40 px-5 py-2.5 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted sm:px-6">
                    Previous follow-ups ({closedFollowUps.length})
                  </div>
                  <FollowUpList followUps={closedFollowUps} emptyText="" compact />
                </>
              )}
            </>
          )}
        </section>
      )}

      {canReadCommunications && (
        <section className="rounded-lg border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg">
                <MessagesSquare className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                Communication history
              </h2>
              <p className="mt-0.5 text-[13px] text-muted">
                Previous interactions for this enquiry. History stays here after conversion and is shown on the linked client.
              </p>
            </div>
            {canCreateCommunication && (
              <Button size="sm" onClick={() => { setEditingComm(null); setCommFormOpen(true); }}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Log communication
              </Button>
            )}
          </div>
          {commsLoading && communications.length === 0 ? (
            <div className="flex items-center justify-center gap-2.5 px-6 py-10 text-sm text-muted" role="status">
              <Spinner className="h-4 w-4 text-brand" />
              Loading communications…
            </div>
          ) : commsError ? (
            <div className="px-5 py-6">
              <Alert tone="error">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span>{commsError}</span>
                  <Button size="sm" variant="secondary" onClick={() => void loadCommunications()}>
                    Try again
                  </Button>
                </div>
              </Alert>
            </div>
          ) : (
            <CommunicationList
              items={communications}
              emptyText="No communication records for this enquiry yet."
              showTarget={false}
              canEdit={(item) => canManageCommunications || item.createdById === user?.id}
              onEdit={(item) => {
                setEditingComm(item);
                setCommFormOpen(true);
              }}
            />
          )}
        </section>
      )}

      <DocumentSection
        enquiryId={enquiry.id}
        title="Documents"
        description="Proposals, requirements and files linked to this enquiry."
      />

      <EnquiryFormModal
        open={formOpen}
        enquiry={enquiry}
        users={users}
        canAssign={canAssign}
        onClose={() => setFormOpen(false)}
        onSaved={handleSaved}
      />

      {canReadFollowUps && (
        <FollowUpFormModal
          open={followUpFormOpen}
          followUp={null}
          fixedEnquiry={{ id: enquiry.id, title: enquiry.title }}
          users={users}
          canAssign={canAssignFollowUps}
          onClose={() => setFollowUpFormOpen(false)}
          onSaved={(saved) => {
            setFollowUpFormOpen(false);
            setNotice(`Follow-up "${saved.title}" was created.`);
            void loadFollowUps();
          }}
        />
      )}

      {canReadCommunications && (
        <CommunicationFormModal
          open={commFormOpen}
          communication={editingComm}
          fixedEnquiry={{ id: enquiry.id, title: enquiry.title }}
          onClose={() => {
            setCommFormOpen(false);
            setEditingComm(null);
          }}
          onSaved={(saved, created) => {
            setCommFormOpen(false);
            setEditingComm(null);
            setNotice(
              created
                ? `Communication "${saved.subject}" was saved.`
                : `Communication "${saved.subject}" was updated.`,
            );
            void loadCommunications();
          }}
        />
      )}

      <ConvertEnquiryModal
        open={convertOpen}
        enquiry={enquiry}
        onClose={() => setConvertOpen(false)}
        onConverted={handleConverted}
      />
    </div>
  );
}
