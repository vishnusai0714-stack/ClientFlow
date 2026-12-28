import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, UserRoundX, UsersRound } from 'lucide-react';
import { api, apiPage, getErrorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import { ROLE_LABELS, type Role, type User } from '../types';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Spinner } from '../components/ui/Spinner';
import { UserFormModal } from '../components/users/UserFormModal';

const PAGE_SIZE = 10;

export function UsersPage() {
  const [items, setItems] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'' | Role>('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<User | null>(null);

  // Debounce the search box.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(PAGE_SIZE));
    if (search) params.set('search', search);
    if (roleFilter) params.set('role', roleFilter);

    try {
      const result = await apiPage<User>(`/api/users?${params.toString()}`);
      setItems(result.items);
      setTotal(result.meta.total);
      setTotalPages(Math.max(1, result.meta.totalPages));
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleSaved = (saved: User) => {
    setFormOpen(false);
    setEditingUser(null);
    setNotice(editingUser ? `${saved.name} was updated.` : `${saved.name} was created.`);
    void loadUsers();
  };

  const handleActivate = async (user: User) => {
    setRowBusyId(user.id);
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/users/${user.id}/activate`, { method: 'POST' });
      setNotice(`${user.name} is active again.`);
      await loadUsers();
    } catch (err) {
      setRowError(getErrorMessage(err));
    } finally {
      setRowBusyId(null);
    }
  };

  const handleConfirmDeactivate = async () => {
    if (!confirmTarget) return;
    const target = confirmTarget;
    setRowBusyId(target.id);
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/users/${target.id}/deactivate`, { method: 'POST' });
      setConfirmTarget(null);
      setNotice(`${target.name} was deactivated and signed out of all sessions.`);
      await loadUsers();
    } catch (err) {
      setConfirmTarget(null);
      setRowError(getErrorMessage(err));
    } finally {
      setRowBusyId(null);
    }
  };

  const hasFilters = search.length > 0 || roleFilter !== '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Team</p>
          <h1 className="mt-1 font-display text-3xl">Users</h1>
          <p className="mt-2 max-w-xl text-[15px] text-muted">
            Create accounts, set roles and control who can sign in to ClientFlow.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingUser(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New user
        </Button>
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {rowError && <Alert tone="error">{rowError}</Alert>}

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
              placeholder="Search by name or email"
              aria-label="Search users"
              className="input-base pl-9"
            />
          </div>
          <div className="w-full sm:w-44">
            <Select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as '' | Role);
                setPage(1);
              }}
            >
              <option value="">All roles</option>
              <option value="ADMIN">Admin</option>
              <option value="MANAGER">Manager</option>
              <option value="EMPLOYEE">Employee</option>
            </Select>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-14 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading users…
          </div>
        ) : loadError ? (
          <div className="px-5 py-6">
            <Alert tone="error">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span>{loadError}</span>
                <Button size="sm" variant="secondary" onClick={() => void loadUsers()}>
                  Try again
                </Button>
              </div>
            </Alert>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<UsersRound className="h-5 w-5" aria-hidden="true" />}
            title={hasFilters ? 'No users match these filters' : 'No users yet'}
            description={
              hasFilters
                ? 'Try a different search or role, or clear the filters to see everyone.'
                : 'Create the first user account to let a teammate sign in.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchInput('');
                    setRoleFilter('');
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    setEditingUser(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New user
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-[0.1em] text-muted">
                  <th scope="col" className="px-5 py-3 font-semibold">User</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Role</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Created</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className={loading ? 'opacity-60 transition-opacity' : ''}>
                {items.map((user) => (
                  <tr key={user.id} className="border-b border-line last:border-b-0 hover:bg-canvas/60">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-ink">{user.name}</p>
                      <p className="text-[13px] text-muted">{user.email}</p>
                    </td>
                    <td className="px-3 py-3.5">
                      <Badge tone={user.role === 'ADMIN' ? 'brand' : 'neutral'}>
                        {ROLE_LABELS[user.role]}
                      </Badge>
                    </td>
                    <td className="px-3 py-3.5">
                      <Badge tone={user.isActive ? 'success' : 'danger'}>
                        {user.isActive ? 'Active' : 'Deactivated'}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-[13px] text-muted">
                      {formatDate(user.createdAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={rowBusyId === user.id}
                          onClick={() => {
                            setEditingUser(user);
                            setFormOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        {user.isActive ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={rowBusyId === user.id}
                            onClick={() => setConfirmTarget(user)}
                          >
                            Deactivate
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={rowBusyId === user.id}
                            onClick={() => void handleActivate(user)}
                          >
                            Activate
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

      <UserFormModal
        open={formOpen}
        user={editingUser}
        onClose={() => {
          setFormOpen(false);
          setEditingUser(null);
        }}
        onSaved={handleSaved}
      />

      <Modal
        open={confirmTarget !== null}
        onClose={() => setConfirmTarget(null)}
        title="Deactivate this user?"
        maxWidth="max-w-md"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-danger/20 bg-danger-soft text-danger">
            <UserRoundX className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-sm text-ink-soft">
            <span className="font-medium text-ink">{confirmTarget?.name}</span> will not be able to
            sign in, and all their active sessions end now. You can activate the account again
            later.
          </p>
        </div>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button variant="secondary" onClick={() => setConfirmTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={rowBusyId !== null && rowBusyId === confirmTarget?.id}
            onClick={() => void handleConfirmDeactivate()}
          >
            Deactivate user
          </Button>
        </div>
      </Modal>
    </div>
  );
}
