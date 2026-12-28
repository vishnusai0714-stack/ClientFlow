import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { api, getErrorMessage } from '../../lib/api';
import { formatCurrency, formatDate } from '../../lib/format';
import {
  ENQUIRY_SOURCE_LABELS,
  ENQUIRY_STATUS_LABELS,
  PROJECT_PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type ClientAnalytics,
  type EnquiryAnalytics,
  type FinancialAnalytics,
  type OverviewAnalytics,
  type ProjectAnalytics,
  type TeamAnalytics,
  type TrendPoint,
} from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Select } from '../ui/Input';
import { Spinner } from '../ui/Spinner';
import {
  CHART_COLORS,
  CategoryBarChart,
  ChartCard,
  TrendLineChart,
  formatMoneyValue,
  type CategoryDatum,
} from './Charts';

function useSectionData<T>(path: string, query: string) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api<T>(`${path}?${query}`)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, query, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  return { data, loading, error, reload };
}

function LoadingBlock({ label = 'Loading analytics…' }: { label?: string }) {
  return (
    <div
      className="flex items-center justify-center gap-2.5 rounded-lg border border-line bg-surface px-6 py-16 text-sm text-muted"
      role="status"
    >
      <Spinner className="h-4 w-4 text-brand" />
      {label}
    </div>
  );
}

function ErrorBlock({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert tone="error">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span>{message}</span>
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </Alert>
  );
}

function StatTile({
  label,
  value,
  hint,
  to,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  to?: string;
}) {
  const inner = (
    <>
      <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">{label}</p>
      <p className="mt-2 font-display text-2xl leading-none">{value}</p>
      {hint && <p className="mt-2 text-[12px] text-muted">{hint}</p>}
    </>
  );
  const className =
    'block rounded-lg border border-line bg-surface p-4 transition-colors' +
    (to ? ' hover:border-line-strong hover:bg-surface-muted/40' : '');
  return to ? (
    <Link to={to} className={className}>
      {inner}
    </Link>
  ) : (
    <div className={className}>{inner}</div>
  );
}

function StatGroup({
  title,
  children,
  columns = 'lg:grid-cols-4',
}: {
  title: string;
  children: ReactNode;
  columns?: string;
}) {
  return (
    <div className="space-y-2.5">
      <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">{title}</h3>
      <div className={`grid gap-4 sm:grid-cols-2 ${columns}`}>{children}</div>
    </div>
  );
}

function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
}

function toLineData(points: TrendPoint[]): Array<Record<string, string | number>> {
  return points.map((point) => ({ bucket: point.bucket, count: point.count }));
}

const countSeries = (key = 'count', label = 'Count', color: string = CHART_COLORS.brand) => [
  { key, label, color },
];

function FormulaNote({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-surface-muted/50 px-4 py-3 text-[13px] text-ink-soft">
      {children}
    </div>
  );
}

// ---------- Overview ----------

