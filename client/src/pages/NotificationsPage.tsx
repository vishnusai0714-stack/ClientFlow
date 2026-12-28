import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, CheckCheck, ExternalLink } from 'lucide-react';
import { api, apiPage, getErrorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import {
  NOTIFICATION_ENTITY_LABELS,
  NOTIFICATIONS_CHANGED_EVENT,
  notifyNotificationsChanged,
} from '../lib/notifications';
import type { NotificationItem } from '../types';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';

const PAGE_SIZE = 15;
type Filter = 'all' | 'unread' | 'read';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
];

export function NotificationsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiPage<NotificationItem>(
        `/api/notifications?page=${page}&pageSize=${PAGE_SIZE}&filter=${filter}`,
      );
      setItems(result.items);
      setTotal(result.meta.total);
      setTotalPages(result.meta.totalPages);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, filter]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  // Reload when the bell changes read state elsewhere.
  useEffect(() => {
    const onChange = () => void loadNotifications();
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChange);
  }, [loadNotifications]);

  const markRead = async (item: NotificationItem) => {
    if (item.isRead) return;
    setBusyId(item.id);
    setActionError(null);
    try {
      await api(`/api/notifications/${item.id}/read`, { method: 'PATCH' });
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, isRead: true, readAt: new Date().toISOString() } : row,
        ),
      );
      if (filter === 'all') {
        // Keep the row in place when viewing all notifications.
      } else {
        void loadNotifications();
      }
      notifyNotificationsChanged();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const markAllRead = async () => {
    setMarkingAll(true);
    setActionError(null);
    try {
      await api('/api/notifications/read-all', { method: 'PATCH' });
      setItems((prev) =>
        prev.map((item) =>
          item.isRead ? item : { ...item, isRead: true, readAt: new Date().toISOString() },
        ),
      );
      notifyNotificationsChanged();
      await loadNotifications();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setMarkingAll(false);
    }
  };

  const openNotification = async (item: NotificationItem) => {
    if (!item.entityAvailable || !item.targetPath) return;
    if (!item.isRead) {
      try {
        await api(`/api/notifications/${item.id}/read`, { method: 'PATCH' });
        notifyNotificationsChanged();
      } catch {
        // Navigation still works when marking read fails.
      }
    }
    navigate(item.targetPath);
  };

  const anyUnread = items.some((item) => !item.isRead);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Notifications</p>
          <h1 className="mt-1 font-display text-3xl">Notification centre</h1>
          <p className="mt-2 max-w-2xl text-[15px] text-muted">
            Assignments, deadline reminders and project activity for your work.
          </p>
        </div>
        <Button
          variant="secondary"
          loading={markingAll}
          disabled={!anyUnread && filter !== 'unread'}
          onClick={() => void markAllRead()}
        >
          <CheckCheck className="h-4 w-4" aria-hidden="true" />
          Mark all as read
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Notification filter">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={filter === option.value}
            onClick={() => {
              setFilter(option.value);
              setPage(1);
            }}
            className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
              filter === option.value
                ? 'border-brand/30 bg-brand-soft font-semibold text-brand-dark'
                : 'border-line-strong bg-surface text-ink-soft hover:bg-surface-muted'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {error && (
        <Alert tone="error">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadNotifications()}>
              Try again
            </Button>
          </div>
        </Alert>
      )}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      <section className="overflow-hidden rounded-lg border border-line bg-surface" aria-label="Notifications">
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-16 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading notifications…
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5" aria-hidden="true" />}
            title="No notifications"
            description={
              filter === 'unread'
                ? 'You have read every notification.'
                : 'New assignments and reminders will appear here.'
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((item) => (
              <li
                key={item.id}
                className={`flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-start lg:justify-between lg:gap-4 ${
                  item.isRead ? '' : 'bg-brand-soft/30'
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                      item.isRead ? 'border border-line-strong' : 'bg-brand'
                    }`}
                    aria-label={item.isRead ? 'Read' : 'Unread'}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-medium text-ink">{item.title}</p>
                      {!item.isRead && <Badge tone="brand">Unread</Badge>}
                      <Badge tone="neutral">
                        {NOTIFICATION_ENTITY_LABELS[item.entityType] ?? item.entityType}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-ink-soft">{item.message}</p>
                    <p className="mt-1 text-[13px] text-muted">
                      {formatDateTime(item.createdAt)}
                      {item.readAt ? ` · Read ${formatDateTime(item.readAt)}` : ''}
                    </p>
                    {!item.entityAvailable && (
                      <p className="mt-1.5 text-[13px] text-warning">
                        The related record was removed or is no longer available to you.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5 lg:pl-4">
                  {!item.isRead && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyId === item.id}
                      onClick={() => void markRead(item)}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Mark as read
                    </Button>
                  )}
                  {item.entityAvailable && item.targetPath && (
                    <Button size="sm" onClick={() => void openNotification(item)}>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Open
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {total > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-[13px] text-muted">
            Page {page} of {totalPages} · {total} notification{total === 1 ? '' : 's'}
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
