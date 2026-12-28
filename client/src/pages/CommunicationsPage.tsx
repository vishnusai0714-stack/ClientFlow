import { useCallback, useEffect, useState } from 'react';
import { MessagesSquare, Plus, Search } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { apiPage, getErrorMessage } from '../lib/api';
import {
  COMMUNICATION_TYPES,
  COMMUNICATION_TYPE_LABELS,
  type Communication,
  type CommunicationType,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Input';
import { Spinner } from '../components/ui/Spinner';
import { CommunicationList } from '../components/communications/CommunicationList';
import { CommunicationFormModal } from '../components/communications/CommunicationFormModal';

const PAGE_SIZE = 10;

export function CommunicationsPage() {
  const { user, can } = useAuth();
  const canManage = can('communications:manage');

  const [items, setItems] = useState<Communication[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | CommunicationType>('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Communication | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadCommunications = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(PAGE_SIZE));
    params.set('sortBy', 'communicatedAt');
    params.set('sortOrder', sortOrder);
    if (search) params.set('search', search);
    if (typeFilter) params.set('type', typeFilter);

    try {
      const result = await apiPage<Communication>(`/api/communications?${params.toString()}`);
      setItems(result.items);
      setTotal(result.meta.total);
      setTotalPages(Math.max(1, result.meta.totalPages));
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, sortOrder, search, typeFilter]);

  useEffect(() => {
    void loadCommunications();
  }, [loadCommunications]);

  const handleSaved = (saved: Communication, created: boolean) => {
    setFormOpen(false);
    setEditing(null);
    setNotice(created ? `Communication "${saved.subject}" was saved.` : `Communication "${saved.subject}" was updated.`);
    void loadCommunications();
  };

  const hasFilters = search !== '' || typeFilter !== '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">History</p>
          <h1 className="mt-1 font-display text-3xl">Communications</h1>
          <p className="mt-2 max-w-xl text-[15px] text-muted">
            Manually logged calls, emails, meetings and messages. Records are kept as history.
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
            Log communication
          </Button>
        )}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {!canManage && (
        <Alert tone="info">
          To log a communication, open a client assigned to you or an enquiry assigned to you and use
          the Communication History section.
        </Alert>
      )}

      <section className="rounded-lg border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search subject, summary, outcome"
              aria-label="Search communications"
              className="input-base pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Select
              aria-label="Filter by type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as '' | CommunicationType);
                setPage(1);
              }}
              className="w-40"
            >
              <option value="">All types</option>
              {COMMUNICATION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {COMMUNICATION_TYPE_LABELS[type]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Sort communications"
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as 'desc' | 'asc');
                setPage(1);
              }}
              className="w-44"
            >
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </Select>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-14 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading communications…
          </div>
        ) : loadError ? (
          <div className="px-5 py-6">
            <Alert tone="error">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span>{loadError}</span>
                <Button size="sm" variant="secondary" onClick={() => void loadCommunications()}>
                  Try again
                </Button>
              </div>
            </Alert>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<MessagesSquare className="h-5 w-5" aria-hidden="true" />}
            title={hasFilters ? 'No communications match these filters' : 'No communications yet'}
            description={
              hasFilters
                ? 'Try a different type or search, or clear the filters.'
                : canManage
                  ? 'Log the first interaction to start the communication history.'
                  : 'Records for your assigned clients and enquiries will appear here.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchInput('');
                    setTypeFilter('');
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
                  Log communication
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className={loading ? 'opacity-60 transition-opacity' : ''}>
            <CommunicationList
              items={items}
              emptyText="No communications yet."
              canEdit={(item) => canManage || item.createdById === user?.id}
              onEdit={(item) => {
                setEditing(item);
                setFormOpen(true);
              }}
            />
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

      <CommunicationFormModal
        open={formOpen}
        communication={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />
    </div>
  );
}
