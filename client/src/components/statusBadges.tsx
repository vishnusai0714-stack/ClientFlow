import { Badge } from './ui/Badge';
import {
  DOCUMENT_CATEGORY_LABELS,
  CLIENT_STATUS_LABELS,
  COMMUNICATION_TYPE_LABELS,
  ENQUIRY_STATUS_LABELS,
  FOLLOW_UP_PRIORITY_LABELS,
  FOLLOW_UP_STATUS_LABELS,
  MILESTONE_STATUS_LABELS,
  PROJECT_PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type ClientStatus,
  type DocumentCategory,
  type CommunicationType,
  type EnquiryStatus,
  type FollowUpPriority,
  type FollowUpStatus,
  type MilestoneStatus,
  type ProjectPriority,
  type ProjectStatus,
  type TaskPriority,
  type TaskStatus,
} from '../types';

type Tone = 'neutral' | 'brand' | 'success' | 'danger' | 'warning';

const enquiryTones: Record<EnquiryStatus, Tone> = {
  NEW: 'brand',
  CONTACTED: 'warning',
  QUALIFIED: 'success',
  PROPOSAL_SENT: 'warning',
  CONVERTED: 'success',
  LOST: 'danger',
};

export function EnquiryStatusBadge({ status }: { status: EnquiryStatus }) {
  return <Badge tone={enquiryTones[status]}>{ENQUIRY_STATUS_LABELS[status]}</Badge>;
}

const clientTones: Record<ClientStatus, Tone> = {
  ACTIVE: 'success',
  INACTIVE: 'warning',
  ARCHIVED: 'neutral',
};

export function ClientStatusBadge({ status }: { status: ClientStatus }) {
  return <Badge tone={clientTones[status]}>{CLIENT_STATUS_LABELS[status]}</Badge>;
}

// ---------- Follow-ups ----------

const followUpStatusTones: Record<FollowUpStatus, Tone> = {
  PENDING: 'neutral',
  IN_PROGRESS: 'brand',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
};

export function FollowUpStatusBadge({ status }: { status: FollowUpStatus }) {
  return <Badge tone={followUpStatusTones[status]}>{FOLLOW_UP_STATUS_LABELS[status]}</Badge>;
}

const priorityTones: Record<FollowUpPriority, Tone> = {
  LOW: 'neutral',
  MEDIUM: 'brand',
  HIGH: 'warning',
  URGENT: 'danger',
};

export function FollowUpPriorityBadge({ priority }: { priority: FollowUpPriority }) {
  return <Badge tone={priorityTones[priority]}>{FOLLOW_UP_PRIORITY_LABELS[priority]}</Badge>;
}

export type FollowUpDueState = 'overdue' | 'today' | 'upcoming' | 'completed' | 'cancelled';

export function followUpDueState(followUp: {
  status: FollowUpStatus;
  scheduledAt: string;
}): FollowUpDueState {
  if (followUp.status === 'COMPLETED') return 'completed';
  if (followUp.status === 'CANCELLED') return 'cancelled';
  const now = new Date();
  const scheduled = new Date(followUp.scheduledAt);
  if (scheduled.getTime() < now.getTime()) return 'overdue';
  const sameDay =
    scheduled.getFullYear() === now.getFullYear() &&
    scheduled.getMonth() === now.getMonth() &&
    scheduled.getDate() === now.getDate();
  return sameDay ? 'today' : 'upcoming';
}

const dueTones: Record<FollowUpDueState, Tone> = {
  overdue: 'danger',
  today: 'warning',
  upcoming: 'brand',
  completed: 'success',
  cancelled: 'neutral',
};

