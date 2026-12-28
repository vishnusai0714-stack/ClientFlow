import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Inbox, Pencil, Plus, Search } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, apiPage, getErrorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import {
  ENQUIRY_SOURCES,
  ENQUIRY_SOURCE_LABELS,
  ENQUIRY_STATUS_LABELS,
  type AssignableUser,
  type Enquiry,
  type EnquirySource,
  type EnquiryStatus,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Input';
import { Spinner } from '../components/ui/Spinner';
import { EnquiryStatusBadge } from '../components/statusBadges';
import { EnquiryFormModal } from '../components/enquiries/EnquiryFormModal';

const PAGE_SIZE = 10;

export function EnquiriesPage() {
  const { can } = useAuth();
  const canManage = can('enquiries:manage');
  const canAssign = can('enquiries:assign');

  const [items, setItems] = useState<Enquiry[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | EnquiryStatus>('');
  const [sourceFilter, setSourceFilter] = useState<'' | EnquirySource>('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingEnquiry, setEditingEnquiry] = useState<Enquiry | null>(null);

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
        // Assignment controls stay empty when the user list cannot load.
      });
  }, [canAssign]);

  const loadEnquiries = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(PAGE_SIZE));
    params.set('sortBy', 'receivedAt');
    params.set('sortOrder', sortOrder);
    if (search) params.set('search', search);
    if (statusFilter) params.set('status', statusFilter);
    if (sourceFilter) params.set('source', sourceFilter);
    if (assigneeFilter) params.set('assignedToId', assigneeFilter);
    if (includeArchived) params.set('includeArchived', 'true');

    try {
      const result = await apiPage<Enquiry>(`/api/enquiries?${params.toString()}`);
      setItems(result.items);
      setTotal(result.meta.total);
      setTotalPages(Math.max(1, result.meta.totalPages));
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, sourceFilter, assigneeFilter, includeArchived, sortOrder]);

  useEffect(() => {
    void loadEnquiries();
  }, [loadEnquiries]);

  const handleSaved = (saved: Enquiry, created: boolean) => {
    setFormOpen(false);
    setEditingEnquiry(null);
    setNotice(created ? `Enquiry "${saved.title}" was created.` : `Enquiry "${saved.title}" was updated.`);
    void loadEnquiries();
  };

  const hasFilters =
    search !== '' || statusFilter !== '' || sourceFilter !== '' || assigneeFilter !== '' || includeArchived;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Pipeline</p>
          <h1 className="mt-1 font-display text-3xl">Enquiries</h1>
          <p className="mt-2 max-w-xl text-[15px] text-muted">
            Incoming opportunities, from first contact to a confirmed client.
          </p>
        </div>
        {canManage && (
          <Button
            onClick={() => {
              setEditingEnquiry(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New enquiry
          </Button>
        )}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}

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
              placeholder="Search title, company, contact, service"
              aria-label="Search enquiries"
              className="input-base pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center">
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | EnquiryStatus);
                setPage(1);
              }}
              className="sm:w-40"
            >
              <option value="">All statuses</option>
              {(Object.keys(ENQUIRY_STATUS_LABELS) as EnquiryStatus[]).map((status) => (
                <option key={status} value={status}>
                  {ENQUIRY_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value as '' | EnquirySource);
                setPage(1);
              }}
              className="sm:w-40"
            >
              <option value="">All sources</option>
              {ENQUIRY_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {ENQUIRY_SOURCE_LABELS[source]}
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
                className="sm:w-44"
              >
                <option value="">All assignees</option>
                <option value="unassigned">Unassigned</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </Select>
            )}
            <Select
              aria-label="Sort by received date"
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as 'desc' | 'asc');
                setPage(1);
              }}
              className="sm:w-44"
            >
              <option value="desc">Received: newest first</option>
              <option value="asc">Received: oldest first</option>
            </Select>
            <label className="col-span-2 inline-flex items-center gap-2 text-[13px] text-ink-soft sm:col-span-1">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => {
                  setIncludeArchived(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 rounded border-line-strong accent-brand"
              />
              Include archived
            </label>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-14 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading enquiries…
          </div>
        ) : loadError ? (
          <div className="px-5 py-6">
            <Alert tone="error">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span>{loadError}</span>
                <Button size="sm" variant="secondary" onClick={() => void loadEnquiries()}>
                  Try again
                </Button>
              </div>
            </Alert>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-5 w-5" aria-hidden="true" />}
            title={hasFilters ? 'No enquiries match these filters' : 'No enquiries yet'}
            description={
              hasFilters
                ? 'Try a different search, status or source, or clear the filters.'
                : canManage
                  ? 'Record an incoming opportunity to start tracking it.'
                  : 'Enquiries assigned to you will appear here.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchInput('');
                    setStatusFilter('');
                    setSourceFilter('');
                    setAssigneeFilter('');
                    setIncludeArchived(false);
                  }}
                >
                  Clear filters
                </Button>
              ) : canManage ? (
                <Button
                  onClick={() => {
                    setEditingEnquiry(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New enquiry
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-[0.1em] text-muted">
                  <th scope="col" className="px-5 py-3 font-semibold">Enquiry</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Source</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Assigned to</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Received</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className={loading ? 'opacity-60 transition-opacity' : ''}>
                {items.map((enquiry) => (
                  <tr key={enquiry.id} className="border-b border-line last:border-b-0 hover:bg-canvas/60">
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/enquiries/${enquiry.id}`}
                        className="font-medium text-ink hover:text-brand hover:underline"
                      >
                        {enquiry.title}
                      </Link>
                      <p className="text-[13px] text-muted">
                        {enquiry.companyName} · {enquiry.contactName}
                      </p>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <EnquiryStatusBadge status={enquiry.status} />
                        {enquiry.archivedAt && <Badge tone="neutral">Archived</Badge>}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-[13px] text-ink-soft">
                      {ENQUIRY_SOURCE_LABELS[enquiry.source]}
                    </td>
                    <td className="px-3 py-3.5 text-[13px] text-ink-soft">
                      {enquiry.assignedTo ? enquiry.assignedTo.name : <span className="text-muted">Unassigned</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-[13px] text-muted">
                      {formatDate(enquiry.receivedAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          to={`/enquiries/${enquiry.id}`}
                          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-ink-soft hover:bg-surface-muted"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          View
                        </Link>
                        {canManage && !enquiry.archivedAt && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditingEnquiry(enquiry);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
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

      <EnquiryFormModal
        open={formOpen}
        enquiry={editingEnquiry}
        users={users}
        canAssign={canAssign}
        onClose={() => {
          setFormOpen(false);
          setEditingEnquiry(null);
        }}
        onSaved={handleSaved}
      />
    </div>
  );
}
