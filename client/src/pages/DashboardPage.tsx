import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CirclePause,
  FileSpreadsheet,
  ClipboardList,
  Clock,
  FileText,
  FolderKanban,
  Inbox,
  ListChecks,
  MessagesSquare,
  Plus,
  ShieldCheck,
  Target,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, getErrorMessage } from '../lib/api';
import { formatDate, formatDateTime, formatFileSize, formatTime } from '../lib/format';
import type { DashboardSummary, TrendPoint } from '../types';
import { CHART_COLORS, ChartCard, TrendLineChart } from '../components/analytics/Charts';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import {
  CommunicationTypeBadge,
  DocumentCategoryBadge,
  EnquiryStatusBadge,
  FollowUpDueBadge,
  FollowUpPriorityBadge,
} from '../components/statusBadges';

interface StatCardProps {
  label: string;
  value: number;
  icon: ReactNode;
  hint: string;
  to: string;
}

function statAccent(label: string): string {
  const text = label.toLowerCase();
  if (/overdue|blocked|cancel/.test(text)) return 'border-danger/20 bg-danger-soft text-danger';
  if (/completed|converted|active clients/.test(text)) {
    return 'border-success/20 bg-success-soft text-success';
  }
  if (/pending|due today|qualified|review|on hold/.test(text)) {
    return 'border-warning/20 bg-warning-soft text-warning';
  }
  if (/new enquiries|upcoming/.test(text)) return 'border-info/20 bg-info-soft text-info';
  return 'border-brand/20 bg-brand-soft text-brand-dark';
}

function StatCard({ label, value, icon, hint, to }: StatCardProps) {
  return (
    <Link
      to={to}
      className="group rounded-lg border border-line bg-surface p-5 shadow-subtle transition-colors hover:border-line-strong hover:bg-surface-muted/30"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">{label}</p>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${statAccent(label)}`}
        >
          {icon}
        </span>
      </div>
      <p className="mt-3 font-display text-3xl leading-none">{value}</p>
      <p className="mt-2.5 text-[13px] text-muted">{hint}</p>
    </Link>
  );
}

function mergeTrends(
  first: TrendPoint[],
  second: TrendPoint[],
  firstKey: string,
  secondKey: string,
): Array<Record<string, string | number>> {
  return first.map((point, index) => ({
    bucket: point.bucket,
    [firstKey]: point.count,
    [secondKey]: second[index]?.count ?? 0,
  }));
}

const DEADLINE_KIND_LABELS: Record<string, string> = {
  PROJECT: 'Project',
  TASK: 'Task',
  FOLLOW_UP: 'Follow-up',
};

const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  ENQUIRY: 'Enquiry',
  PROJECT: 'Project',
  TASK: 'Task',
  DOCUMENT: 'Document',
  COMMUNICATION: 'Communication',
};