export function OverviewSection({ query }: { query: string }) {
  const { data, loading, error, reload } = useSectionData<OverviewAnalytics>(
    '/api/analytics/overview',
    query,
  );
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} onRetry={reload} />;
  if (!data) return null;

  const o = data.overview;
  const granularity = data.range.bucket;

  return (
    <div className="space-y-6">
      <StatGroup title="Clients" columns="lg:grid-cols-2">
        <StatTile label="Total clients" value={o.totalClients} hint="Non-archived clients created in the period" to="/clients" />
        <StatTile label="Active clients" value={o.activeClients} hint="Clients with active status" to="/clients" />
      </StatGroup>

      <StatGroup title="Enquiries" columns="lg:grid-cols-5">
        <StatTile label="Total enquiries" value={o.totalEnquiries} hint="Received in the period" to="/enquiries" />
        <StatTile label="New enquiries" value={o.newEnquiries} hint="Status New" to="/enquiries" />
        <StatTile label="Qualified enquiries" value={o.qualifiedEnquiries} hint="Status Qualified" to="/enquiries" />
        <StatTile label="Converted enquiries" value={o.convertedEnquiries} hint="Status Converted" to="/enquiries" />
        <StatTile label="Conversion rate" value={formatPct(o.conversionRate)} hint="Converted / total × 100" />
      </StatGroup>

      <StatGroup title="Projects" columns="lg:grid-cols-4">
        <StatTile label="Total projects" value={o.totalProjects} hint="Created in the period" to="/projects" />
        <StatTile label="Active projects" value={o.activeProjects} hint="Status In progress" to="/projects" />
        <StatTile label="Completed projects" value={o.completedProjects} hint="Status Completed" to="/projects" />
        <StatTile label="Overdue projects" value={o.overdueProjects} hint="Open and past the deadline" to="/projects?scope=overdue" />
      </StatGroup>

      <StatGroup title="Tasks and follow-ups" columns="lg:grid-cols-5">
        <StatTile label="Total tasks" value={o.totalTasks} hint="Created in the period" to="/tasks" />
        <StatTile label="Completed tasks" value={o.completedTasks} hint="Status Completed" to="/tasks?scope=completed" />
        <StatTile label="Overdue tasks" value={o.overdueTasks} hint="Open and past the due date" to="/tasks?scope=overdue" />
        <StatTile label="Pending follow-ups" value={o.pendingFollowUps} hint="Open (Pending or In progress)" to="/follow-ups" />
        <StatTile label="Overdue follow-ups" value={o.overdueFollowUps} hint="Open and past the scheduled time" to="/follow-ups?scope=overdue" />
      </StatGroup>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard title="Enquiry creation trend" description="Enquiries received in each period.">
          <TrendLineChart
            data={toLineData(data.trends.enquiryCreation)}
            series={countSeries('count', 'Enquiries', CHART_COLORS.brand)}
            granularity={granularity}
          />
        </ChartCard>
        <ChartCard title="Client acquisition trend" description="Clients created in each period.">
          <TrendLineChart
            data={toLineData(data.trends.clientAcquisition)}
            series={countSeries('count', 'Clients', CHART_COLORS.inkSoft)}
            granularity={granularity}
          />
        </ChartCard>
        <ChartCard title="Project creation trend" description="Projects created in each period.">
          <TrendLineChart
            data={toLineData(data.trends.projectCreation)}
            series={countSeries('count', 'Projects created', CHART_COLORS.warning)}
            granularity={granularity}
          />
        </ChartCard>
        <ChartCard title="Project completion trend" description="Projects completed in each period.">
          <TrendLineChart
            data={toLineData(data.trends.projectCompletion)}
            series={countSeries('count', 'Projects completed', CHART_COLORS.success)}
            granularity={granularity}
          />
        </ChartCard>
        <ChartCard title="Task completion trend" description="Tasks completed in each period.">
          <TrendLineChart
            data={toLineData(data.trends.taskCompletion)}
            series={countSeries('count', 'Tasks completed', CHART_COLORS.brandDark)}
            granularity={granularity}
          />
        </ChartCard>
        <ChartCard
          title="Budget and recorded cost trend"
          description="Estimated budget and actual recorded cost of projects created in each period."
          footnote="Estimated budget is a plan, not revenue. Actual cost is a recorded cost, not income."
        >
          <TrendLineChart
            data={data.trends.budget.map((row) => ({
              bucket: row.bucket,
              estimatedBudget: row.estimatedBudget,
              actualCost: row.actualCost,
            }))}
            series={[
              { key: 'estimatedBudget', label: 'Estimated budget', color: CHART_COLORS.brand },
              { key: 'actualCost', label: 'Actual cost', color: CHART_COLORS.danger },
            ]}
            granularity={granularity}
            valueFormatter={formatMoneyValue}
          />
        </ChartCard>
      </div>

      <FormulaNote>{data.formulas.conversionRate}</FormulaNote>
    </div>
  );
}

// ---------- Clients ----------

