export type Role = 'ADMIN' | 'MANAGER' | 'EMPLOYEE';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AssignableUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface AuthPayload {
  accessToken: string;
  user: User;
  permissions: string[];
}

export interface MePayload {
  user: User;
  permissions: string[];
  sessionId: string;
}

export interface SessionInfo {
  id: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  isCurrent: boolean;
  isActive: boolean;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface UserListResult {
  items: User[];
  meta: PaginationMeta;
}

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  ADMIN: 'Full access to the platform and user management.',
  MANAGER: 'Manages clients, enquiries and projects.',
  EMPLOYEE: 'Works on assigned clients and projects.',
};

// ---------- Phase 2: clients ----------

export type ClientStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export interface Client {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  website: string | null;
  industry: string | null;
  location: string | null;
  address: string | null;
  serviceRequirements: string | null;
  description: string | null;
  status: ClientStatus;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientAssignment {
  id: string;
  userId: string;
  createdAt: string;
  user: AssignableUser & { isActive: boolean };
  assignedBy: { id: string; name: string } | null;
}

export interface ClientDetail extends Client {
  convertedEnquiry: {
    id: string;
    title: string;
    status: EnquiryStatus;
    receivedAt: string;
    convertedAt: string | null;
  } | null;
  assignments: ClientAssignment[];
}

export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  ARCHIVED: 'Archived',
};

// ---------- Phase 2: enquiries ----------

export type EnquiryStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPOSAL_SENT' | 'CONVERTED' | 'LOST';

export type EnquirySource =
  | 'WEBSITE'
  | 'REFERRAL'
  | 'SOCIAL_MEDIA'
  | 'EMAIL'
  | 'PHONE'
  | 'DIRECT_CONTACT'
  | 'OTHER';

export interface Enquiry {
  id: string;
  title: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  requestedService: string;
  source: EnquirySource;
  description: string;
  estimatedBudget: string | null;
  expectedTimeline: string | null;
  internalNotes: string | null;
  status: EnquiryStatus;
  assignedToId: string | null;
  assignedTo: AssignableUser | null;
  convertedClientId: string | null;
  convertedClient: { id: string; companyName: string; status: ClientStatus } | null;
  receivedAt: string;
  convertedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const ENQUIRY_STATUS_LABELS: Record<EnquiryStatus, string> = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  QUALIFIED: 'Qualified',
  PROPOSAL_SENT: 'Proposal sent',
  CONVERTED: 'Converted',
  LOST: 'Lost',
};

export const ENQUIRY_SOURCES: EnquirySource[] = [
  'WEBSITE',
  'REFERRAL',
  'SOCIAL_MEDIA',
  'EMAIL',
  'PHONE',
  'DIRECT_CONTACT',
  'OTHER',
];

export const ENQUIRY_SOURCE_LABELS: Record<EnquirySource, string> = {
  WEBSITE: 'Website',
  REFERRAL: 'Referral',
  SOCIAL_MEDIA: 'Social media',
  EMAIL: 'Email',
  PHONE: 'Phone',
  DIRECT_CONTACT: 'Direct contact',
  OTHER: 'Other',
};

/** Status moves the API accepts through PATCH /enquiries/:id/status. */
export const ENQUIRY_NEXT_STATUSES: Record<EnquiryStatus, EnquiryStatus[]> = {
  NEW: ['CONTACTED', 'LOST'],
  CONTACTED: ['QUALIFIED', 'LOST'],
  QUALIFIED: ['PROPOSAL_SENT', 'LOST'],
  PROPOSAL_SENT: ['LOST'],
  CONVERTED: [],
  LOST: [],
};

export const CONVERTIBLE_ENQUIRY_STATUSES: EnquiryStatus[] = ['QUALIFIED', 'PROPOSAL_SENT'];

// ---------- Phase 3: follow-ups ----------