export function DashboardPage() {
  const { user, can } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<DashboardSummary>('/api/dashboard/summary');
      setSummary(result);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  if (!user) return null;
  const firstName = user.name.split(/\s+/)[0] ?? user.name;
  const canManageEnquiries = can('enquiries:manage');
  const canManageClients = can('clients:manage');
  const canManageFollowUps = can('follow-ups:manage');
  const canManageProjects = can('projects:manage');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Dashboard</p>
          <h1 className="mt-1 font-display text-3xl">Welcome back, {firstName}.</h1>
          <p className="mt-2 max-w-2xl text-[15px] text-muted">
            A live view of your clients, enquiry pipeline, follow-ups, projects, tasks and recent
            communication.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManageClients && (
            <Link
              to="/clients"
              className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New client
            </Link>
          )}
          {canManageEnquiries && (
            <Link
              to="/enquiries"
              className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New enquiry
            </Link>
          )}
          {canManageFollowUps && (
            <Link
              to="/follow-ups"
              className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New follow-up
            </Link>
          )}
          {canManageProjects && (
            <Link
              to="/projects"
              className="inline-flex items-center gap-2 rounded-md bg-brand px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-dark"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New project
            </Link>
          )}
        </div>
      </div>

      {error && (
        <Alert tone="error">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadSummary()}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {loading && !summary ? (
        <div className="flex items-center justify-center gap-2.5 rounded-lg border border-line bg-surface px-6 py-16 text-sm text-muted" role="status">
          <Spinner className="h-4 w-4 text-brand" />
          Loading dashboard…
        </div>
      ) : summary ? (
        <>
          <div className="space-y-2.5">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
              Clients and enquiries
            </h2>
            <section aria-label="Client and enquiry figures" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              <StatCard
                label="Total clients"
                value={summary.totalClients}
                hint="All clients except archived"
                icon={<Building2 className="h-4 w-4" aria-hidden="true" />}
                to="/clients"
              />
              <StatCard
                label="Active clients"
                value={summary.activeClients}
                hint="Clients with active status"
                icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                to="/clients"
              />
              <StatCard
                label="Total enquiries"
                value={summary.totalEnquiries}
                hint="All enquiries except archived"
                icon={<Inbox className="h-4 w-4" aria-hidden="true" />}
                to="/enquiries"
              />
              <StatCard
                label="New enquiries"
                value={summary.newEnquiries}
                hint="Waiting for first contact"
                icon={<Inbox className="h-4 w-4" aria-hidden="true" />}
                to="/enquiries"
              />
              <StatCard
                label="Qualified enquiries"
                value={summary.qualifiedEnquiries}
                hint="Ready for a proposal or conversion"
                icon={<Target className="h-4 w-4" aria-hidden="true" />}
                to="/enquiries"
              />
              <StatCard
                label="Converted enquiries"
                value={summary.convertedEnquiries}
                hint="Enquiries that became clients"
                icon={<ArrowRightLeft className="h-4 w-4" aria-hidden="true" />}
                to="/enquiries"
              />
              <StatCard
                label="Conversion rate"
                value={summary.conversionRate}
                hint="Percent of non-archived enquiries converted"
                icon={<Target className="h-4 w-4" aria-hidden="true" />}
                to="/analytics?section=enquiries"
              />
            </section>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
              Follow-up reminders
            </h2>
            <section aria-label="Follow-up figures" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <StatCard
                label="Due today"
                value={summary.followUpsDueToday}
                hint="Open follow-ups scheduled today"
                icon={<CalendarDays className="h-4 w-4" aria-hidden="true" />}
                to="/follow-ups?scope=today"
              />
              <StatCard
                label="Overdue"
                value={summary.followUpsOverdue}
                hint="Open and past the scheduled time"
                icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
                to="/follow-ups?scope=overdue"
              />
              <StatCard
                label="Upcoming"
                value={summary.followUpsUpcoming}
                hint="Open follow-ups after today"
                icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
                to="/follow-ups?scope=upcoming"
              />
              <StatCard
                label="Completed"
                value={summary.followUpsCompleted}
                hint="Follow-ups marked complete"
                icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                to="/follow-ups?scope=completed"
              />
              <StatCard
                label="Assigned to me"
                value={summary.followUpsAssignedToMe}
                hint="Open follow-ups assigned to you"
                icon={<UserRound className="h-4 w-4" aria-hidden="true" />}
                to="/follow-ups?assignedToId=me"
              />
              <StatCard
                label="Pending follow-ups"
                value={summary.pendingFollowUps}
                hint="Open follow-ups (pending or in progress)"
                icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
                to="/follow-ups"
              />
            </section>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
              Projects
            </h2>
            <section aria-label="Project figures" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Total projects"
                value={summary.totalProjects}
                hint="All projects except archived"
                icon={<FolderKanban className="h-4 w-4" aria-hidden="true" />}
                to="/projects"
              />
              <StatCard
                label="Active projects"
                value={summary.activeProjects}
                hint="Projects in progress"
                icon={<Clock className="h-4 w-4" aria-hidden="true" />}
                to="/projects"
              />
              <StatCard
                label="Under review"
                value={summary.projectsUnderReview}
                hint="Waiting for client or internal review"
                icon={<ListChecks className="h-4 w-4" aria-hidden="true" />}
                to="/projects"
              />
              <StatCard
                label="Completed projects"
                value={summary.completedProjects}
                hint="Projects marked complete"
                icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                to="/projects"
              />
              <StatCard
                label="On hold"
                value={summary.onHoldProjects}
                hint="Projects paused for now"
                icon={<CirclePause className="h-4 w-4" aria-hidden="true" />}
                to="/projects"
              />
              <StatCard
                label="Overdue projects"
                value={summary.overdueProjects}
                hint="Open and past the deadline"
                icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
                to="/projects?scope=overdue"
              />
              <StatCard
                label="Upcoming deadlines"
                value={summary.upcomingDeadlines}
                hint="Deadline in the next 7 days"
                icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
                to="/projects?scope=upcoming"
              />
            </section>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
              Documents and notifications
            </h2>
            <section aria-label="Document and notification figures" className="grid gap-4 sm:grid-cols-2">
              <StatCard
                label="Unread notifications"
                value={summary.unreadNotifications}
                hint="Alerts waiting for you"
                icon={<Bell className="h-4 w-4" aria-hidden="true" />}
                to="/notifications"
              />
              <StatCard
                label="Recent documents"
                value={summary.recentDocuments.length}
                hint="Latest files you can access"
                icon={<FileText className="h-4 w-4" aria-hidden="true" />}
                to="/documents"
              />
            </section>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
              Tasks
            </h2>
            <section aria-label="Task figures" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Total tasks"
                value={summary.totalTasks}
                hint="Tasks in projects you can see"
                icon={<ClipboardList className="h-4 w-4" aria-hidden="true" />}
                to="/tasks"
              />
              <StatCard
                label="Completed tasks"
                value={summary.completedTasks}
                hint="Tasks marked complete"
                icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                to="/tasks?scope=completed"
              />
              <StatCard
                label="Overdue tasks"
                value={summary.overdueTasks}
                hint="Open and past the due date"
                icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
                to="/tasks?scope=overdue"
              />
              <StatCard
                label="Tasks assigned to me"
                value={summary.tasksAssignedToMe}
                hint="Open tasks assigned to you"
                icon={<UserRound className="h-4 w-4" aria-hidden="true" />}
                to="/tasks?assignedToId=me"
              />
            </section>
          </div>

          {summary.scope === 'assigned' && (
            <p className="inline-flex items-center gap-2 text-[13px] text-muted">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Figures and activity show the clients, enquiries, follow-ups, projects and tasks
              assigned to you.
            </p>
          )}

          <div className="space-y-2.5">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
              Trends · last 30 days
            </h2>
            <div className="grid gap-5 lg:grid-cols-2">
              <ChartCard
                title="Pipeline trend"
                description="Enquiries received and new clients created each day."
              >
                <TrendLineChart
                  data={mergeTrends(summary.trends.enquiryCreation, summary.trends.clientAcquisition, 'enquiries', 'clients')}
                  series={[
                    { key: 'enquiries', label: 'Enquiries', color: CHART_COLORS.brand },
                    { key: 'clients', label: 'Clients', color: CHART_COLORS.warning },
                  ]}
                  granularity="day"
                />
              </ChartCard>
              <ChartCard
                title="Delivery trend"
                description="Projects created and tasks completed each day."
              >
                <TrendLineChart
                  data={mergeTrends(summary.trends.projectCreation, summary.trends.taskCompletion, 'projects', 'tasks')}
                  series={[
                    { key: 'projects', label: 'Projects created', color: CHART_COLORS.inkSoft },
                    { key: 'tasks', label: 'Tasks completed', color: CHART_COLORS.success },
                  ]}
                  granularity="day"
                />
              </ChartCard>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <section className="rounded-lg border border-line bg-surface lg:col-span-2">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                <h2 className="font-display text-lg">Recent enquiries</h2>
                <Link
                  to="/enquiries"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              {summary.recentEnquiries.length === 0 ? (
                <EmptyState
                  icon={<Inbox className="h-5 w-5" aria-hidden="true" />}
                  title="No enquiries yet"
                  description={
                    canManageEnquiries
                      ? 'Record the first incoming opportunity to see it here.'
                      : 'Enquiries assigned to you will show here.'
                  }
                  action={
                    canManageEnquiries ? (
                      <Link
                        to="/enquiries"
                        className="inline-flex items-center gap-2 rounded-md bg-brand px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-dark"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        New enquiry
                      </Link>
                    ) : undefined
                  }
                />
              ) : (
                <ul className="divide-y divide-line">
                  {summary.recentEnquiries.map((enquiry) => (
                    <li key={enquiry.id}>
                      <Link
                        to={`/enquiries/${enquiry.id}`}
                        className="flex flex-col gap-2 px-5 py-3.5 hover:bg-canvas/60 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{enquiry.title}</p>
                          <p className="mt-0.5 truncate text-[13px] text-muted">
                            {enquiry.companyName} · {enquiry.contactName}
                            {enquiry.assignedTo ? ` · Assigned to ${enquiry.assignedTo.name}` : ' · Unassigned'}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <span className="text-[13px] text-muted">{formatDate(enquiry.receivedAt)}</span>
                          <EnquiryStatusBadge status={enquiry.status} />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
              <h2 className="font-display text-lg">Quick links</h2>
              <p className="mt-1.5 text-[13px] text-muted">Jump straight to your daily work.</p>
              <nav className="mt-4 space-y-1.5" aria-label="Quick links">
                <Link
                  to="/documents"
                  className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <FileText className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                    Document library
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </Link>
                {can('analytics:read') && (
                  <Link
                    to="/analytics"
                    className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <BarChart3 className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                      Business analytics
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                  </Link>
                )}
                {can('reports:export') && (
                  <Link
                    to="/reports"
                    className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <FileSpreadsheet className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                      Report centre (CSV / PDF)
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                  </Link>
                )}
                <Link
                  to="/notifications"
                  className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Bell className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                    Notifications and reminders
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </Link>
                <Link
                  to="/projects"
                  className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <FolderKanban className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                    Projects and delivery
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </Link>
                <Link
                  to="/tasks"
                  className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <ClipboardList className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                    Tasks and deadlines
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </Link>
                <Link
                  to="/follow-ups"
                  className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <CalendarClock className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                    Follow-ups and reminders
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </Link>
                <Link
                  to="/communications"
                  className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <MessagesSquare className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                    Communication history
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </Link>
                <Link
                  to="/clients"
                  className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Building2 className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                    Client directory
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </Link>
                <Link
                  to="/enquiries"
                  className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Inbox className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                    Enquiry pipeline
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </Link>
                {can('users:read') && (
                  <Link
                    to="/users"
                    className="flex items-center justify-between gap-3 rounded-md border border-line px-3.5 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-surface-muted/60"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ShieldCheck className="h-4 w-4 text-ink-soft" aria-hidden="true" />
                      Team accounts
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                  </Link>
                )}
              </nav>
              <div className="mt-5 border-t border-line pt-4 text-[13px] text-muted">
                Signed in as <span className="font-medium text-ink-soft">{user.name}</span> ({user.email})
              </div>
            </section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-lg border border-line bg-surface">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                <div>
                  <h2 className="font-display text-lg">Upcoming deadlines</h2>
                  <p className="mt-0.5 text-[13px] text-muted">Projects and tasks due in the next 7 days.</p>
                </div>
                <Link
                  to="/projects?scope=upcoming"
                  className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
                >
                  View projects
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              {summary.upcomingDeadlineList.length === 0 ? (
                <p className="px-5 py-8 text-sm text-muted sm:px-6">Nothing is due in the next 7 days.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {summary.upcomingDeadlineList.map((item) => (
                    <li key={`${item.kind}:${item.id}`}>
                      <Link to={item.targetPath} className="flex items-start justify-between gap-4 px-5 py-3 hover:bg-canvas/60 sm:px-6">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={item.kind === 'PROJECT' ? 'brand' : 'warning'}>
                              {DEADLINE_KIND_LABELS[item.kind] ?? item.kind}
                            </Badge>
                            <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                          </div>
                          <p className="mt-0.5 truncate text-[13px] text-muted">{item.context}</p>
                        </div>
                        <span className="shrink-0 text-[13px] text-ink-soft">{formatDate(item.date)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-line bg-surface">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                <div>
                  <h2 className="font-display text-lg">Overdue work</h2>
                  <p className="mt-0.5 text-[13px] text-muted">Overdue projects, tasks and follow-ups.</p>
                </div>
                <Link
                  to="/tasks?scope=overdue"
                  className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
                >
                  View tasks
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              {summary.overdueWork.length === 0 ? (
                <p className="px-5 py-8 text-sm text-muted sm:px-6">No overdue work. Good job.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {summary.overdueWork.map((item) => (
                    <li key={`${item.kind}:${item.id}`}>
                      <Link to={item.targetPath} className="flex items-start justify-between gap-4 px-5 py-3 hover:bg-canvas/60 sm:px-6">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="danger">{DEADLINE_KIND_LABELS[item.kind] ?? item.kind}</Badge>
                            <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                          </div>
                          <p className="mt-0.5 truncate text-[13px] text-muted">{item.context}</p>
                        </div>
                        <span className="shrink-0 text-[13px] text-danger">{formatDate(item.dueAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="rounded-lg border border-line bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-display text-lg">Recent activity</h2>
                <p className="mt-0.5 text-[13px] text-muted">Latest enquiries, projects, tasks, documents and communications.</p>
              </div>
            </div>
            {summary.recentActivity.length === 0 ? (
              <p className="px-5 py-8 text-sm text-muted sm:px-6">New activity will appear here.</p>
            ) : (
              <ul className="divide-y divide-line">
                {summary.recentActivity.map((item) => (
                  <li key={item.id}>
                    <Link to={item.targetPath} className="flex flex-col gap-1.5 px-5 py-3 hover:bg-canvas/60 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <Activity className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                          <p className="mt-0.5 truncate text-[13px] text-muted">{item.description}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge tone="neutral">{ACTIVITY_TYPE_LABELS[item.type] ?? item.type}</Badge>
                        <span className="text-[12px] text-muted">{formatDateTime(item.at)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-lg border border-line bg-surface">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                <div>
                  <h2 className="font-display text-lg">Recent notifications</h2>
                  <p className="mt-0.5 text-[13px] text-muted">Your latest alerts and reminders.</p>
                </div>
                <Link
                  to="/notifications"
                  className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              {summary.recentNotifications.length === 0 ? (
                <p className="px-5 py-8 text-sm text-muted sm:px-6">
                  No notifications yet. Assignments and reminders will show here.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {summary.recentNotifications.map((item) => {
                    const content = (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!item.isRead && (
                            <span className="h-2 w-2 rounded-full bg-brand" aria-label="Unread" />
                          )}
                          <p className="text-sm font-medium text-ink">{item.title}</p>
                        </div>
                        <p className="mt-0.5 text-[13px] text-ink-soft">{item.message}</p>
                        <p className="mt-1 text-[12px] text-muted">
                          {formatDateTime(item.createdAt)}
                          {!item.entityAvailable && ' · related record not available'}
                        </p>
                      </>
                    );
                    return (
                      <li key={item.id}>
                        {item.entityAvailable && item.targetPath ? (
                          <Link
                            to={item.targetPath}
                            className="block px-5 py-3.5 hover:bg-canvas/60 sm:px-6"
                          >
                            {content}
                          </Link>
                        ) : (
                          <div className="px-5 py-3.5 sm:px-6">{content}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-line bg-surface">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                <div>
                  <h2 className="font-display text-lg">Recent documents</h2>
                  <p className="mt-0.5 text-[13px] text-muted">The latest files you can access.</p>
                </div>
                <Link
                  to="/documents"
                  className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              {summary.recentDocuments.length === 0 ? (
                <p className="px-5 py-8 text-sm text-muted sm:px-6">
                  No documents yet. Upload a contract, proposal or deliverable to see it here.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {summary.recentDocuments.map((doc) => (
                    <li key={doc.id}>
                      <Link
                        to={`/documents?document=${doc.id}`}
                        className="flex flex-col gap-2 px-5 py-3.5 hover:bg-canvas/60 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{doc.name}</p>
                          <p className="mt-0.5 truncate text-[13px] text-muted">
                            {doc.uploadedBy.name} · {formatDate(doc.createdAt)} ·{' '}
                            {formatFileSize(doc.fileSize)} · v{doc.latestVersionNumber}
                          </p>
                        </div>
                        <DocumentCategoryBadge category={doc.category} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-lg border border-line bg-surface">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                <div>
                  <h2 className="font-display text-lg">My follow-ups</h2>
                  <p className="mt-0.5 text-[13px] text-muted">Open items assigned to you, soonest first.</p>
                </div>
                <Link
                  to="/follow-ups?assignedToId=me"
                  className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              {summary.myFollowUps.length === 0 ? (
                <p className="px-5 py-8 text-sm text-muted sm:px-6">
                  No open follow-ups are assigned to you.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {summary.myFollowUps.map((followUp) => (
                    <li key={followUp.id}>
                      <Link
                        to={`/follow-ups/${followUp.id}`}
                        className="block px-5 py-3.5 hover:bg-canvas/60 sm:px-6"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-medium text-ink">{followUp.title}</p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <FollowUpPriorityBadge priority={followUp.priority} />
                            <FollowUpDueBadge followUp={followUp} />
                          </div>
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatDate(followUp.scheduledAt)} · {formatTime(followUp.scheduledAt)}
                          </span>
                          {(followUp.client || followUp.enquiry) && (
                            <span>
                              {followUp.client
                                ? followUp.client.companyName
                                : followUp.enquiry?.title}
                            </span>
                          )}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-line bg-surface">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                <div>
                  <h2 className="font-display text-lg">Recent communication activity</h2>
                  <p className="mt-0.5 text-[13px] text-muted">The latest logged interactions.</p>
                </div>
                <Link
                  to="/communications"
                  className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              {summary.recentCommunications.length === 0 ? (
                <p className="px-5 py-8 text-sm text-muted sm:px-6">
                  No communication records yet. Log a call, email or meeting from a client or
                  enquiry page.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {summary.recentCommunications.map((item) => (
                    <li key={item.id} className="px-5 py-3.5 sm:px-6">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CommunicationTypeBadge type={item.type} />
                        <p className="text-sm font-medium text-ink">{item.subject}</p>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                        <span>{formatDateTime(item.communicatedAt)}</span>
                        {item.client ? (
                          <Link
                            to={`/clients/${item.client.id}`}
                            className="hover:text-brand hover:underline"
                          >
                            {item.client.companyName}
                          </Link>
                        ) : item.enquiry ? (
                          <Link
                            to={`/enquiries/${item.enquiry.id}`}
                            className="hover:text-brand hover:underline"
                          >
                            {item.enquiry.title}
                          </Link>
                        ) : null}
                        <span>Logged by {item.createdBy.name}</span>
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
