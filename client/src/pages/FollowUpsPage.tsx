import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  Eye,
  Pencil,
  Plus,
  Search,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, apiPage, getErrorMessage } from '../lib/api';
import { formatDate, formatTime } from '../lib/format';
import {
  FOLLOW_UP_PRIORITIES,
  FOLLOW_UP_PRIORITY_LABELS,
  FOLLOW_UP_STATUS_LABELS,
  type AssignableUser,
  type FollowUp,
  type FollowUpPriority,
  type FollowUpStatus,
  type FollowUpSummary,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Input';
import { Spinner } from '../components/ui/Spinner';
import {
  FollowUpDueBadge,
  FollowUpPriorityBadge,
  FollowUpStatusBadge,
} from '../components/statusBadges';
import { FollowUpFormModal } from '../components/follow-ups/FollowUpFormModal';

const PAGE_SIZE = 10;
type Scope = 'all' | 'today' | 'upcoming' | 'overdue' | 'completed';

export function FollowUpsPage() {
  const { user, can } = useAuth();
  const canManage = can('follow-ups:manage');
  const canAssign = can('follow-ups:assign');

  const [summary, setSummary] = useState<FollowUpSummary | null>(null);
  const [items, setItems] = useState<FollowUp[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [searchParams] = useSearchParams();
  const [scope, setScope] = useState<Scope>(() => {
    const value = searchParams.get('scope');
    return value === 'today' || value === 'upcoming' || value === 'overdue' || value === 'completed'
      ? value
      : 'all';
  });
  const [statusFilter, setStatusFilter] = useState<'' | FollowUpStatus>('');
  const [priorityFilter, setPriorityFilter] = useState<'' | FollowUpPriority>('');
  const [assigneeFilter, setAssigneeFilter] = useState(() =>
    searchParams.get('assignedToId') === 'me' ? 'me' : '',
  );
  const [sort, setSort] = useState('scheduledAt:asc');
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FollowUp | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!canAssign) return;
    api<{ users: AssignableUser[] }>('/api/users/assignable')
      .then((result) => setUsers(result.users))
      .catch(() => {
        // The assignee filter is optional.
      });
  }, [canAssign]);

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await api<FollowUpSummary>('/api/follow-ups/summary'));
    } catch {
      // The summary cards stay hidden when the API is unavailable.
    }
  }, []);

  const loadFollowUps = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(PAGE_SIZE));
    params.set('scope', scope);
    const [sortBy, sortOrder] = sort.split(':') as [string, 'asc' | 'desc'];
    params.set('sortBy', sortBy);
    params.set('sortOrder', sortOrder);
    if (search) params.set('search', search);
    if (statusFilter) params.set('status', statusFilter);
    if (priorityFilter) params.set('priority', priorityFilter);
    if (assigneeFilter) params.set('assignedToId', assigneeFilter);

    try {
      const result = await apiPage<FollowUp>(`/api/follow-ups?${params.toString()}`);
      setItems(result.items);
      setTotal(result.meta.total);
      setTotalPages(Math.max(1, result.meta.totalPages));
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, scope, sort, search, statusFilter, priorityFilter, assigneeFilter]);

  useEffect(() => {
    void loadFollowUps();
  }, [loadFollowUps]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleSaved = (saved: FollowUp, created: boolean) => {
    setFormOpen(false);
    setEditing(null);
    setNotice(created ? `Follow-up "${saved.title}" was created.` : `Follow-up "${saved.title}" was updated.`);
    void loadFollowUps();
    void loadSummary();
  };

  const canComplete = (f: FollowUp) =>
    (f.status === 'PENDING' || f.status === 'IN_PROGRESS') &&
    (canManage || f.assignedToId === user?.id);

  const handleComplete = async (f: FollowUp) => {
    setCompletingId(f.id);
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/follow-ups/${f.id}/status`, { method: 'PATCH', body: { status: 'COMPLETED' } });
      setNotice(`Follow-up "${f.title}" was marked as completed.`);
      await Promise.all([loadFollowUps(), loadSummary()]);
    } catch (err) {
      setRowError(getErrorMessage(err));
    } finally {
      setCompletingId(null);
    }
  };

  const applyScopeCard = (nextScope: Scope, nextAssignee?: string) => {
    setScope(nextScope);
    setPage(1);
    if (nextAssignee !== undefined) setAssigneeFilter(nextAssignee);
    if (nextScope === 'completed' && statusFilter && statusFilter !== 'COMPLETED') setStatusFilter('');
  };

  const hasFilters =
    search !== '' ||
    scope !== 'all' ||
    statusFilter !== '' ||
    priorityFilter !== '' ||
    assigneeFilter !== '';

  const cards = summary
    ? [
        {
          key: 'today',
          label: 'Due today',
          value: summary.dueToday,
          hint: 'Open, scheduled for today',
          icon: <CalendarDays className="h-4 w-4" aria-hidden="true" />,
          active: scope === 'today',
          onClick: () => applyScopeCard('today'),
        },
        {
          key: 'overdue',
          label: 'Overdue',
          value: summary.overdue,
          hint: 'Open and past the scheduled time',
          icon: <AlertTriangle className="h-4 w-4" aria-hidden="true" />,
          active: scope === 'overdue',
          onClick: () => applyScopeCard('overdue'),
        },
        {
          key: 'upcoming',
          label: 'Upcoming',
          value: summary.upcoming,
          hint: 'Open, scheduled after today',
          icon: <CalendarClock className="h-4 w-4" aria-hidden="true" />,
          active: scope === 'upcoming',
          onClick: () => applyScopeCard('upcoming'),
        },
        {
          key: 'completed',
          label: 'Completed',
          value: summary.completed,
          hint: 'Follow-ups marked complete',
          icon: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
          active: scope === 'completed',
          onClick: () => applyScopeCard('completed'),
        },
        {
          key: 'mine',
          label: 'Assigned to me',
          value: summary.assignedToMe,
          hint: 'Open follow-ups assigned to you',
          icon: <UserRound className="h-4 w-4" aria-hidden="true" />,
          active: assigneeFilter === 'me' && scope === 'all',
          onClick: () => applyScopeCard('all', 'me'),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Reminders</p>
          <h1 className="mt-1 font-display text-3xl">Follow-ups</h1>
          <p className="mt-2 max-w-xl text-[15px] text-muted">
            Scheduled calls, proposals and check-ins. Overdue follow-ups keep their status and are
            flagged for attention.
          </p>
        </div>
        {canManage && (
          <Button
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New follow-up
          </Button>
        )}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {rowError && <Alert tone="error">{rowError}</Alert>}

      {summary && (
        <section aria-label="Follow-up summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {cards.map((card) => (
            <button
              key={card.key}
              type="button"
              onClick={card.onClick}
              aria-pressed={card.active}
              className={`rounded-lg border p-4 text-left transition-colors ${
                card.active
                  ? 'border-brand bg-brand-soft/60'
                  : 'border-line bg-surface hover:border-line-strong hover:bg-surface-muted/40'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[12px] font-medium uppercase tracking-[0.1em] text-muted">
                  {card.label}
                </p>
                <span className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface-muted text-ink-soft">
                  {card.icon}
                </span>
              </div>
              <p className="mt-2.5 font-display text-2xl leading-none">{card.value}</p>
              <p className="mt-2 text-[12px] text-muted">{card.hint}</p>
            </button>
          ))}
        </section>
      )}

      <section className="rounded-lg border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-4 xl:flex-row xl:items-center xl:justify-between xl:px-5">
          <div className="relative w-full xl:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search title, client, enquiry"
              aria-label="Search follow-ups"
              className="input-base pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center">
            <Select
              aria-label="Filter by period"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as Scope);
                setPage(1);
              }}
              className="sm:w-36"
            >
              <option value="all">All periods</option>
              <option value="today">Today</option>
              <option value="upcoming">Upcoming</option>
              <option value="overdue">Overdue</option>
              <option value="completed">Completed</option>
            </Select>
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | FollowUpStatus);
                setPage(1);
              }}
              className="sm:w-36"
            >
              <option value="">All statuses</option>
              {(Object.keys(FOLLOW_UP_STATUS_LABELS) as FollowUpStatus[]).map((s) => (
                <option key={s} value={s}>
                  {FOLLOW_UP_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as '' | FollowUpPriority);
                setPage(1);
              }}
              className="sm:w-32"
            >
              <option value="">All priorities</option>
              {FOLLOW_UP_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {FOLLOW_UP_PRIORITY_LABELS[p]}
                </option>
              ))}
            </Select>
            {canAssign && (
              <Select
                aria-label="Filter by assignee"
                value={assigneeFilter}
                onChange={(e) => {
                  setAssigneeFilter(e.target.value);
                  setPage(1);
                }}
                className="sm:w-40"
              >
                <option value="">All assignees</option>
                <option value="me">Assigned to me</option>
                <option value="unassigned">Unassigned</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            )}
            <Select
              aria-label="Sort follow-ups"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="sm:w-48"
            >
              <option value="scheduledAt:asc">Due: soonest first</option>
              <option value="scheduledAt:desc">Due: latest first</option>
              <option value="priority:desc">Priority: high to low</option>
              <option value="createdAt:desc">Newest created</option>
            </Select>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-14 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading follow-ups…
          </div>
        ) : loadError ? (
          <div className="px-5 py-6">
            <Alert tone="error">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span>{loadError}</span>
                <Button size="sm" variant="secondary" onClick={() => void loadFollowUps()}>
                  Try again
                </Button>
              </div>
            </Alert>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" aria-hidden="true" />}
            title={hasFilters ? 'No follow-ups match these filters' : 'No follow-ups yet'}
            description={
              hasFilters
                ? 'Try a different period, status, priority or search, or clear the filters.'
                : canManage
                  ? 'Schedule the first follow-up so nothing slips through.'
                  : 'Follow-ups assigned to you or linked to your clients will show here.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchInput('');
                    setScope('all');
                    setStatusFilter('');
                    setPriorityFilter('');
                    setAssigneeFilter('');
                  }}
                >
                  Clear filters
                </Button>
              ) : canManage ? (
                <Button
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New follow-up
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-[0.1em] text-muted">
                  <th scope="col" className="px-5 py-3 font-semibold">Follow-up</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Priority</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Scheduled</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Assigned to</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className={loading ? 'opacity-60 transition-opacity' : ''}>
                {items.map((f) => (
                  <tr key={f.id} className="border-b border-line last:border-b-0 hover:bg-canvas/60">
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/follow-ups/${f.id}`}
                        className="font-medium text-ink hover:text-brand hover:underline"
                      >
                        {f.title}
                      </Link>
                      <p className="text-[13px] text-muted">
                        {f.client ? (
                          <Link to={`/clients/${f.client.id}`} className="hover:text-brand hover:underline">
                            {f.client.companyName}
                          </Link>
                        ) : f.enquiry ? (
                          <Link to={`/enquiries/${f.enquiry.id}`} className="hover:text-brand hover:underline">
                            {f.enquiry.title}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </p>
                    </td>
                    <td className="px-3 py-3.5">
                      <FollowUpPriorityBadge priority={f.priority} />
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <FollowUpStatusBadge status={f.status} />
                        <FollowUpDueBadge followUp={f} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-[13px] text-ink-soft">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                        {formatDate(f.scheduledAt)} · {formatTime(f.scheduledAt)}
                      </span>
                    </td>
                    <td className="px-3 py-3.5 text-[13px] text-ink-soft">
                      {f.assignedTo ? f.assignedTo.name : <span className="text-muted">Unassigned</span>}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          to={`/follow-ups/${f.id}`}
                          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-ink-soft hover:bg-surface-muted"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          View
                        </Link>
                        {canManage && (f.status === 'PENDING' || f.status === 'IN_PROGRESS') && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditing(f);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                        )}
                        {canComplete(f) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={completingId === f.id}
                            onClick={() => void handleComplete(f)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Complete
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !loadError && items.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-[13px] text-muted">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="px-1">
                  Page {page} of {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        )}
      </section>

      <FollowUpFormModal
        open={formOpen}
        followUp={editing}
        users={users}
        canAssign={canAssign}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />
    </div>
  );
}