export type FollowUpPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type FollowUpStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface FollowUp {
  id: string;
  title: string;
  description: string | null;
  clientId: string | null;
  enquiryId: string | null;
  assignedToId: string | null;
  priority: FollowUpPriority;
  status: FollowUpStatus;
  scheduledAt: string;
  nextAction: string | null;
  createdById: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  client: { id: string; companyName: string; status: ClientStatus } | null;
  enquiry: { id: string; title: string; status: EnquiryStatus } | null;
  assignedTo: AssignableUser | null;
  createdBy: { id: string; name: string };
}

export const FOLLOW_UP_PRIORITIES: FollowUpPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export const FOLLOW_UP_PRIORITY_LABELS: Record<FollowUpPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};

export const FOLLOW_UP_STATUS_LABELS: Record<FollowUpStatus, string> = {
  PENDING: 'Pending',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const FOLLOW_UP_NEXT_STATUSES: Record<FollowUpStatus, FollowUpStatus[]> = {
  PENDING: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export interface FollowUpSummary {
  total: number;
  pending: number;
  inProgress: number;
  dueToday: number;
  upcoming: number;
  overdue: number;
  completed: number;
  cancelled: number;
  assignedToMe: number;
}

// ---------- Phase 3: communications ----------

export type CommunicationType =
  | 'PHONE_CALL'
  | 'EMAIL'
  | 'MEETING'
  | 'WHATSAPP'
  | 'VIDEO_CALL'
  | 'OTHER';

export const COMMUNICATION_TYPES: CommunicationType[] = [
  'PHONE_CALL',
  'EMAIL',
  'MEETING',
  'WHATSAPP',
  'VIDEO_CALL',
  'OTHER',
];

export const COMMUNICATION_TYPE_LABELS: Record<CommunicationType, string> = {
  PHONE_CALL: 'Phone call',
  EMAIL: 'Email',
  MEETING: 'Meeting',
  WHATSAPP: 'WhatsApp',
  VIDEO_CALL: 'Video call',
  OTHER: 'Other',
};

export interface Communication {
  id: string;
  clientId: string | null;
  enquiryId: string | null;
  type: CommunicationType;
  subject: string;
  description: string;
  communicatedAt: string;
  durationMinutes: number | null;
  participants: string | null;
  outcome: string | null;
  nextAction: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  client: { id: string; companyName: string; status: ClientStatus } | null;
  enquiry: { id: string; title: string; status: EnquiryStatus } | null;
  createdBy: { id: string; name: string };
}

// ---------- Phase 2: dashboard ----------

export interface RecentEnquiry {
  id: string;
  title: string;
  companyName: string;
  contactName: string;
  status: EnquiryStatus;
  receivedAt: string;
  assignedTo: { id: string; name: string } | null;
}

export interface DashboardFollowUp {
  id: string;
  title: string;
  status: FollowUpStatus;
  priority: FollowUpPriority;
  scheduledAt: string;
  client: { id: string; companyName: string } | null;
  enquiry: { id: string; title: string } | null;
}

export interface RecentCommunication {
  id: string;
  type: CommunicationType;
  subject: string;
  communicatedAt: string;
  client: { id: string; companyName: string } | null;
  enquiry: { id: string; title: string } | null;
  createdBy: { id: string; name: string };
}

export interface DashboardDeadline {
  kind: 'PROJECT' | 'TASK';
  id: string;
  title: string;
  context: string;
  date: string;
  targetPath: string;
}

export interface DashboardOverdue {
  kind: 'PROJECT' | 'TASK' | 'FOLLOW_UP';
  id: string;
  title: string;
  context: string;
  dueAt: string;
  targetPath: string;
}

export interface DashboardActivity {
  id: string;
  type: 'ENQUIRY' | 'PROJECT' | 'TASK' | 'DOCUMENT' | 'COMMUNICATION';
  title: string;
  description: string;
  at: string;
  targetPath: string;
}

export interface DashboardSummary {
  totalClients: number;
  activeClients: number;
  totalEnquiries: number;
  newEnquiries: number;
  qualifiedEnquiries: number;
  convertedEnquiries: number;
  conversionRate: number;
  recentEnquiries: RecentEnquiry[];
  followUpsDueToday: number;
  followUpsUpcoming: number;
  followUpsOverdue: number;
  followUpsCompleted: number;
  followUpsAssignedToMe: number;
  pendingFollowUps: number;
  myFollowUps: DashboardFollowUp[];
  recentCommunications: RecentCommunication[];
  totalProjects: number;
  activeProjects: number;
  projectsUnderReview: number;
  completedProjects: number;
  onHoldProjects: number;
  overdueProjects: number;
  upcomingDeadlines: number;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  tasksAssignedToMe: number;
  unreadNotifications: number;
  recentNotifications: NotificationItem[];
  recentDocuments: DocumentItem[];
  trends: {
    enquiryCreation: TrendPoint[];
    clientAcquisition: TrendPoint[];
    projectCreation: TrendPoint[];
    taskCompletion: TrendPoint[];
  };
  upcomingDeadlineList: DashboardDeadline[];
  overdueWork: DashboardOverdue[];
  recentActivity: DashboardActivity[];
  scope: 'all' | 'assigned';
}

// ---------- Phase 4: projects, milestones, tasks ----------

export type ProjectStatus =
  | 'PLANNING'
  | 'IN_PROGRESS'
  | 'UNDER_REVIEW'
  | 'COMPLETED'
  | 'ON_HOLD'
  | 'CANCELLED';

export const PROJECT_STATUSES: ProjectStatus[] = [
  'PLANNING',
  'IN_PROGRESS',
  'UNDER_REVIEW',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNING: 'Planning',
  IN_PROGRESS: 'In progress',
  UNDER_REVIEW: 'Under review',
  COMPLETED: 'Completed',
  ON_HOLD: 'On hold',
  CANCELLED: 'Cancelled',
};

export type ProjectPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export const PROJECT_PRIORITIES: ProjectPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
export const PROJECT_PRIORITY_LABELS: Record<ProjectPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};

export interface TaskProgress {
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  /** Completed / total x 100, or null when there are no tasks (shown as Not started). */
  progress: number | null;
}

export interface Project {
  id: string;
  projectCode: string;
  title: string;
  clientId: string;
  description: string | null;
  scope: string | null;
  serviceCategory: string | null;
  projectManagerId: string | null;
  startDate: string;
  deadline: string;
  estimatedBudget: string | null;
  actualCost: string | null;
  priority: ProjectPriority;
  status: ProjectStatus;
  createdById: string;
  completedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  client: { id: string; companyName: string; status: ClientStatus };
  projectManager: AssignableUser | null;
  createdBy: { id: string; name: string };
  progress: TaskProgress;
}

export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  assignedById: string | null;
  createdAt: string;
  user: AssignableUser & { isActive: boolean };
  assignedBy: { id: string; name: string } | null;
}

