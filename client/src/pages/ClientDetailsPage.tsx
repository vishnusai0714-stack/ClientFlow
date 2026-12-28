import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Globe,
  Inbox,
  MessagesSquare,
  Pencil,
  Plus,
  UserRound,
  Users,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, apiPage, getErrorMessage } from '../lib/api';
import { formatDate, formatDateTime } from '../lib/format';
import {
  ROLE_LABELS,
  type AssignableUser,
  type Client,
  type ClientAssignment,
  type ClientDetail,
  type Communication,
  type FollowUp,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Spinner } from '../components/ui/Spinner';
import { ClientStatusBadge, EnquiryStatusBadge } from '../components/statusBadges';
import { ClientFormModal } from '../components/clients/ClientFormModal';
import { AssignmentsModal } from '../components/clients/AssignmentsModal';
import { FollowUpList } from '../components/follow-ups/FollowUpList';
import { FollowUpFormModal } from '../components/follow-ups/FollowUpFormModal';
import { CommunicationList } from '../components/communications/CommunicationList';
import { CommunicationFormModal } from '../components/communications/CommunicationFormModal';
import { DocumentSection } from '../components/documents/DocumentSection';
import { Modal } from '../components/ui/Modal';

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] font-medium uppercase tracking-[0.1em] text-muted">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{children}</dd>
    </div>
  );
}