export function ClientsSection({ query }: { query: string }) {
  const [industry, setIndustry] = useState('');
  const fullQuery = industry ? `${query}&industry=${encodeURIComponent(industry)}` : query;
  const { data, loading, error, reload } = useSectionData<ClientAnalytics>(
    '/api/analytics/clients',
    fullQuery,
  );
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} onRetry={reload} />;
  if (!data) return null;

  const s = data.summary;
  const completion = s.projectCompletionSummary;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-line bg-surface p-4 sm:p-5" aria-label="Client analytics filter">
        <Select
          label="Industry"
          value={industry}
          onChange={(event) => setIndustry(event.target.value)}
          className="sm:max-w-xs"
        >
          <option value="">All industries</option>
          {data.industries.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </Select>
      </section>

      <StatGroup title="Client overview" columns="lg:grid-cols-5">
        <StatTile label="Total clients" value={s.totalClients} hint="Non-archived, created in period" to="/clients" />
        <StatTile label="Active" value={s.activeClients} hint="Status Active" to="/clients" />
        <StatTile label="Inactive" value={s.inactiveClients} hint="Status Inactive" to="/clients" />
        <StatTile label="With active projects" value={s.clientsWithActiveProjects} hint="At least one project In progress" />
        <StatTile label="Without active projects" value={s.clientsWithoutActiveProjects} hint="No project In progress" />
      </StatGroup>

      <StatGroup title="Client project completion" columns="lg:grid-cols-4">
        <StatTile label="Projects" value={completion.totalProjects} hint="Projects of the clients above" />
        <StatTile label="Active projects" value={completion.activeProjects} hint="Status In progress" />
        <StatTile label="Completed projects" value={completion.completedProjects} hint="Status Completed" />
        <StatTile label="Completion rate" value={formatPct(completion.completionRate)} hint="Completed / total × 100" />
      </StatGroup>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard title="Clients by industry" description="Clients created in the period.">
          {data.clientsByIndustry.length === 0 ? (
            <p className="flex h-full items-center justify-center text-sm text-muted">No clients in this range.</p>
          ) : (
            <CategoryBarChart
              horizontal
              data={data.clientsByIndustry.map((row) => ({ label: row.industry, count: row.count }))}
              series={countSeries('count', 'Clients', CHART_COLORS.brand)}
            />
          )}
        </ChartCard>
        <ChartCard title="New clients over time" description="Client acquisition in the period.">
          <TrendLineChart
            data={toLineData(data.newClientsTrend)}
            series={countSeries('count', 'New clients', CHART_COLORS.brand)}
            granularity={data.range.bucket}
          />
        </ChartCard>
      </div>

      <section className="overflow-hidden rounded-lg border border-line bg-surface" aria-label="Top clients by project count">
        <div className="border-b border-line px-4 py-3 sm:px-5">
          <h3 className="font-display text-lg">Top clients by project count</h3>
          <p className="mt-0.5 text-[13px] text-muted">Based on the clients in the selected period and industry filter.</p>
        </div>
        {data.topClientsByProjectCount.length === 0 ? (
          <p className="px-4 py-8 text-sm text-muted sm:px-5">No clients match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-surface-muted/60 text-[12px] uppercase tracking-[0.08em] text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium sm:px-5">Client</th>
                  <th className="px-4 py-2.5 font-medium">Industry</th>
                  <th className="px-4 py-2.5 text-right font-medium">Projects</th>
                  <th className="px-4 py-2.5 text-right font-medium">Active</th>
                  <th className="px-4 py-2.5 text-right font-medium">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.topClientsByProjectCount.map((client) => (
                  <tr key={client.id}>
                    <td className="px-4 py-2.5 sm:px-5">
                      <Link to={`/clients/${client.id}`} className="font-medium text-brand hover:underline">
                        {client.companyName}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-ink-soft">{client.industry ?? '—'}</td>
                    <td className="px-4 py-2.5 text-right">{client.projectCount}</td>
                    <td className="px-4 py-2.5 text-right">{client.activeProjectCount}</td>
                    <td className="px-4 py-2.5 text-right">{client.completedProjectCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

// ---------- Enquiries ----------

export function EnquiriesSection({ query }: { query: string }) {
  const { data, loading, error, reload } = useSectionData<EnquiryAnalytics>(
    '/api/analytics/enquiries',
    query,
  );
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} onRetry={reload} />;
  if (!data) return null;
  const s = data.summary;

  return (
    <div className="space-y-6">
      <StatGroup title="Enquiry overview" columns="lg:grid-cols-4">
        <StatTile label="Total enquiries" value={s.totalEnquiries} hint="Received in the period, non-archived" to="/enquiries" />
        <StatTile label="New" value={s.newEnquiries} hint="Status New" to="/enquiries" />
        <StatTile label="Qualified" value={s.qualifiedEnquiries} hint="Status Qualified" to="/enquiries" />
        <StatTile label="Converted" value={s.convertedEnquiries} hint="Status Converted" to="/enquiries" />
        <StatTile label="Lost" value={s.lostEnquiries} hint="Status Lost" to="/enquiries" />
        <StatTile label="Conversion rate" value={formatPct(s.conversionRate)} hint="Converted / total × 100" />
        <StatTile
          label="Avg. time to conversion"
          value={s.averageDaysToConversion === null ? '—' : `${s.averageDaysToConversion} days`}
          hint={`${s.convertedWithConversionDate} converted enquir${s.convertedWithConversionDate === 1 ? 'y' : 'ies'} with a date`}
        />
      </StatGroup>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard title="Enquiries by status" description="Status of enquiries received in the period.">
          <CategoryBarChart
            data={data.byStatus.map((row) => ({ label: ENQUIRY_STATUS_LABELS[row.status], count: row.count }))}
            series={countSeries('count', 'Enquiries', CHART_COLORS.brand)}
          />
        </ChartCard>
        <ChartCard title="Enquiries by source" description="Where the enquiries came from.">
          <CategoryBarChart
            data={data.bySource.map((row) => ({ label: ENQUIRY_SOURCE_LABELS[row.source], count: row.count }))}
            series={countSeries('count', 'Enquiries', CHART_COLORS.warning)}
          />
        </ChartCard>
        <ChartCard title="Enquiries by requested service" description="Top 15 requested services.">
          {data.byRequestedService.length === 0 ? (
            <p className="flex h-full items-center justify-center text-sm text-muted">No enquiries in this range.</p>
          ) : (
            <CategoryBarChart
              horizontal
              data={data.byRequestedService.map((row) => ({ label: row.service, count: row.count }))}
              series={countSeries('count', 'Enquiries', CHART_COLORS.inkSoft)}
            />
          )}
        </ChartCard>
        <ChartCard title="Enquiry trend" description="Enquiries received over time.">
          <TrendLineChart
            data={toLineData(data.trend)}
            series={countSeries('count', 'Enquiries', CHART_COLORS.brand)}
            granularity={data.range.bucket}
          />
        </ChartCard>
      </div>

      <div className="space-y-2">
        <FormulaNote>{data.formulas.conversionRate}</FormulaNote>
        <FormulaNote>{data.formulas.averageTimeToConversion}</FormulaNote>
      </div>
    </div>
  );
}

// ---------- Projects and tasks ----------

export function ProjectsSection({ query }: { query: string }) {
  const { data, loading, error, reload } = useSectionData<ProjectAnalytics>(
    '/api/analytics/projects',
    query,
  );
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} onRetry={reload} />;
  if (!data) return null;
  const p = data.projects.summary;
  const t = data.tasks.summary;

  return (
    <div className="space-y-6">
      <StatGroup title="Project performance" columns="lg:grid-cols-4">
        <StatTile label="Total projects" value={p.totalProjects} hint="Created in the period" to="/projects" />
        <StatTile label="Active projects" value={p.activeProjects} hint="Status In progress" to="/projects" />
        <StatTile label="Completed projects" value={p.completedProjects} hint="Status Completed" to="/projects" />
        <StatTile label="Overdue projects" value={p.overdueProjects} hint="Open and past the deadline" to="/projects?scope=overdue" />
        <StatTile label="Approaching deadlines" value={p.approachingDeadlineProjects} hint="Deadline in the next 7 days" to="/projects?scope=upcoming" />
        <StatTile label="Avg. task completion rate" value={formatPct(p.averageTaskCompletionRate)} hint="Mean of project progress values" />
        <StatTile label="Milestone completion" value={formatPct(p.milestoneCompletionRate)} hint={`${p.completedMilestones} of ${p.totalMilestones} milestones completed`} />
      </StatGroup>

      <StatGroup title="Task performance" columns="lg:grid-cols-5">
        <StatTile label="Total tasks" value={t.totalTasks} hint="Created in the period" to="/tasks" />
        <StatTile label="Completed tasks" value={t.completedTasks} hint="Status Completed" to="/tasks?scope=completed" />
        <StatTile label="Overdue tasks" value={t.overdueTasks} hint="Open and past the due date" to="/tasks?scope=overdue" />
        <StatTile label="Open tasks" value={t.openTasks} hint="Not completed" to="/tasks?scope=open" />
        <StatTile label="Completion rate" value={formatPct(t.completionRate)} hint="Completed / total × 100" />
      </StatGroup>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard title="Projects by status" description="Projects created in the period.">
          <CategoryBarChart
            data={data.projects.byStatus.map((row) => ({ label: PROJECT_STATUS_LABELS[row.status], count: row.count }))}
            series={countSeries('count', 'Projects', CHART_COLORS.brand)}
          />
        </ChartCard>
        <ChartCard title="Projects by priority" description="Projects created in the period.">
          <CategoryBarChart
            data={data.projects.byPriority.map((row) => ({ label: PROJECT_PRIORITY_LABELS[row.priority], count: row.count }))}
            series={countSeries('count', 'Projects', CHART_COLORS.warning)}
          />
        </ChartCard>
        <ChartCard title="Tasks by status" description="Tasks created in the period.">
          <CategoryBarChart
            data={data.tasks.byStatus.map((row) => ({ label: TASK_STATUS_LABELS[row.status], count: row.count }))}
            series={countSeries('count', 'Tasks', CHART_COLORS.brandDark)}
          />
        </ChartCard>
        <ChartCard title="Tasks by priority" description="Tasks created in the period.">
          <CategoryBarChart
            data={data.tasks.byPriority.map((row) => ({ label: TASK_PRIORITY_LABELS[row.priority], count: row.count }))}
            series={countSeries('count', 'Tasks', CHART_COLORS.danger)}
          />
        </ChartCard>
        <ChartCard title="Completed tasks over time" description="Tasks completed in each period." className="lg:col-span-2">
          <TrendLineChart
            data={toLineData(data.tasks.completedTrend)}
            series={countSeries('count', 'Tasks completed', CHART_COLORS.success)}
            granularity={data.range.bucket}
          />
        </ChartCard>
      </div>

      <section className="overflow-hidden rounded-lg border border-line bg-surface" aria-label="Projects approaching deadlines">
        <div className="border-b border-line px-4 py-3 sm:px-5">
          <h3 className="font-display text-lg">Projects approaching deadlines</h3>
          <p className="mt-0.5 text-[13px] text-muted">Open projects with a deadline in the next 7 days.</p>
        </div>
        {data.projects.approachingDeadlines.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted sm:px-5">No projects are due in the next 7 days.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.projects.approachingDeadlines.map((project) => (
              <li key={project.id} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="min-w-0">
                  <Link to={`/projects/${project.id}`} className="text-sm font-medium text-ink hover:text-brand hover:underline">
                    {project.projectCode} · {project.title}
                  </Link>
                  <p className="mt-0.5 text-[13px] text-muted">
                    {project.clientName} · {PROJECT_STATUS_LABELS[project.status]} · Progress{' '}
                    {project.progress === null ? 'not started' : `${project.progress}%`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-[13px]">
                  <span className="text-muted">{formatDate(project.deadline)}</span>
                  <span className="font-medium text-warning">
                    {project.daysLeft === 0 ? 'Due today' : `${project.daysLeft} day${project.daysLeft === 1 ? '' : 's'} left`}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="overflow-hidden rounded-lg border border-line bg-surface" aria-label="Project performance summaries">
        <div className="flex flex-col gap-1 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h3 className="font-display text-lg">Project performance summaries</h3>
            <p className="mt-0.5 text-[13px] text-muted">
              Progress uses the shared task-based calculation. Showing {data.projects.projectSummaries.length} of{' '}
              {data.projects.projectSummariesTotal} projects.
            </p>
          </div>
        </div>
        {data.projects.projectSummaries.length === 0 ? (
          <p className="px-4 py-8 text-sm text-muted sm:px-5">No projects created in this range.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-surface-muted/60 text-[12px] uppercase tracking-[0.08em] text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium sm:px-5">Project</th>
                  <th className="px-4 py-2.5 font-medium">Client</th>
                  <th className="px-4 py-2.5 font-medium">Manager</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Task progress</th>
                  <th className="px-4 py-2.5 text-right font-medium">Milestones</th>
                  <th className="px-4 py-2.5 font-medium">Deadline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.projects.projectSummaries.map((project) => (
                  <tr key={project.id}>
                    <td className="px-4 py-2.5 sm:px-5">
                      <Link to={`/projects/${project.id}`} className="font-medium text-brand hover:underline">
                        {project.projectCode} · {project.title}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-ink-soft">{project.clientName}</td>
                    <td className="px-4 py-2.5 text-ink-soft">{project.managerName ?? 'Unassigned'}</td>
                    <td className="px-4 py-2.5">{PROJECT_STATUS_LABELS[project.status]}</td>
                    <td className="px-4 py-2.5 text-right">
                      {project.progress.progress === null ? 'Not started' : `${project.progress.progress}%`}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {project.milestones.completed} / {project.milestones.total}
                    </td>
                    <td className="px-4 py-2.5 text-ink-soft">{formatDate(project.deadline)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.projects.projectSummariesTruncated && (
          <p className="border-t border-line px-4 py-3 text-[13px] text-muted sm:px-5">
            Only the first 100 projects are listed. Use the project report for the full list.
          </p>
        )}
      </section>

      <FormulaNote>{data.projects.progressFormula}</FormulaNote>
    </div>
  );
}

// ---------- Team ----------

export function TeamSection({ query }: { query: string }) {
  const { data, loading, error, reload } = useSectionData<TeamAnalytics>(
    '/api/analytics/team',
    query,
  );
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} onRetry={reload} />;
  if (!data) return null;

  const workloadData: CategoryDatum[] = data.members.map((member) => ({
    label: member.name,
    openTasks: member.workload.openTasks,
    openFollowUps: member.workload.openFollowUps,
  }));

  return (
    <div className="space-y-6">
      <FormulaNote>
        {data.scope === 'self'
          ? 'You can see only your own figures. Team-wide figures are available to ADMIN and MANAGER users.'
          : 'Team-wide view of active team members. These figures are objective operational data, not an employee ranking.'}
      </FormulaNote>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard
          title="Workload distribution"
          description="Current open tasks and open follow-ups assigned to each member."
          footnote="Open items only. This is not a performance score."
        >
          {workloadData.length === 0 ? (
            <p className="flex h-full items-center justify-center text-sm text-muted">No team members found.</p>
          ) : (
            <CategoryBarChart
              horizontal
              stacked
              data={workloadData}
              series={[
                { key: 'openTasks', label: 'Open tasks', color: CHART_COLORS.brand },
                { key: 'openFollowUps', label: 'Open follow-ups', color: CHART_COLORS.warning },
              ]}
            />
          )}
        </ChartCard>

        <section className="rounded-lg border border-line bg-surface p-4 sm:p-5" aria-label="Team workload guidance">
          <h3 className="font-display text-lg">How to read these figures</h3>
          <ul className="mt-3 space-y-2 text-[13px] text-ink-soft">
            <li>• {data.notes.periodMetrics}</li>
            <li>• {data.notes.snapshotMetrics}</li>
            <li>• {data.notes.usage}</li>
          </ul>
        </section>
      </div>

      <section className="overflow-hidden rounded-lg border border-line bg-surface" aria-label="Team performance figures">
        <div className="border-b border-line px-4 py-3 sm:px-5">
          <h3 className="font-display text-lg">Team operational figures</h3>
          <p className="mt-0.5 text-[13px] text-muted">
            Period columns use the selected date range. Workload columns show the current state.
          </p>
        </div>
        {data.members.length === 0 ? (
          <p className="px-4 py-8 text-sm text-muted sm:px-5">No active team members.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-surface-muted/60 text-[12px] uppercase tracking-[0.08em] text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium sm:px-5">Member</th>
                  <th className="px-4 py-2.5 font-medium">Role</th>
                  <th className="px-4 py-2.5 text-right font-medium">Projects managed</th>
                  <th className="px-4 py-2.5 text-right font-medium">Tasks assigned</th>
                  <th className="px-4 py-2.5 text-right font-medium">Open tasks</th>
                  <th className="px-4 py-2.5 text-right font-medium">Overdue tasks</th>
                  <th className="px-4 py-2.5 text-right font-medium">Completed tasks</th>
                  <th className="px-4 py-2.5 text-right font-medium">Follow-ups completed</th>
                  <th className="px-4 py-2.5 text-right font-medium">Upcoming follow-ups</th>
                  <th className="px-4 py-2.5 text-right font-medium">Open follow-ups</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.members.map((member) => (
                  <tr key={member.id}>
                    <td className="px-4 py-2.5 font-medium text-ink sm:px-5">{member.name}</td>
                    <td className="px-4 py-2.5 text-ink-soft">{member.role.charAt(0) + member.role.slice(1).toLowerCase()}</td>
                    <td className="px-4 py-2.5 text-right">{member.projectsManaged}</td>
                    <td className="px-4 py-2.5 text-right">{member.tasksAssigned}</td>
                    <td className="px-4 py-2.5 text-right">{member.openTasks}</td>
                    <td className="px-4 py-2.5 text-right">{member.overdueTasks}</td>
                    <td className="px-4 py-2.5 text-right">{member.completedTasks}</td>
                    <td className="px-4 py-2.5 text-right">{member.followUpsCompleted}</td>
                    <td className="px-4 py-2.5 text-right">{member.upcomingFollowUps}</td>
                    <td className="px-4 py-2.5 text-right">{member.openFollowUps}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

// ---------- Financial ----------

export function FinancialSection({ query }: { query: string }) {
  const { data, loading, error, reload } = useSectionData<FinancialAnalytics>(
    '/api/analytics/financial',
    query,
  );
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} onRetry={reload} />;
  if (!data) return null;
  const s = data.summary;

  return (
    <div className="space-y-6">
      <Alert tone="info">
        <p className="text-sm font-medium">No confirmed revenue source is tracked</p>
        <p className="mt-1 text-[13px]">{data.revenue.note}</p>
      </Alert>

      <StatGroup title="Financial summary" columns="lg:grid-cols-5">
        <StatTile label="Estimated budget" value={formatCurrency(s.totalEstimatedBudget)} hint={`${s.projectsWithBudget} of ${s.totalProjects} projects have a budget`} />
        <StatTile label="Actual recorded cost" value={formatCurrency(s.totalActualCost)} hint={`${s.projectsWithActualCost} of ${s.totalProjects} projects have a cost`} />
        <StatTile label="Budget minus cost" value={formatCurrency(s.budgetVariance)} hint="Estimated budget - actual cost" />
        <StatTile label="Budget utilisation" value={formatPct(s.budgetUtilisationPercent)} hint="Actual cost / estimated budget × 100" />
        <StatTile label="Confirmed revenue" value="Not tracked" hint="No revenue records exist in ClientFlow" />
      </StatGroup>

      <ChartCard
        title="Budget by service category"
        description="Estimated budget and actual recorded cost per service category."
        footnote="Estimated budget is not revenue. Actual recorded cost is not income."
      >
        {data.budgetByServiceCategory.length === 0 ? (
          <p className="flex h-full items-center justify-center text-sm text-muted">No projects in this range.</p>
        ) : (
          <CategoryBarChart
            horizontal
            data={data.budgetByServiceCategory.map((row) => ({
              label: row.serviceCategory,
              estimatedBudget: row.estimatedBudget,
              actualCost: row.actualCost,
            }))}
            series={[
              { key: 'estimatedBudget', label: 'Estimated budget', color: CHART_COLORS.brand },
              { key: 'actualCost', label: 'Actual cost', color: CHART_COLORS.danger },
            ]}
            valueFormatter={formatMoneyValue}
          />
        )}
      </ChartCard>

      <section className="overflow-hidden rounded-lg border border-line bg-surface" aria-label="Project financial summaries">
        <div className="border-b border-line px-4 py-3 sm:px-5">
          <h3 className="font-display text-lg">Project financial summaries</h3>
          <p className="mt-0.5 text-[13px] text-muted">Projects created in the selected period.</p>
        </div>
        {data.projects.length === 0 ? (
          <p className="px-4 py-8 text-sm text-muted sm:px-5">No projects created in this range.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-surface-muted/60 text-[12px] uppercase tracking-[0.08em] text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium sm:px-5">Project</th>
                  <th className="px-4 py-2.5 font-medium">Client</th>
                  <th className="px-4 py-2.5 font-medium">Service category</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Estimated budget</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actual cost</th>
                  <th className="px-4 py-2.5 text-right font-medium">Variance</th>
                  <th className="px-4 py-2.5 text-right font-medium">Budget used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.projects.map((project) => (
                  <tr key={project.id}>
                    <td className="px-4 py-2.5 sm:px-5">
                      <Link to={`/projects/${project.id}`} className="font-medium text-brand hover:underline">
                        {project.projectCode} · {project.title}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-ink-soft">{project.clientName}</td>
                    <td className="px-4 py-2.5 text-ink-soft">{project.serviceCategory ?? '—'}</td>
                    <td className="px-4 py-2.5">{PROJECT_STATUS_LABELS[project.status]}</td>
                    <td className="px-4 py-2.5 text-right">{formatCurrency(project.estimatedBudget)}</td>
                    <td className="px-4 py-2.5 text-right">{formatCurrency(project.actualCost)}</td>
                    <td className="px-4 py-2.5 text-right">{formatCurrency(project.variance)}</td>
                    <td className="px-4 py-2.5 text-right">{formatPct(project.budgetUtilisationPercent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex justify-end">
        <Link
          to="/reports?type=financial-summary"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark"
        >
          Export financial summary
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