export type MilestoneStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED';

export const MILESTONE_STATUSES: MilestoneStatus[] = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'BLOCKED',
];

export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  NOT_STARTED: 'Not started',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  BLOCKED: 'Blocked',
};

export const MILESTONE_NEXT_STATUSES: Record<MilestoneStatus, MilestoneStatus[]> = {
  NOT_STARTED: ['IN_PROGRESS', 'BLOCKED', 'COMPLETED'],
  IN_PROGRESS: ['NOT_STARTED', 'BLOCKED', 'COMPLETED'],
  BLOCKED: ['NOT_STARTED', 'IN_PROGRESS'],
  COMPLETED: ['IN_PROGRESS'],
};

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  sequence: number;
  startDate: string;
  dueDate: string;
  status: MilestoneStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  progress: TaskProgress;
}

export interface ProjectDetail extends Omit<Project, 'progress'> {
  progress: TaskProgress;
  members: ProjectMember[];
  milestones: Milestone[];
  tasks: Task[];
}

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED' | 'BLOCKED';

export const TASK_STATUSES: TaskStatus[] = [
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'COMPLETED',
  'BLOCKED',
];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  COMPLETED: 'Completed',
  BLOCKED: 'Blocked',
};

export const TASK_NEXT_STATUSES: Record<TaskStatus, TaskStatus[]> = {
  TODO: ['IN_PROGRESS', 'BLOCKED'],
  IN_PROGRESS: ['IN_REVIEW', 'COMPLETED', 'BLOCKED'],
  IN_REVIEW: ['COMPLETED', 'IN_PROGRESS', 'BLOCKED'],
  BLOCKED: ['TODO', 'IN_PROGRESS'],
  COMPLETED: ['IN_PROGRESS'],
};

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export const TASK_PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};