export function ClientDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { user, can } = useAuth();
  const location = useLocation();
  const canManage = can('clients:manage');
  const canArchive = can('clients:archive');
  const canRestore = can('clients:restore');
  const canAssignClients = can('clients:assign');
  const canReadFollowUps = can('follow-ups:read');
  const canManageFollowUps = can('follow-ups:manage');
  const canAssignFollowUps = can('follow-ups:assign');
  const canReadCommunications = can('communications:read');
  const canManageCommunications = can('communications:manage');

  const [client, setClient] = useState<ClientDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    () => (location.state as { notice?: string } | null)?.notice ?? null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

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
  const [assignOpen, setAssignOpen] = useState(false);
  const [users, setUsers] = useState<AssignableUser[]>([]);

  const loadClient = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await api<{ client: ClientDetail }>(`/api/clients/${id}`);
      setClient(result.client);
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadClient();
  }, [loadClient]);

  const loadFollowUps = useCallback(async () => {
    if (!id) return;
    setFollowUpsLoading(true);
    setFollowUpsError(null);
    try {
      const result = await apiPage<FollowUp>(
        `/api/follow-ups?clientId=${id}&pageSize=100&sortBy=scheduledAt&sortOrder=asc`,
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
        `/api/communications?clientId=${id}&pageSize=50&sortBy=communicatedAt&sortOrder=desc`,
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

  useEffect(() => {
    if (!canAssignFollowUps) return;
    api<{ users: AssignableUser[] }>('/api/users/assignable')
      .then((result) => setUsers(result.users))
      .catch(() => {
        // The assignee list is optional.
      });
  }, [canAssignFollowUps]);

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

  const handleAssignmentsSaved = (assignments: ClientAssignment[]) => {
    setAssignOpen(false);
    setClient((prev) => (prev ? { ...prev, assignments } : prev));
    setNotice('Client assignments updated.');
  };

  const handleSaved = (saved: Client, created: boolean) => {
    setFormOpen(false);
    setNotice(created ? `${saved.companyName} was created.` : `${saved.companyName} was updated.`);
    void loadClient();
  };

  const handleArchive = async () => {
    if (!client) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await api(`/api/clients/${client.id}/archive`, { method: 'PATCH' });
      setConfirmArchive(false);
      setNotice(`${client.companyName} was archived.`);
      await loadClient();
    } catch (err) {
      setConfirmArchive(false);
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    if (!client) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await api(`/api/clients/${client.id}/restore`, { method: 'PATCH' });
      setNotice(`${client.companyName} was restored and is active again.`);
      await loadClient();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !client) {
    return (
      <div className="flex items-center justify-center gap-2.5 py-20 text-sm text-muted" role="status">
        <Spinner className="h-4 w-4 text-brand" />
        Loading client…
      </div>
    );
  }

  if (loadError || !client) {
    return (
      <div className="space-y-4">
        <Link to="/clients" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to clients
        </Link>
        <Alert tone="error">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{loadError ?? 'Client not found.'}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadClient()}>
              Try again
            </Button>
          </div>
        </Alert>
      </div>
    );
  }

  const isArchived = client.status === 'ARCHIVED';
  const openFollowUps = followUps.filter((f) => f.status === 'PENDING' || f.status === 'IN_PROGRESS');
  const closedFollowUps = followUps.filter((f) => f.status === 'COMPLETED' || f.status === 'CANCELLED');
  const canCompleteFollowUp = (f: FollowUp) =>
    canManageFollowUps || (!!user && f.assignedToId === user.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/clients"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to clients
        </Link>
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}
      {isArchived && (
        <Alert tone="info">
          This client is archived. {canRestore ? 'Restore it to make it active again.' : 'An administrator can restore it.'}
        </Alert>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-3xl">{client.companyName}</h1>
            <ClientStatusBadge status={client.status} />
          </div>
          <p className="mt-2 text-[15px] text-muted">
            {client.industry ? `${client.industry}` : 'Client'}
            {client.location ? ` · ${client.location}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <Button variant="secondary" onClick={() => setFormOpen(true)}>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit client
            </Button>
          )}
          {!isArchived && canArchive && (
            <Button variant="ghost" onClick={() => setConfirmArchive(true)}>
              <Archive className="h-4 w-4" aria-hidden="true" />
              Archive
            </Button>
          )}
          {isArchived && canRestore && (
            <Button loading={busy} onClick={() => void handleRestore()}>
              <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
              Restore client
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="rounded-lg border border-line bg-surface lg:col-span-2">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="font-display text-lg">Client information</h2>
          </div>
          <dl className="grid gap-x-8 gap-y-5 px-5 py-5 sm:grid-cols-2 sm:px-6">
            <DetailRow label="Primary contact">{client.contactName}</DetailRow>
            <DetailRow label="Email address">
              <a href={`mailto:${client.email}`} className="text-brand hover:underline">
                {client.email}
              </a>
            </DetailRow>
            <DetailRow label="Phone number">
              <a href={`tel:${client.phone}`} className="text-brand hover:underline">
                {client.phone}
              </a>
            </DetailRow>
            <DetailRow label="Website">
              {client.website ? (
                <a
                  href={client.website}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1.5 text-brand hover:underline"
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  {client.website.replace(/^https?:\/\//, '')}
                </a>
              ) : (
                <span className="text-muted">Not provided</span>
              )}
            </DetailRow>
            <DetailRow label="Industry">
              {client.industry ?? <span className="text-muted">Not set</span>}
            </DetailRow>
            <DetailRow label="Company location">
              {client.location ?? <span className="text-muted">Not set</span>}
            </DetailRow>
            <div className="sm:col-span-2">
              <DetailRow label="Address">
                {client.address ?? <span className="text-muted">Not set</span>}
              </DetailRow>
            </div>
            <div className="sm:col-span-2">
              <DetailRow label="Service requirements">
                {client.serviceRequirements ? (
                  <span className="whitespace-pre-line">{client.serviceRequirements}</span>
                ) : (
                  <span className="text-muted">Not set</span>
                )}
              </DetailRow>
            </div>
            <div className="sm:col-span-2">
              <DetailRow label="Internal description or notes">
                {client.description ? (
                  <span className="whitespace-pre-line">{client.description}</span>
                ) : (
                  <span className="text-muted">No notes yet.</span>
                )}
              </DetailRow>
            </div>
          </dl>
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line px-5 py-3.5 text-[13px] text-muted sm:px-6">
            <span>Created {formatDateTime(client.createdAt)}</span>
            <span>Updated {formatDateTime(client.updatedAt)}</span>
            {client.archivedAt && <span>Archived {formatDateTime(client.archivedAt)}</span>}
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-lg">Source enquiry</h2>
            {client.convertedEnquiry ? (
              <div className="mt-4">
                <div className="flex items-center gap-2 text-[13px] text-muted">
                  <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
                  Converted on {client.convertedEnquiry.convertedAt ? formatDate(client.convertedEnquiry.convertedAt) : '—'}
                </div>
                <Link
                  to={`/enquiries/${client.convertedEnquiry.id}`}
                  className="mt-2 flex items-start justify-between gap-3 rounded-md border border-line bg-canvas/40 px-3.5 py-3 hover:border-line-strong hover:bg-surface-muted/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{client.convertedEnquiry.title}</p>
                    <p className="mt-0.5 text-[13px] text-muted">
                      Received {formatDate(client.convertedEnquiry.receivedAt)}
                    </p>
                  </div>
                  <EnquiryStatusBadge status={client.convertedEnquiry.status} />
                </Link>
                <Link
                  to={`/enquiries/${client.convertedEnquiry.id}`}
                  className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
                >
                  Open enquiry
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">
                This client was added directly, not created from an enquiry.
              </p>
            )}
          </section>

          <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <UserRound className="h-4 w-4 text-ink-soft" aria-hidden="true" />
              <h2 className="font-display text-lg">Assigned team</h2>
            </div>
            {client.assignments.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                {canAssignClients
                  ? 'No one is assigned to this client yet. Assign an employee so they can work with it.'
                  : 'No team members are listed for this client.'}
              </p>
            ) : (
              <ul className="mt-3 space-y-1.5">
                {client.assignments.map((assignment) => (
                  <li key={assignment.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate font-medium text-ink">{assignment.user.name}</span>
                    <span className="shrink-0 text-[13px] text-muted">
                      {ROLE_LABELS[assignment.user.role]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {canAssignClients && (
              <>
                <Button variant="secondary" size="sm" className="mt-4" onClick={() => setAssignOpen(true)}>
                  <Users className="h-4 w-4" aria-hidden="true" />
                  Manage assignments
                </Button>
                <p className="mt-2 text-[13px] text-muted">
                  Employees see only the clients assigned to them.
                </p>
              </>
            )}
          </section>

          <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-lg">Keep it current</h2>
            <p className="mt-2 text-sm text-muted">
              {canManage
                ? 'Edit the client when contact details, requirements or status change.'
                : 'An administrator or manager can update these details when something changes.'}
            </p>
            {canManage && (
              <Button variant="secondary" className="mt-4" onClick={() => setFormOpen(true)}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit client
              </Button>
            )}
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
                Upcoming follow-ups and closed items for this client.
              </p>
            </div>
            <Button size="sm" onClick={() => setFollowUpFormOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New follow-up
            </Button>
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
                emptyText="No open follow-ups for this client."
                onComplete={(f) => void handleCompleteFollowUp(f)}
                canComplete={canCompleteFollowUp}
                completingId={completingFollowUpId}
              />
              {closedFollowUps.length > 0 && (
                <>
                  <div className="border-y border-line bg-canvas/40 px-5 py-2.5 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted sm:px-6">
                    Completed and cancelled ({closedFollowUps.length})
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
                Recent interactions and records from the linked enquiry.
              </p>
            </div>
            <Button size="sm" onClick={() => { setEditingComm(null); setCommFormOpen(true); }}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Log communication
            </Button>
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
              emptyText="No communication records for this client yet."
              fromEnquiryTag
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
        clientId={client.id}
        title="Documents"
        description="Contracts, proposals and files linked to this client."
      />

      <ClientFormModal
        open={formOpen}
        client={client}
        onClose={() => setFormOpen(false)}
        onSaved={handleSaved}
      />

      {canReadFollowUps && (
        <FollowUpFormModal
          open={followUpFormOpen}
          followUp={null}
          fixedClient={{ id: client.id, companyName: client.companyName }}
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
          fixedClient={{ id: client.id, companyName: client.companyName }}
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

      {canAssignClients && (
        <AssignmentsModal
          open={assignOpen}
          clientId={client.id}
          clientName={client.companyName}
          current={client.assignments}
          onClose={() => setAssignOpen(false)}
          onSaved={handleAssignmentsSaved}
        />
      )}

      <Modal
        open={confirmArchive}
        onClose={() => setConfirmArchive(false)}
        title="Archive this client?"
        maxWidth="max-w-md"
      >
        <p className="text-sm text-ink-soft">
          <span className="font-medium text-ink">{client.companyName}</span> will move out of the
          main client directory. The record is kept, and an administrator can restore it later.
        </p>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button variant="secondary" onClick={() => setConfirmArchive(false)}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void handleArchive()}>
            Archive client
          </Button>
        </div>
      </Modal>
    </div>
  );
}
