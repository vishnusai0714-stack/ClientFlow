import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Flag,
  FolderKanban,
  ListChecks,
  Pencil,
  Plus,
  Users,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, getErrorMessage } from '../lib/api';
import { formatCurrency, formatDate, formatDateTime } from '../lib/format';
import {
  MILESTONE_NEXT_STATUSES,
  MILESTONE_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
  ROLE_LABELS,
  type Milestone,
  type MilestoneStatus,
  type ProjectDetail,
  type Task,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Select } from '../components/ui/Input';
import { Spinner } from '../components/ui/Spinner';
import {
  MilestoneStatusBadge,
  ProjectPriorityBadge,
  ProjectStatusBadge,
  TaskDueBadge,
  TaskPriorityBadge,
  TaskStatusBadge,
  progressLabel,
} from '../components/statusBadges';
import { ProjectFormModal } from '../components/projects/ProjectFormModal';
import { ProjectTeamModal } from '../components/projects/ProjectTeamModal';
import { MilestoneFormModal } from '../components/projects/MilestoneFormModal';
import { ProjectTimeline } from '../components/projects/ProjectTimeline';
import { TaskFormModal } from '../components/tasks/TaskFormModal';
import { TaskStatusControl } from '../components/tasks/TaskStatusControl';
import { TaskDetailsModal } from '../components/tasks/TaskDetailsModal';
import { DocumentSection } from '../components/documents/DocumentSection';

function ProgressBar({ value }: { value: number | null }) {
  if (value === null) return <span className="text-[13px] text-muted">Not started</span>;
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-full max-w-[10rem] overflow-hidden rounded-full bg-surface-muted">
        <div className="h-full rounded-full bg-brand" style={{ width: `${value}%` }} />
      </div>
      <span className="shrink-0 text-[13px] font-medium text-ink-soft">{value}%</span>
    </div>
  );
}

function Section({
  id,
  title,
  description,
  action,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 rounded-lg border border-line bg-surface">
      <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <h2 className="font-display text-xl">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
        </div>
        {action}
      </div>
      <div className="px-5 py-5 sm:px-6">{children}</div>
    </section>
  );
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{label}</p>
      <div className="mt-1 text-sm text-ink">{children}</div>
    </div>
  );
}

const navItems = [
  { id: 'overview', label: 'Overview' },
  { id: 'team', label: 'Team' },
  { id: 'milestones', label: 'Milestones' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'documents', label: 'Documents' },
  { id: 'activity', label: 'Activity summary' },
];