export interface Task {
  id: string;
  projectId: string;
  milestoneId: string | null;
  title: string;
  description: string | null;
  assignedToId: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  startDate: string;
  dueDate: string;
  estimatedHours: string | null;
  actualHours: string | null;
  createdById: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  project: { id: string; title: string; projectCode: string; status: ProjectStatus; archivedAt: string | null };
  milestone: { id: string; title: string; status: MilestoneStatus } | null;
  assignedTo: AssignableUser | null;
  createdBy: { id: string; name: string };
  isOverdue: boolean;
}

// ---------- Phase 5: documents and notifications ----------

export type DocumentCategory =
  | 'CONTRACT'
  | 'PROPOSAL'
  | 'INVOICE'
  | 'RECEIPT'
  | 'DESIGN'
  | 'REQUIREMENT'
  | 'REPORT'
  | 'PRESENTATION'
  | 'REFERENCE'
  | 'DELIVERABLE'
  | 'OTHER';

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'CONTRACT',
  'PROPOSAL',
  'INVOICE',
  'RECEIPT',
  'DESIGN',
  'REQUIREMENT',
  'REPORT',
  'PRESENTATION',
  'REFERENCE',
  'DELIVERABLE',
  'OTHER',
];

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  CONTRACT: 'Contract',
  PROPOSAL: 'Proposal',
  INVOICE: 'Invoice',
  RECEIPT: 'Receipt',
  DESIGN: 'Design',
  REQUIREMENT: 'Requirement',
  REPORT: 'Report',
  PRESENTATION: 'Presentation',
  REFERENCE: 'Reference',
  DELIVERABLE: 'Deliverable',
  OTHER: 'Other',
};

export const ALLOWED_DOCUMENT_EXTENSIONS =
  'PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, PNG, JPG, JPEG, WEBP, TXT, CSV, ZIP';

export interface DocumentVersion {
  id: string;
  documentId: string;
  versionNumber: number;
  originalFilename: string;
  fileExtension: string;
  mimeType: string;
  fileSize: number;
  description: string | null;
  uploadedById: string;
  uploadedBy: { id: string; name: string };
  createdAt: string;
}

export interface DocumentItem {
  id: string;
  name: string;
  description: string | null;
  category: DocumentCategory;
  clientId: string | null;
  enquiryId: string | null;
  projectId: string | null;
  taskId: string | null;
  uploadedById: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  uploadedBy: { id: string; name: string; email?: string };
  client: { id: string; companyName: string; status: ClientStatus } | null;
  enquiry: { id: string; title: string; status: EnquiryStatus } | null;
  project: { id: string; title: string; projectCode: string; status: ProjectStatus } | null;
  task: { id: string; title: string; status: TaskStatus; projectId: string } | null;
  fileExtension: string;
  mimeType: string;
  fileSize: number;
  previewable: boolean;
  versionCount: number;
  latestVersionNumber: number;
  latestVersion: DocumentVersion | null;
  versions?: DocumentVersion[];
}

export type DocumentDetail = DocumentItem & { versions: DocumentVersion[] };

export type NotificationType =
  | 'CLIENT_CREATED'
  | 'CLIENT_ASSIGNED'
  | 'ENQUIRY_CREATED'
  | 'ENQUIRY_ASSIGNED'
  | 'ENQUIRY_CONVERTED'
  | 'FOLLOW_UP_ASSIGNED'
  | 'FOLLOW_UP_DUE'
  | 'FOLLOW_UP_OVERDUE'
  | 'PROJECT_CREATED'
  | 'PROJECT_ASSIGNED'
  | 'PROJECT_MANAGER_CHANGED'
  | 'PROJECT_DEADLINE_APPROACHING'
  | 'MILESTONE_ASSIGNED'
  | 'MILESTONE_STATUS_CHANGED'
  | 'MILESTONE_COMPLETED'
  | 'TASK_ASSIGNED'
  | 'TASK_STATUS_CHANGED'
  | 'TASK_DEADLINE_APPROACHING'
  | 'TASK_OVERDUE'
  | 'DOCUMENT_UPLOADED'
  | 'DOCUMENT_VERSION_UPLOADED';

