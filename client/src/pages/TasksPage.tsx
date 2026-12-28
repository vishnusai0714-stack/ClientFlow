import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  ClipboardList,
  Clock,
  Eye,
  Pencil,
  Plus,
  Search,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, apiPage, getErrorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  type AssignableUser,
  type Project,
  type Task,
  type TaskPriority,
  type TaskStatus,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Input';
import { Spinner } from '../components/ui/Spinner';
import {
  TaskDueBadge,
  TaskPriorityBadge,
  TaskStatusBadge,
} from '../components/statusBadges';
import { TaskFormModal } from '../components/tasks/TaskFormModal';
import { TaskDetailsModal } from '../components/tasks/TaskDetailsModal';
import { TaskStatusControl } from '../components/tasks/TaskStatusControl';

const PAGE_SIZE = 10;
type Scope = 'all' | 'open' | 'overdue' | 'completed';

export function TasksPage() {
  const { user, can } = useAuth();
  const canManage = can('projects:manage');
  const canAssign = can('team:assign');
  const canUpdateTasks = can('tasks:update');
  const [searchParams] = useSearchParams();

  const [items, setItems] = useState<Task[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<Scope>(() => {
    const value = searchParams.get('scope');
    return value === 'open' || value === 'overdue' || value === 'completed' ? value : 'all';
  });
  const [statusFilter, setStatusFilter] = useState<'' | TaskStatus>('');
  const [priorityFilter, setPriorityFilter] = useState<'' | TaskPriority>('');
  const [projectFilter, setProjectFilter] = useState(() => searchParams.get('projectId') ?? '');
  const [assigneeFilter, setAssigneeFilter] = useState(() =>
    searchParams.get('assignedToId') === 'me' ? 'me' : '',
  );
  const [sort, setSort] = useState('dueDate:asc');
  const [projects, setProjects] = useState<Project[]>([]);
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Open a task directly from a notification link (/tasks?task=<id>).
  const taskParam = searchParams.get('task');
  useEffect(() => {
    if (!taskParam) return;
    let cancelled = false;
    api<{ task: Task }>(`/api/tasks/${taskParam}`)
      .then((result) => {
        if (!cancelled) setDetailTask(result.task);
      })
      .catch(() => {
        // A deleted or inaccessible task is ignored gracefully.
      });
    return () => {
      cancelled = true;
    };
  }, [taskParam]);

  useEffect(() => {
    api<Project[]>('/api/projects?pageSize=100&sortBy=title&sortOrder=asc')
      .then((result) => setProjects(result))
      .catch(() => {
        // The project filter is optional.
      });
  }, []);

  useEffect(() => {
    if (!canAssign) return;
    api<{ users: AssignableUser[] }>('/api/users/assignable')
      .then((result) => setUsers(result.users))
      .catch(() => {
        // The assignee filter is optional.
      });
  }, [canAssign]);

  const loadTasks = useCallback(async () => {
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
    if (projectFilter) params.set('projectId', projectFilter);
    if (assigneeFilter) params.set('assignedToId', assigneeFilter);

    try {
      const result = await apiPage<Task>(`/api/tasks?${params.toString()}`);
      setItems(result.items);
      setTotal(result.meta.total);
      setTotalPages(Math.max(1, result.meta.totalPages));
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, scope, sort, search, statusFilter, priorityFilter, projectFilter, assigneeFilter]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const handleTaskChanged = (updated: Task) => {
    setDetailTask((prev) => (prev?.id === updated.id ? updated : prev));
    void loadTasks();
  };

  const handleSaved = (saved: Task, created: boolean) => {
    setFormOpen(false);
    setEditing(null);
    setNotice(created ? `Task "${saved.title}" was created.` : `Task "${saved.title}" was updated.`);
    void loadTasks();
  };

  const canUpdateTask = (task: Task) =>
    canUpdateTasks &&
    !task.project.archivedAt &&
    (canManage || task.assignedToId === user?.id);

  const hasFilters =
    search !== '' ||
    scope !== 'all' ||
    statusFilter !== '' ||
    priorityFilter !== '' ||
    projectFilter !== '' ||
    assigneeFilter !== '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Execution</p>
          <h1 className="mt-1 font-display text-3xl">Tasks</h1>
          <p className="mt-2 max-w-xl text-[15px] text-muted">
            Every task across your projects. Overdue tasks stay open and are flagged, never changed
            automatically.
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
            New task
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
              placeholder="Search task, project or code"
              aria-label="Search tasks"
              className="input-base pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center">
            <Select
              aria-label="Filter by deadline"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as Scope);
                setPage(1);
              }}
              className="sm:w-36"
            >
              <option value="all">All tasks</option>
              <option value="open">Open tasks</option>
              <option value="overdue">Overdue tasks</option>
              <option value="completed">Completed tasks</option>
            </Select>
            <Select
              aria-label="Filter by project"
              value={projectFilter}
              onChange={(e) => {
                setProjectFilter(e.target.value);
                setPage(1);
              }}
              className="sm:w-44"
            >
              <option value="">All projects</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | TaskStatus);
                setPage(1);
              }}
              className="sm:w-36"
            >
              <option value="">All statuses</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {TASK_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as '' | TaskPriority);
                setPage(1);
              }}
              className="sm:w-32"
            >
              <option value="">All priorities</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {TASK_PRIORITY_LABELS[p]}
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
              aria-label="Sort tasks"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="sm:w-48"
            >
              <option value="dueDate:asc">Due: soonest first</option>
              <option value="dueDate:desc">Due: latest first</option>
              <option value="priority:desc">Priority: high to low</option>
              <option value="createdAt:desc">Newest created</option>
            </Select>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-14 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading tasks…
          </div>
        ) : loadError ? (
          <div className="px-5 py-6">
            <Alert tone="error">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span>{loadError}</span>
                <Button size="sm" variant="secondary" onClick={() => void loadTasks()}>
                  Try again
                </Button>
              </div>
            </Alert>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="h-5 w-5" aria-hidden="true" />}
            title={hasFilters ? 'No tasks match these filters' : 'No tasks yet'}
            description={
              hasFilters
                ? 'Try a different search, project, status or assignee, or clear the filters.'
                : canManage
                  ? 'Create the first task to start tracking project progress.'
                  : 'Tasks in projects where you are the manager or a member will show here.'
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
                    setProjectFilter('');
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
                  New task
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-[0.1em] text-muted">
                  <th scope="col" className="px-5 py-3 font-semibold">Task</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Milestone</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Assigned to</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Priority</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Due</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className={loading ? 'opacity-60 transition-opacity' : ''}>
                {items.map((task) => (
                  <tr key={task.id} className="border-b border-line last:border-b-0 hover:bg-canvas/60">
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setDetailTask(task)}
                        className="text-left font-medium text-ink hover:text-brand hover:underline"
                      >
                        {task.title}
                      </button>
                      <p className="text-[13px]">
                        <Link
                          to={`/projects/${task.project.id}`}
                          className="text-muted hover:text-brand hover:underline"
                        >
                          {task.project.title} · {task.project.projectCode}
                        </Link>
                      </p>
                    </td>
                    <td className="px-3 py-3.5 text-[13px] text-ink-soft">
                      {task.milestone ? task.milestone.title : <span className="text-muted">—</span>}
                    </td>
                    <td className="px-3 py-3.5 text-[13px] text-ink-soft">
                      {task.assignedTo ? task.assignedTo.name : <span className="text-muted">Unassigned</span>}
                    </td>
                    <td className="px-3 py-3.5">
                      <TaskPriorityBadge priority={task.priority} />
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <TaskStatusBadge status={task.status} />
                        <TaskDueBadge task={task} />
                      </div>
                      {canUpdateTask(task) && (
                        <TaskStatusControl
                          task={task}
                          canUpdate
                          onChanged={handleTaskChanged}
                          className="mt-1.5"
                        />
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-[13px] text-ink-soft">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                        {formatDate(task.dueDate)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => setDetailTask(task)}>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          View
                        </Button>
                        {canManage && !task.project.archivedAt && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditing(task);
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

      {items.some((task) => task.isOverdue) && (
        <p className="inline-flex items-center gap-2 text-[13px] text-muted">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
          Overdue means the due date has passed and the task is not completed. Status is unchanged.
        </p>
      )}

      <TaskFormModal
        open={formOpen}
        task={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />

      <TaskDetailsModal
        open={detailTask !== null}
        task={detailTask}
        canManage={canManage}
        onClose={() => setDetailTask(null)}
        onEdit={(task) => {
          setDetailTask(null);
          setEditing(task);
          setFormOpen(true);
        }}
        onChanged={handleTaskChanged}
      />
    </div>
  );
}
