import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, ArchiveRestore, Building2, Eye, Pencil, Plus, Search } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, apiPage, getErrorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import type { Client, ClientStatus } from '../types';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Spinner } from '../components/ui/Spinner';
import { ClientStatusBadge } from '../components/statusBadges';
import { ClientFormModal } from '../components/clients/ClientFormModal';

const PAGE_SIZE = 10;
type StatusFilter = '' | ClientStatus | 'ALL';
type SortBy = 'createdAt' | 'name';

export function ClientsPage() {
  const { can } = useAuth();
  const canManage = can('clients:manage');
  const canArchive = can('clients:archive');
  const canRestore = can('clients:restore');

  const [items, setItems] = useState<Client[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [industryFilter, setIndustryFilter] = useState('');
  const [industries, setIndustries] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<SortBy>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Client | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadIndustries = useCallback(async () => {
    try {
      const result = await api<{ industries: string[] }>('/api/clients/industries');
      setIndustries(result.industries);
    } catch {
      // The industry filter is optional; a failure here should not block the page.
    }
  }, []);

  useEffect(() => {
    void loadIndustries();
  }, [loadIndustries]);

  const loadClients = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(PAGE_SIZE));
    params.set('sortBy', sortBy);
    params.set('sortOrder', sortOrder);
    if (search) params.set('search', search);
    if (industryFilter) params.set('industry', industryFilter);
    if (statusFilter === 'ALL') params.set('includeArchived', 'true');
    else if (statusFilter) params.set('status', statusFilter);

    try {
      const result = await apiPage<Client>(`/api/clients?${params.toString()}`);
      setItems(result.items);
      setTotal(result.meta.total);
      setTotalPages(Math.max(1, result.meta.totalPages));
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search, industryFilter, statusFilter, sortBy, sortOrder]);

  useEffect(() => {
    void loadClients();
  }, [loadClients]);

  const handleSaved = (saved: Client, created: boolean) => {
    setFormOpen(false);
    setEditingClient(null);
    setNotice(created ? `${saved.companyName} was added to the client directory.` : `${saved.companyName} was updated.`);
    void loadClients();
    void loadIndustries();
  };

  const handleRestore = async (client: Client) => {
    setRowBusyId(client.id);
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/clients/${client.id}/restore`, { method: 'PATCH' });
      setNotice(`${client.companyName} was restored and is active again.`);
      await loadClients();
    } catch (err) {
      setRowError(getErrorMessage(err));
    } finally {
      setRowBusyId(null);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    const target = archiveTarget;
    setRowBusyId(target.id);
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/clients/${target.id}/archive`, { method: 'PATCH' });
      setArchiveTarget(null);
      setNotice(`${target.companyName} was archived. You can restore it at any time.`);
      await loadClients();
    } catch (err) {
      setArchiveTarget(null);
      setRowError(getErrorMessage(err));
    } finally {
      setRowBusyId(null);
    }
  };

  const hasFilters = search !== '' || statusFilter !== '' || industryFilter !== '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Directory</p>
          <h1 className="mt-1 font-display text-3xl">Clients</h1>
          <p className="mt-2 max-w-xl text-[15px] text-muted">
            Every company you work with, with contact details, requirements and status.
          </p>
        </div>
        {canManage && (
          <Button
            onClick={() => {
              setEditingClient(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New client
          </Button>
        )}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {rowError && <Alert tone="error">{rowError}</Alert>}

      <section className="rounded-lg border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-4 lg:flex-row lg:items-center lg:justify-between lg:px-5">
          <div className="relative w-full lg:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search company, contact, email, industry"
              aria-label="Search clients"
              className="input-base pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center">
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as StatusFilter);
                setPage(1);
              }}
              className="sm:w-40"
            >
              <option value="">All current</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="ARCHIVED">Archived</option>
              <option value="ALL">Include archived</option>
            </Select>
            <Select
              aria-label="Filter by industry"
              value={industryFilter}
              onChange={(e) => {
                setIndustryFilter(e.target.value);
                setPage(1);
              }}
              className="sm:w-44"
            >
              <option value="">All industries</option>
              {industries.map((industry) => (
                <option key={industry} value={industry}>
                  {industry}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Sort clients"
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [by, order] = e.target.value.split(':') as [SortBy, 'asc' | 'desc'];
                setSortBy(by);
                setSortOrder(order);
                setPage(1);
              }}
              className="sm:w-48"
            >
              <option value="createdAt:desc">Newest first</option>
              <option value="createdAt:asc">Oldest first</option>
              <option value="name:asc">Name A–Z</option>
              <option value="name:desc">Name Z–A</option>
            </Select>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-14 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading clients…
          </div>
        ) : loadError ? (
          <div className="px-5 py-6">
            <Alert tone="error">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span>{loadError}</span>
                <Button size="sm" variant="secondary" onClick={() => void loadClients()}>
                  Try again
                </Button>
              </div>
            </Alert>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
            title={hasFilters ? 'No clients match these filters' : 'No clients yet'}
            description={
              hasFilters
                ? 'Try a different search, industry or status, or clear the filters.'
                : canManage
                  ? 'Add your first client, or convert a qualified enquiry into a client.'
                  : 'Clients will appear here once an administrator or manager adds them.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchInput('');
                    setStatusFilter('');
                    setIndustryFilter('');
                  }}
                >
                  Clear filters
                </Button>
              ) : canManage ? (
                <Button
                  onClick={() => {
                    setEditingClient(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New client
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-[0.1em] text-muted">
                  <th scope="col" className="px-5 py-3 font-semibold">Company</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Primary contact</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Industry</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Created</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className={loading ? 'opacity-60 transition-opacity' : ''}>
                {items.map((client) => (
                  <tr key={client.id} className="border-b border-line last:border-b-0 hover:bg-canvas/60">
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/clients/${client.id}`}
                        className="font-medium text-ink hover:text-brand hover:underline"
                      >
                        {client.companyName}
                      </Link>
                      <p className="text-[13px] text-muted">{client.location ?? client.email}</p>
                    </td>
                    <td className="px-3 py-3.5">
                      <p className="text-ink">{client.contactName}</p>
                      <p className="text-[13px] text-muted">{client.email}</p>
                    </td>
                    <td className="px-3 py-3.5 text-[13px] text-ink-soft">{client.industry ?? '—'}</td>
                    <td className="px-3 py-3.5">
                      <ClientStatusBadge status={client.status} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-[13px] text-muted">
                      {formatDate(client.createdAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          to={`/clients/${client.id}`}
                          aria-label={`View ${client.companyName}`}
                          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-ink-soft hover:bg-surface-muted"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          View
                        </Link>
                        {canManage && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditingClient(client);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                        )}
                        {client.status !== 'ARCHIVED' && canArchive && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setArchiveTarget(client)}
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                            Archive
                          </Button>
                        )}
                        {client.status === 'ARCHIVED' && canRestore && (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={rowBusyId === client.id}
                            onClick={() => void handleRestore(client)}
                          >
                            <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                            Restore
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

      <ClientFormModal
        open={formOpen}
        client={editingClient}
        onClose={() => {
          setFormOpen(false);
          setEditingClient(null);
        }}
        onSaved={handleSaved}
      />

      <Modal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        title="Archive this client?"
        maxWidth="max-w-md"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-muted text-ink-soft">
            <Archive className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-sm text-ink-soft">
            <span className="font-medium text-ink">{archiveTarget?.companyName}</span> will move out
            of the main client directory. The record is kept, and an administrator can restore it
            at any time.
          </p>
        </div>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button variant="secondary" onClick={() => setArchiveTarget(null)}>
            Cancel
          </Button>
          <Button
            loading={rowBusyId !== null && rowBusyId === archiveTarget?.id}
            onClick={() => void handleConfirmArchive()}
          >
            Archive client
          </Button>
        </div>
      </Modal>
    </div>
  );
}