export interface NotificationItem {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType: string;
  entityId: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  entityAvailable: boolean;
  targetPath: string | null;
}

// ---------- Phase 6: analytics, reports, global search ----------

export type AnalyticsRangePreset = 'last7' | 'last30' | 'last90' | 'last12m' | 'custom';

export interface AnalyticsRange {
  preset: AnalyticsRangePreset;
  from: string;
  toExclusive: string;
  fromDate: string;
  toDate: string;
  days: number;
  bucket: 'day' | 'month';
}

export interface TrendPoint {
  bucket: string;
  count: number;
}

export interface MoneyTrendPoint {
  bucket: string;
  estimatedBudget: number;
  actualCost: number;
}

export interface OverviewAnalytics {
  range: AnalyticsRange;
  overview: {
    totalClients: number;
    activeClients: number;
    totalEnquiries: number;
    newEnquiries: number;
    qualifiedEnquiries: number;
    convertedEnquiries: number;
    conversionRate: number;
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    overdueProjects: number;
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
    pendingFollowUps: number;
    overdueFollowUps: number;
  };
  trends: {
    enquiryCreation: TrendPoint[];
    clientAcquisition: TrendPoint[];
    projectCreation: TrendPoint[];
    projectCompletion: TrendPoint[];
    taskCompletion: TrendPoint[];
    budget: MoneyTrendPoint[];
  };
  formulas: { conversionRate: string };
  currency: 'INR';
}

export interface ClientAnalytics {
  range: AnalyticsRange;
  filters: { industry: string | null };
  industries: string[];
  summary: {
    totalClients: number;
    activeClients: number;
    inactiveClients: number;
    clientsWithActiveProjects: number;
    clientsWithoutActiveProjects: number;
    projectCompletionSummary: {
      totalProjects: number;
      activeProjects: number;
      completedProjects: number;
      completionRate: number | null;
    };
  };
  clientsByIndustry: { industry: string; count: number }[];
  newClientsTrend: TrendPoint[];
  topClientsByProjectCount: {
    id: string;
    companyName: string;
    status: ClientStatus;
    industry: string | null;
    projectCount: number;
    activeProjectCount: number;
    completedProjectCount: number;
  }[];
}

export interface EnquiryAnalytics {
  range: AnalyticsRange;
  summary: {
    totalEnquiries: number;
    newEnquiries: number;
    qualifiedEnquiries: number;
    convertedEnquiries: number;
    lostEnquiries: number;
    conversionRate: number;
    averageDaysToConversion: number | null;
    convertedWithConversionDate: number;
  };
  byStatus: { status: EnquiryStatus; count: number }[];
  bySource: { source: EnquirySource; count: number }[];
  byRequestedService: { service: string; count: number }[];
  trend: TrendPoint[];
  formulas: { conversionRate: string; averageTimeToConversion: string };
}

export interface ProjectPerformanceSummary {
  id: string;
  projectCode: string;
  title: string;
  clientName: string;
  managerName: string | null;
  status: ProjectStatus;
  priority: ProjectPriority;
  deadline: string;
  progress: TaskProgress;
  milestones: {
    total: number;
    completed: number;
    completionRate: number | null;
    averageTaskProgress: number | null;
  };
}

