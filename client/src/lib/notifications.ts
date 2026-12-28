export const NOTIFICATIONS_CHANGED_EVENT = 'clientflow:notifications-changed';

/** Tell the notification bell and lists to reload their data. */
export function notifyNotificationsChanged(): void {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}

export const NOTIFICATION_ENTITY_LABELS: Record<string, string> = {
  CLIENT: 'Client',
  ENQUIRY: 'Enquiry',
  FOLLOW_UP: 'Follow-up',
  PROJECT: 'Project',
  MILESTONE: 'Milestone',
  TASK: 'Task',
  DOCUMENT: 'Document',
};
