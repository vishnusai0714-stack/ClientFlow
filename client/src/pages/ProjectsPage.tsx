import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  CalendarClock,
  Eye,
  FolderKanban,
  Pencil,
  Plus,
  Search,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, apiPage, getErrorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import {
  PROJECT_PRIORITIES,
  PROJECT_PRIORITY_LABELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  type Project,
  type ProjectPriority,
  type ProjectStatus,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Spinner } from '../components/ui/Spinner';
import {
  ProjectPriorityBadge,
  ProjectStatusBadge,
  progressLabel,
} from '../components/statusBadges';
import { ProjectFormModal } from '../components/projects/ProjectFormModal';

const PAGE_SIZE = 10;
type Scope = 'all' | 'overdue' | 'upcoming';

export function ProjectsPage() {
  const { can } = useAuth();
  const canManage = can('projects:manage');
  const [searchParams] = useSearchParams();

  const [items, setItems] = useState<Project[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | ProjectStatus>('');
  const [priorityFilter, setPriorityFilter] = useState<'' | ProjectPriority>('');
  const [scope, setScope] = useState<Scope>(() => {
    const value = searchParams.get('scope');
    return value === 'overdue' || value === 'upcoming' ? value : 'all';
  });
  const [includeArchived, setIncludeArchived] = useState(false);
  const [sort, setSort] = useState('createdAt:desc');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Project | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadProjects = useCallback(async () => {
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
    if (includeArchived) params.set('includeArchived', 'true');

    try {
      const result = await apiPage<Project>(`/api/projects?${params.toString()}`);
      setItems(result.items);
      setTotal(result.meta.total);
      setTotalPages(Math.max(1, result.meta.totalPages));
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, scope, sort, search, statusFilter, priorityFilter, includeArchived]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const handleSaved = (saved: Project, created: boolean) => {
    setFormOpen(false);
    setEditing(null);
    setNotice(created ? `Project "${saved.title}" was created.` : `Project "${saved.title}" was updated.`);
    void loadProjects();
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    const target = archiveTarget;
    setRowBusyId(target.id);
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/projects/${target.id}/archive`, { method: 'PATCH' });
      setArchiveTarget(null);
      setNotice(`Project "${target.title}" was archived. You can restore it at any time.`);
      await loadProjects();
    } catch (err) {
      setArchiveTarget(null);
      setRowError(getErrorMessage(err));
    } finally {
      setRowBusyId(null);
    }
  };

  const handleRestore = async (project: Project) => {
    setRowBusyId(project.id);
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/projects/${project.id}/restore`, { method: 'PATCH' });
      setNotice(`Project "${project.title}" was restored.`);
      await loadProjects();
    } catch (err) {
      setRowError(getErrorMessage(err));
    } finally {
      setRowBusyId(null);
    }
  };

  const hasFilters =
    search !== '' ||
    statusFilter !== '' ||
    priorityFilter !== '' ||
    scope !== 'all' ||
    includeArchived;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Delivery</p>
          <h1 className="mt-1 font-display text-3xl">Projects</h1>
          <p className="mt-2 max-w-xl text-[15px] text-muted">
            Client projects with their team, milestones, tasks and real progress from completed
            tasks.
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
            New project
          </Button>
        )}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {rowError && <Alert tone="error">{rowError}</Alert>}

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
              placeholder="Search title, code, client, service"
              aria-label="Search projects"
              className="input-base pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center">
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | ProjectStatus);
                setPage(1);
              }}
              className="sm:w-40"
            >
              <option value="">All statuses</option>
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PROJECT_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as '' | ProjectPriority);
                setPage(1);
              }}
              className="sm:w-32"
            >
              <option value="">All priorities</option>
              {PROJECT_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PROJECT_PRIORITY_LABELS[p]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by deadline"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as Scope);
                setPage(1);
              }}
              className="sm:w-44"
            >
              <option value="all">All deadlines</option>
              <option value="overdue">Overdue projects</option>
              <option value="upcoming">Deadlines in 7 days</option>
            </Select>
            <Select
              aria-label="Sort projects"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="sm:w-48"
            >
              <option value="createdAt:desc">Newest created</option>
              <option value="deadline:asc">Deadline: soonest</option>
              <option value="deadline:desc">Deadline: latest</option>
              <option value="title:asc">Title A–Z</option>
              <option value="priority:desc">Priority: high to low</option>
              <option value="updatedAt:desc">Recently updated</option>
            </Select>
            <label className="inline-flex items-center gap-2 text-[13px] text-ink-soft sm:px-1">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => {
                  setIncludeArchived(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 rounded border-line-strong accent-brand"
              />
              Show archived
            </label>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-14 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading projects…
          </div>
        ) : loadError ? (
          <div className="px-5 py-6">
            <Alert tone="error">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span>{loadError}</span>
                <Button size="sm" variant="secondary" onClick={() => void loadProjects()}>
                  Try again
                </Button>
              </div>
            </Alert>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<FolderKanban className="h-5 w-5" aria-hidden="true" />}
            title={hasFilters ? 'No projects match these filters' : 'No projects yet'}
            description={
              hasFilters
                ? 'Try a different search, status, priority or deadline filter, or clear the filters.'
                : canManage
                  ? 'Create the first project for a client and start planning milestones and tasks.'
                  : 'Projects where you are the manager or a team member will show here.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchInput('');
                    setStatusFilter('');
                    setPriorityFilter('');
                    setScope('all');
                    setIncludeArchived(false);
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
                  New project
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-[0.1em] text-muted">
                  <th scope="col" className="px-5 py-3 font-semibold">Project</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Client</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Manager</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Progress</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Deadline</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className={loading ? 'opacity-60 transition-opacity' : ''}>
                {items.map((project) => (
                  <tr key={project.id} className="border-b border-line last:border-b-0 hover:bg-canvas/60">
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/projects/${project.id}`}
                        className="font-medium text-ink hover:text-brand hover:underline"
                      >
                        {project.title}
                      </Link>
                      <p className="text-[13px] text-muted">
                        {project.projectCode}
                        {project.archivedAt && ' · Archived'}
                      </p>
                    </td>
                    <td className="px-3 py-3.5 text-[13px]">
                      <Link
                        to={`/clients/${project.client.id}`}
                        className="text-ink-soft hover:text-brand hover:underline"
                      >
                        {project.client.companyName}
                      </Link>
                    </td>
                    <td className="px-3 py-3.5 text-[13px] text-ink-soft">
                      {project.projectManager ? (
                        project.projectManager.name
                      ) : (
                        <span className="text-muted">Unassigned</span>
                      )}
                    </td>
                    <td className="px-3 py-3.5">
                      <p className="text-[13px] font-medium text-ink-soft">
                        {progressLabel(project.progress.progress)}
                      </p>
                      <p className="text-[12px] text-muted">
                        {project.progress.completedTasks}/{project.progress.totalTasks} tasks
                      </p>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ProjectStatusBadge status={project.status} />
                        <ProjectPriorityBadge priority={project.priority} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-[13px] text-ink-soft">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                        {formatDate(project.deadline)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          to={`/projects/${project.id}`}
                          aria-label={`View ${project.title}`}
                          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-ink-soft hover:bg-surface-muted"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          View
                        </Link>
                        {canManage && !project.archivedAt && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setEditing(project);
                                setFormOpen(true);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setArchiveTarget(project)}
                            >
                              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                              Archive
                            </Button>
                          </>
                        )}
                        {canManage && project.archivedAt && (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={rowBusyId === project.id}
                            onClick={() => void handleRestore(project)}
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

      <ProjectFormModal
        open={formOpen}
        project={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />

      <Modal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        title="Archive this project?"
        maxWidth="max-w-md"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-muted text-ink-soft">
            <Archive className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-sm text-ink-soft">
            <span className="font-medium text-ink">{archiveTarget?.title}</span> will move out of the
            active project list. Milestones, tasks and history are kept, and the project can be
            restored at any time.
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
            Archive project
          </Button>
        </div>
      </Modal>
    </div>
  );
}
