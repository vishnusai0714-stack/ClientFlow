import { formatDate } from '../../lib/format';
import {
  MILESTONE_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
  type ProjectDetail,
} from '../../types';
import { Badge } from '../ui/Badge';

type Tone = 'neutral' | 'brand' | 'success' | 'danger' | 'warning';

interface TimelineEvent {
  key: string;
  date: string;
  kind: string;
  title: string;
  detail: string;
  tone: Tone;
}

const dotTone: Record<Tone, string> = {
  neutral: 'border-line-strong bg-surface-muted',
  brand: 'border-brand/40 bg-brand',
  success: 'border-success/40 bg-success',
  danger: 'border-danger/40 bg-danger',
  warning: 'border-warning/40 bg-warning',
};

/** Clean vertical timeline. No chart library is used. */
export function ProjectTimeline({ project }: { project: ProjectDetail }) {
  const now = Date.now();
  const closed = project.status === 'COMPLETED' || project.status === 'CANCELLED';
  const events: TimelineEvent[] = [];

  events.push({
    key: 'project-start',
    date: project.startDate,
    kind: 'Project',
    title: 'Project start',
    detail: `${project.title} begins`,
    tone: 'brand',
  });

  const deadlinePassed = new Date(project.deadline).getTime() < now && !closed;
  events.push({
    key: 'project-deadline',
    date: project.deadline,
    kind: 'Project',
    title: 'Project deadline',
    detail: `Status: ${PROJECT_STATUS_LABELS[project.status]}`,
    tone: deadlinePassed ? 'danger' : closed ? 'success' : 'warning',
  });

  for (const milestone of project.milestones) {
    const tone: Tone =
      milestone.status === 'COMPLETED'
        ? 'success'
        : milestone.status === 'BLOCKED'
          ? 'danger'
          : milestone.status === 'IN_PROGRESS'
            ? 'brand'
            : 'neutral';
    events.push({
      key: `milestone-${milestone.id}`,
      date: milestone.dueDate,
      kind: 'Milestone',
      title: milestone.title,
      detail: `${MILESTONE_STATUS_LABELS[milestone.status]} · ${milestone.progress.progress === null ? 'Not started' : `${milestone.progress.progress}%`}`,
      tone,
    });
  }

  for (const task of project.tasks) {
    const tone: Tone =
      task.status === 'COMPLETED' ? 'success' : task.isOverdue ? 'danger' : 'brand';
    events.push({
      key: `task-${task.id}`,
      date: task.dueDate,
      kind: task.isOverdue ? 'Overdue task' : 'Task deadline',
      title: task.title,
      detail: task.assignedTo ? `Assigned to ${task.assignedTo.name}` : 'Unassigned',
      tone,
    });
  }

  events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-brand" aria-hidden="true" /> Start or active deadline
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" /> Project deadline
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" /> Completed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-danger" aria-hidden="true" /> Overdue or blocked
        </span>
      </div>

      <ol className="relative space-y-0 border-l border-line pl-5">
        {events.map((event) => (
          <li key={event.key} className="relative pb-5 last:pb-0">
            <span
              className={`absolute -left-[1.6rem] top-1 h-3 w-3 rounded-full border-2 ${dotTone[event.tone]}`}
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <div>
                  <Badge tone={event.tone}>{event.kind}</Badge>
                </div>
                <p className="mt-1 text-sm font-medium text-ink">{event.title}</p>
                <p className="text-[13px] text-muted">{event.detail}</p>
              </div>
              <p className="shrink-0 text-[13px] whitespace-nowrap text-ink-soft">
                {formatDate(event.date)}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