export function ProjectDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { user, can } = useAuth();
  const canManage = can('projects:manage');
  const canUpdateTasks = can('tasks:update');

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [milestoneForm, setMilestoneForm] = useState<{ open: boolean; editing: Milestone | null }>({
    open: false,
    editing: null,
  });
  const [taskForm, setTaskForm] = useState<{
    open: boolean;
    editing: Task | null;
    milestoneId?: string;
  }>({ open: false, editing: null });
  const [detailTask, setDetailTask] = useState<Task | null>(null);

  const loadProject = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await api<{ project: ProjectDetail }>(`/api/projects/${id}`);
      setProject(result.project);
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  if (loading && !project) {
    return (
      <div className="flex items-center justify-center gap-2.5 rounded-lg border border-line bg-surface px-6 py-16 text-sm text-muted" role="status">
        <Spinner className="h-4 w-4 text-brand" />
        Loading project…
      </div>
    );
  }

  if (loadError || !project) {
    return (
      <div className="space-y-4">
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to projects
        </Link>
        <Alert tone="error">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{loadError ?? 'Project not found.'}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadProject()}>
              Try again
            </Button>
          </div>
        </Alert>
      </div>
    );
  }

  const archived = project.archivedAt !== null;
  const canManageThis = canManage && !archived;
  const completedMilestones = project.milestones.filter((m) => m.status === 'COMPLETED').length;
  const openTasks = project.tasks.filter((t) => t.status !== 'COMPLETED').length;

  const handleArchive = async () => {
    setBusyId('archive');
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/projects/${project.id}/archive`, { method: 'PATCH' });
      setNotice('Project archived. You can restore it at any time.');
      await loadProject();
    } catch (err) {
      setRowError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async () => {
    setBusyId('archive');
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/projects/${project.id}/restore`, { method: 'PATCH' });
      setNotice('Project restored.');
      await loadProject();
    } catch (err) {
      setRowError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleMilestoneStatus = async (milestone: Milestone, status: MilestoneStatus) => {
    if (status === milestone.status) return;
    setBusyId(milestone.id);
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/milestones/${milestone.id}/status`, { method: 'PATCH', body: { status } });
      setNotice(`Milestone "${milestone.title}" moved to ${MILESTONE_STATUS_LABELS[status]}.`);
      await loadProject();
    } catch (err) {
      setRowError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveMilestone = async (milestone: Milestone, direction: -1 | 1) => {
    const nextSequence = milestone.sequence + direction;
    if (nextSequence < 1 || nextSequence > project.milestones.length) return;
    setBusyId(milestone.id);
    setRowError(null);
    setNotice(null);
    try {
      await api(`/api/milestones/${milestone.id}`, {
        method: 'PATCH',
        body: { sequence: nextSequence },
      });
      await loadProject();
    } catch (err) {
      setRowError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const canUpdateTask = (task: Task) =>
    canUpdateTasks &&
    !archived &&
    (canManage || task.assignedToId === user?.id || project.projectManagerId === user?.id);

  return (
    <div className="space-y-5">
      <Link
        to="/projects"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to projects
      </Link>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
            {project.projectCode}
          </p>
          <h1 className="mt-1 font-display text-3xl">{project.title}</h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <ProjectStatusBadge status={project.status} />
            <ProjectPriorityBadge priority={project.priority} />
            {archived && <Badge tone="neutral">Archived</Badge>}
            <Link
              to={`/clients/${project.client.id}`}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline"
            >
              <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
              {project.client.companyName}
            </Link>
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            {!archived && (
              <>
                <Button variant="secondary" onClick={() => setProjectFormOpen(true)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit project
                </Button>
                <Button variant="secondary" onClick={() => setTeamOpen(true)}>
                  <Users className="h-4 w-4" aria-hidden="true" />
                  Manage team
                </Button>
                <Button
                  variant="secondary"
                  loading={busyId === 'archive'}
                  onClick={() => void handleArchive()}
                >
                  Archive
                </Button>
              </>
            )}
            {archived && (
              <Button variant="secondary" loading={busyId === 'archive'} onClick={() => void handleRestore()}>
                Restore project
              </Button>
            )}
          </div>
        )}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {rowError && <Alert tone="error">{rowError}</Alert>}

      <nav
        aria-label="Project sections"
        className="flex gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1.5"
      >
        {navItems.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className="shrink-0 rounded-md px-3 py-1.5 text-[13px] font-medium text-ink-soft hover:bg-surface-muted hover:text-ink"
          >
            {item.label}
          </a>
        ))}
      </nav>

      <Section id="overview" title="Overview" description="Project details, client and schedule.">
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <Meta label="Client">
                <Link to={`/clients/${project.client.id}`} className="text-brand hover:underline">
                  {project.client.companyName}
                </Link>
              </Meta>
              <Meta label="Service category">
                {project.serviceCategory ?? <span className="text-muted">—</span>}
              </Meta>
              <Meta label="Project manager">
                {project.projectManager ? (
                  project.projectManager.name
                ) : (
                  <span className="text-muted">Unassigned</span>
                )}
              </Meta>
              <Meta label="Created by">
                {project.createdBy.name} · {formatDate(project.createdAt)}
              </Meta>
              <Meta label="Start date">{formatDate(project.startDate)}</Meta>
              <Meta label="Deadline">{formatDate(project.deadline)}</Meta>
              <Meta label="Estimated budget">{formatCurrency(project.estimatedBudget)}</Meta>
              <Meta label="Actual cost">{formatCurrency(project.actualCost)}</Meta>
              <Meta label="Completed at">
                {project.completedAt ? formatDateTime(project.completedAt) : <span className="text-muted">—</span>}
              </Meta>
              <Meta label="Last updated">{formatDateTime(project.updatedAt)}</Meta>
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Description</p>
              <p className="mt-1 whitespace-pre-line text-sm text-ink-soft">
                {project.description ?? 'No description.'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Scope of work</p>
              <p className="mt-1 whitespace-pre-line text-sm text-ink-soft">
                {project.scope ?? 'No scope recorded.'}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-line bg-surface-muted/40 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
              Progress from tasks
            </p>
            <p className="mt-2 font-display text-3xl leading-none">
              {progressLabel(project.progress.progress)}
            </p>
            <div className="mt-3">
              <ProgressBar value={project.progress.progress} />
            </div>
            <p className="mt-2 text-[13px] text-muted">
              Completed tasks / total tasks × 100
            </p>
            <dl className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Total tasks</dt>
                <dd className="font-medium text-ink">{project.progress.totalTasks}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Completed tasks</dt>
                <dd className="font-medium text-ink">{project.progress.completedTasks}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Overdue tasks</dt>
                <dd className="font-medium text-ink">{project.progress.overdueTasks}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Milestones done</dt>
                <dd className="font-medium text-ink">
                  {completedMilestones}/{project.milestones.length}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </Section>

      <Section
        id="team"
        title="Team"
        description="Project manager and team members. Employees see only their own projects."
        action={
          canManage ? (
            <Button size="sm" variant="secondary" onClick={() => setTeamOpen(true)}>
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Manage team
            </Button>
          ) : undefined
        }
      >
        <div className="grid gap-5 md:grid-cols-3">
          <div className="rounded-md border border-line p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
              Project manager
            </p>
            {project.projectManager ? (
              <div className="mt-2">
                <p className="text-sm font-medium text-ink">{project.projectManager.name}</p>
                <p className="text-[13px] text-muted">
                  {ROLE_LABELS[project.projectManager.role]} · {project.projectManager.email}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted">No project manager assigned.</p>
            )}
          </div>
          <div className="md:col-span-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
              Team members ({project.members.length})
            </p>
            {project.members.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No team members yet.</p>
            ) : (
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {project.members.map((member) => (
                  <li key={member.id} className="rounded-md border border-line px-3.5 py-2.5">
                    <p className="text-sm font-medium text-ink">{member.user.name}</p>
                    <p className="text-[13px] text-muted">
                      {ROLE_LABELS[member.user.role]} · {member.user.email}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Section>

      <Section
        id="milestones"
        title="Milestones"
        description="Ordered project phases. Progress comes from the tasks in each milestone."
        action={
          canManageThis ? (
            <Button size="sm" onClick={() => setMilestoneForm({ open: true, editing: null })}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add milestone
            </Button>
          ) : undefined
        }
      >
        {project.milestones.length === 0 ? (
          <p className="text-sm text-muted">
            No milestones yet.{canManageThis ? ' Add the first milestone to group project tasks.' : ''}
          </p>
        ) : (
          <ol className="space-y-3">
            {project.milestones.map((milestone, index) => {
              const nextStatuses = MILESTONE_NEXT_STATUSES[milestone.status];
              return (
                <li key={milestone.id} className="rounded-lg border border-line p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-surface-muted font-display text-sm font-semibold text-ink-soft">
                        {milestone.sequence}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-medium text-ink">{milestone.title}</p>
                          <MilestoneStatusBadge status={milestone.status} />
                        </div>
                        {milestone.description && (
                          <p className="mt-1 whitespace-pre-line text-[13px] text-ink-soft">
                            {milestone.description}
                          </p>
                        )}
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatDate(milestone.startDate)} – {formatDate(milestone.dueDate)}
                          </span>
                          <span>
                            {milestone.progress.completedTasks}/{milestone.progress.totalTasks} tasks
                          </span>
                          {milestone.completedAt && (
                            <span>Completed {formatDate(milestone.completedAt)}</span>
                          )}
                        </p>
                        <div className="mt-2">
                          <ProgressBar value={milestone.progress.progress} />
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {canManageThis && (
                        <>
                          <Select
                            aria-label={`Status for ${milestone.title}`}
                            value={milestone.status}
                            disabled={busyId === milestone.id}
                            onChange={(e) =>
                              void handleMilestoneStatus(milestone, e.target.value as MilestoneStatus)
                            }
                            className="w-40"
                          >
                            <option value={milestone.status}>
                              {MILESTONE_STATUS_LABELS[milestone.status]}
                            </option>
                            {nextStatuses.map((status) => (
                              <option key={status} value={status}>
                                Move to {MILESTONE_STATUS_LABELS[status]}
                              </option>
                            ))}
                          </Select>
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Move ${milestone.title} up`}
                            disabled={index === 0 || busyId !== null}
                            onClick={() => void handleMoveMilestone(milestone, -1)}
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Move ${milestone.title} down`}
                            disabled={index === project.milestones.length - 1 || busyId !== null}
                            onClick={() => void handleMoveMilestone(milestone, 1)}
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setMilestoneForm({ open: true, editing: milestone })}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setTaskForm({ open: true, editing: null, milestoneId: milestone.id })
                            }
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Add task
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Section>

      <Section
        id="tasks"
        title="Tasks"
        description="Project tasks. Overdue tasks keep their status and are flagged in red."
        action={
          canManageThis ? (
            <Button size="sm" onClick={() => setTaskForm({ open: true, editing: null })}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New task
            </Button>
          ) : undefined
        }
      >
        {project.tasks.length === 0 ? (
          <p className="text-sm text-muted">
            No tasks yet.{canManageThis ? ' Create the first task to start tracking progress.' : ''}
          </p>
        ) : (
          <ul className="divide-y divide-line rounded-md border border-line">
            {project.tasks.map((task) => (
              <li key={task.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setDetailTask(task)}
                    className="text-left text-sm font-medium text-ink hover:text-brand hover:underline"
                  >
                    {task.title}
                  </button>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {formatDate(task.startDate)} – {formatDate(task.dueDate)}
                    </span>
                    <span>
                      {task.assignedTo ? task.assignedTo.name : 'Unassigned'}
                    </span>
                    {task.milestone && (
                      <span>
                        <ListChecks className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                        {task.milestone.title}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <TaskPriorityBadge priority={task.priority} />
                  <TaskStatusBadge status={task.status} />
                  <TaskDueBadge task={task} />
                  {canUpdateTask(task) && (
                    <TaskStatusControl
                      task={task}
                      canUpdate
                      onChanged={(updated) => {
                        if (detailTask?.id === updated.id) setDetailTask(updated);
                        void loadProject();
                      }}
                    />
                  )}
                  {canManageThis && !canUpdateTask(task) && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setTaskForm({ open: true, editing: task })}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                  )}
                  {canManageThis && (
                    <Button size="sm" variant="ghost" onClick={() => setDetailTask(task)}>
                      View
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        id="timeline"
        title="Timeline"
        description="Project start, deadline, milestones, task deadlines and overdue tasks in date order."
      >
        <ProjectTimeline project={project} />
      </Section>

      <Section
        id="documents"
        title="Documents"
        description="Contracts, deliverables and files linked to this project."
      >
        <DocumentSection
          projectId={project.id}
          title="Project documents"
          description="Files linked to this project."
        />
      </Section>

      <Section id="activity" title="Activity summary" description="A snapshot of project activity.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: 'Total tasks',
              value: project.progress.totalTasks,
              icon: <ClipboardList className="h-4 w-4" aria-hidden="true" />,
            },
            {
              label: 'Completed tasks',
              value: project.progress.completedTasks,
              icon: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
            },
            {
              label: 'Open tasks',
              value: openTasks,
              icon: <Clock className="h-4 w-4" aria-hidden="true" />,
            },
            {
              label: 'Overdue tasks',
              value: project.progress.overdueTasks,
              icon: <AlertTriangle className="h-4 w-4" aria-hidden="true" />,
            },
            {
              label: 'Milestones',
              value: project.milestones.length,
              icon: <ListChecks className="h-4 w-4" aria-hidden="true" />,
            },
            {
              label: 'Completed milestones',
              value: completedMilestones,
              icon: <Flag className="h-4 w-4" aria-hidden="true" />,
            },
            {
              label: 'Team members',
              value: project.members.length + (project.projectManager ? 1 : 0),
              icon: <Users className="h-4 w-4" aria-hidden="true" />,
            },
          ].map((card) => (
            <div key={card.label} className="rounded-lg border border-line bg-surface-muted/30 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12px] font-medium uppercase tracking-[0.1em] text-muted">
                  {card.label}
                </p>
                <span className="text-ink-soft">{card.icon}</span>
              </div>
              <p className="mt-2 font-display text-2xl leading-none">{card.value}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-4 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            Progress: {progressLabel(project.progress.progress)}
          </span>
          <span>Status: {PROJECT_STATUS_LABELS[project.status]}</span>
          <span>Created by {project.createdBy.name} on {formatDate(project.createdAt)}</span>
          <span>Last updated {formatDateTime(project.updatedAt)}</span>
        </div>
      </Section>

      <ProjectFormModal
        open={projectFormOpen}
        project={project}
        onClose={() => setProjectFormOpen(false)}
        onSaved={(saved) => {
          setProjectFormOpen(false);
          setNotice(`Project "${saved.title}" was updated.`);
          void loadProject();
        }}
      />

      <ProjectTeamModal
        open={teamOpen}
        projectId={project.id}
        projectTitle={project.title}
        projectManagerId={project.projectManagerId}
        members={project.members}
        onClose={() => setTeamOpen(false)}
        onSaved={() => {
          setTeamOpen(false);
          setNotice('Project team was updated.');
          void loadProject();
        }}
      />

      <MilestoneFormModal
        open={milestoneForm.open}
        projectId={project.id}
        milestone={milestoneForm.editing}
        onClose={() => setMilestoneForm({ open: false, editing: null })}
        onSaved={(saved, created) => {
          setMilestoneForm({ open: false, editing: null });
          setNotice(created ? `Milestone "${saved.title}" was created.` : `Milestone "${saved.title}" was updated.`);
          void loadProject();
        }}
      />

      <TaskFormModal
        open={taskForm.open}
        task={taskForm.editing}
        fixedProject={{ id: project.id, title: project.title }}
        initialMilestoneId={taskForm.milestoneId}
        onClose={() => setTaskForm({ open: false, editing: null })}
        onSaved={(saved, created) => {
          setTaskForm({ open: false, editing: null });
          setNotice(created ? `Task "${saved.title}" was created.` : `Task "${saved.title}" was updated.`);
          void loadProject();
        }}
      />

      <TaskDetailsModal
        open={detailTask !== null}
        task={detailTask}
        canManage={canManageThis}
        onClose={() => setDetailTask(null)}
        onEdit={(task) => {
          setDetailTask(null);
          setTaskForm({ open: true, editing: task });
        }}
        onChanged={(updated) => {
          setDetailTask(updated);
          void loadProject();
        }}
      />
    </div>
  );
}