const dueLabels: Record<FollowUpDueState, string> = {
  overdue: 'Overdue',
  today: 'Due today',
  upcoming: 'Upcoming',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export function FollowUpDueBadge({
  followUp,
}: {
  followUp: { status: FollowUpStatus; scheduledAt: string };
}) {
  const state = followUpDueState(followUp);
  if (state === 'completed' || state === 'cancelled') return null;
  return <Badge tone={dueTones[state]}>{dueLabels[state]}</Badge>;
}

// ---------- Communications ----------

const communicationTones: Record<CommunicationType, Tone> = {
  PHONE_CALL: 'brand',
  EMAIL: 'neutral',
  MEETING: 'warning',
  WHATSAPP: 'success',
  VIDEO_CALL: 'brand',
  OTHER: 'neutral',
};

export function CommunicationTypeBadge({ type }: { type: CommunicationType }) {
  return <Badge tone={communicationTones[type]}>{COMMUNICATION_TYPE_LABELS[type]}</Badge>;
}

// ---------- Projects, milestones and tasks ----------

const projectStatusTones: Record<ProjectStatus, Tone> = {
  PLANNING: 'neutral',
  IN_PROGRESS: 'brand',
  UNDER_REVIEW: 'warning',
  COMPLETED: 'success',
  ON_HOLD: 'warning',
  CANCELLED: 'neutral',
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return <Badge tone={projectStatusTones[status]}>{PROJECT_STATUS_LABELS[status]}</Badge>;
}

const projectPriorityTones: Record<ProjectPriority, Tone> = {
  LOW: 'neutral',
  MEDIUM: 'brand',
  HIGH: 'warning',
  URGENT: 'danger',
};

export function ProjectPriorityBadge({ priority }: { priority: ProjectPriority }) {
  return <Badge tone={projectPriorityTones[priority]}>{PROJECT_PRIORITY_LABELS[priority]}</Badge>;
}

const milestoneStatusTones: Record<MilestoneStatus, Tone> = {
  NOT_STARTED: 'neutral',
  IN_PROGRESS: 'brand',
  COMPLETED: 'success',
  BLOCKED: 'danger',
};

export function MilestoneStatusBadge({ status }: { status: MilestoneStatus }) {
  return <Badge tone={milestoneStatusTones[status]}>{MILESTONE_STATUS_LABELS[status]}</Badge>;
}

const taskStatusTones: Record<TaskStatus, Tone> = {
  TODO: 'neutral',
  IN_PROGRESS: 'brand',
  IN_REVIEW: 'warning',
  COMPLETED: 'success',
  BLOCKED: 'danger',
};

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return <Badge tone={taskStatusTones[status]}>{TASK_STATUS_LABELS[status]}</Badge>;
}

const taskPriorityTones: Record<TaskPriority, Tone> = {
  LOW: 'neutral',
  MEDIUM: 'brand',
  HIGH: 'warning',
  URGENT: 'danger',
};

export function TaskPriorityBadge({ priority }: { priority: TaskPriority }) {
  return <Badge tone={taskPriorityTones[priority]}>{TASK_PRIORITY_LABELS[priority]}</Badge>;
}

export function TaskDueBadge({ task }: { task: { status: TaskStatus; isOverdue: boolean } }) {
  if (task.status === 'COMPLETED' || !task.isOverdue) return null;
  return <Badge tone="danger">Overdue</Badge>;
}

/** Progress comes only from task records. No tasks means "Not started", not 0%. */
export function progressLabel(progress: number | null): string {
  return progress === null ? 'Not started' : `${progress}%`;
}

// ---------- Phase 5: documents ----------

const documentCategoryTones: Record<DocumentCategory, Tone> = {
  CONTRACT: 'brand',
  PROPOSAL: 'brand',
  INVOICE: 'warning',
  RECEIPT: 'success',
  DESIGN: 'brand',
  REQUIREMENT: 'neutral',
  REPORT: 'neutral',
  PRESENTATION: 'warning',
  REFERENCE: 'neutral',
  DELIVERABLE: 'success',
  OTHER: 'neutral',
};

export function DocumentCategoryBadge({ category }: { category: DocumentCategory }) {
  return <Badge tone={documentCategoryTones[category]}>{DOCUMENT_CATEGORY_LABELS[category]}</Badge>;
}