export interface ProjectAnalytics {
  range: AnalyticsRange;
  projects: {
    summary: {
      totalProjects: number;
      activeProjects: number;
      completedProjects: number;
      overdueProjects: number;
      approachingDeadlineProjects: number;
      averageTaskCompletionRate: number | null;
      milestoneCompletionRate: number | null;
      totalMilestones: number;
      completedMilestones: number;
    };
    byStatus: { status: ProjectStatus; count: number }[];
    byPriority: { priority: ProjectPriority; count: number }[];
    approachingDeadlines: {
      id: string;
      projectCode: string;
      title: string;
      clientName: string;
      status: ProjectStatus;
      deadline: string;
      daysLeft: number;
      progress: number | null;
    }[];
    projectSummaries: ProjectPerformanceSummary[];
    projectSummariesTotal: number;
    projectSummariesTruncated: boolean;
    progressFormula: string;
  };
  tasks: {
    summary: {
      totalTasks: number;
      completedTasks: number;
      overdueTasks: number;
      openTasks: number;
      completionRate: number | null;
    };
    byStatus: { status: TaskStatus; count: number }[];
    byPriority: { priority: TaskPriority; count: number }[];
    completedTrend: TrendPoint[];
  };
  currency: 'INR';
}

export interface TeamMemberMetrics {
  id: string;
  name: string;
  role: string;
  isActive: boolean;
  projectsManaged: number;
  tasksAssigned: number;
  completedTasks: number;
  overdueTasks: number;
  openTasks: number;
  followUpsCompleted: number;
  upcomingFollowUps: number;
  openFollowUps: number;
  workload: {
    openTasks: number;
    overdueTasks: number;
    openFollowUps: number;
    upcomingFollowUps: number;
    totalOpenItems: number;
  };
}

export interface TeamAnalytics {
  range: AnalyticsRange;
  scope: 'team' | 'self';
  members: TeamMemberMetrics[];
  notes: { periodMetrics: string; snapshotMetrics: string; usage: string };
}

export interface FinancialAnalytics {
  range: AnalyticsRange;
  currency: 'INR';
  revenue: { confirmedRevenue: null; tracked: boolean; note: string };
  summary: {
    totalEstimatedBudget: number;
    totalActualCost: number;
    budgetVariance: number;
    budgetUtilisationPercent: number | null;
    totalProjects: number;
    projectsWithBudget: number;
    projectsWithActualCost: number;
  };
  budgetByServiceCategory: {
    serviceCategory: string;
    estimatedBudget: number;
    actualCost: number;
    projectCount: number;
  }[];
  projects: {
    id: string;
    projectCode: string;
    title: string;
    clientName: string;
    serviceCategory: string | null;
    status: ProjectStatus;
    estimatedBudget: number | null;
    actualCost: number | null;
    variance: number | null;
    budgetUtilisationPercent: number | null;
  }[];
}

export type SearchGroupType = 'clients' | 'enquiries' | 'projects' | 'tasks' | 'follow-ups' | 'documents';

export interface SearchItem {
  id: string;
  title: string;
  subtitle: string;
  targetPath: string;
}

export interface SearchGroup {
  type: SearchGroupType;
  label: string;
  total: number;
  items: SearchItem[];
}

export interface SearchResult {
  query: string;
  total: number;
  groups: SearchGroup[];
}

export const REPORT_TYPES = [
  'client-directory',
  'enquiry-summary',
  'enquiry-conversion',
  'project-overview',
  'project-progress',
  'task-status',
  'follow-up-summary',
  'team-workload',
  'document-inventory',
  'financial-summary',
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  'client-directory': 'Client directory',
  'enquiry-summary': 'Enquiry summary',
  'enquiry-conversion': 'Enquiry conversion',
  'project-overview': 'Project overview',
  'project-progress': 'Project progress',
  'task-status': 'Task status',
  'follow-up-summary': 'Follow-up summary',
  'team-workload': 'Team workload',
  'document-inventory': 'Document inventory',
  'financial-summary': 'Financial summary',
};

export interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

export interface ReportRow {
  id: string;
  cells: Record<string, string>;
}

export interface ReportSummaryItem {
  label: string;
  value: string;
}

export interface ReportPreview {
  type: ReportType;
  title: string;
  generatedAt: string;
  filtersSummary: string[];
  columns: ReportColumn[];
  rows: ReportRow[];
  summary: ReportSummaryItem[];
  notes: string[];
  totalRows: number;
  truncated: boolean;
  previewLimit: number;
  previewTruncated: boolean;
}
