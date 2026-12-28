import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { api, apiPage, getErrorMessage } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import {
  NOTIFICATION_ENTITY_LABELS,
  NOTIFICATIONS_CHANGED_EVENT,
  notifyNotificationsChanged,
} from '../../lib/notifications';
import type { NotificationItem } from '../../types';
import { Spinner } from '../ui/Spinner';

export function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCount = useCallback(async () => {
    try {
      const result = await api<{ unreadCount: number }>('/api/notifications/unread-count');
      setUnreadCount(result.unreadCount);
    } catch {
      // Keep the last known count when the request fails.
    }
  }, []);

  useEffect(() => {
    void loadCount();
    const timer = window.setInterval(() => void loadCount(), 30000);
    const onChange = () => void loadCount();
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChange);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChange);
    };
  }, [loadCount]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiPage<NotificationItem>('/api/notifications?page=1&pageSize=8');
      setItems(result.items);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) void loadItems();
  };

  const markAllRead = async () => {
    setError(null);
    try {
      await api('/api/notifications/read-all', { method: 'PATCH' });
      setItems((prev) =>
        prev.map((item) =>
          item.isRead ? item : { ...item, isRead: true, readAt: new Date().toISOString() },
        ),
      );
      notifyNotificationsChanged();
      void loadCount();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const openNotification = async (item: NotificationItem) => {
    setOpen(false);
    if (!item.isRead) {
      try {
        await api(`/api/notifications/${item.id}/read`, { method: 'PATCH' });
        notifyNotificationsChanged();
      } catch {
        // The user can still open the record.
      }
    }
    if (item.entityAvailable && item.targetPath) {
      navigate(item.targetPath);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-md p-1.5 text-ink-soft hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 sm:h-9 sm:w-9"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-none text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute right-0 z-40 mt-2 w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <p className="font-display text-base">Notifications</p>
              <button
                type="button"
                onClick={() => void markAllRead()}
                disabled={unreadCount === 0}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand hover:text-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Mark all as read
              </button>
            </div>

            {error && <p className="border-b border-line bg-danger-soft px-4 py-2 text-[13px] text-danger">{error}</p>}

            {loading && items.length === 0 ? (
              <div className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-muted" role="status">
                <Spinner className="h-4 w-4 text-brand" />
                Loading…
              </div>
            ) : items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">No notifications yet.</p>
            ) : (
              <ul className="max-h-96 divide-y divide-line overflow-y-auto">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => void openNotification(item)}
                      className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/50 ${
                        item.isRead ? '' : 'bg-brand-soft/40'
                      } ${item.entityAvailable ? '' : 'cursor-default'}`}
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          item.isRead ? 'bg-transparent' : 'bg-brand'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-medium text-ink">{item.title}</span>
                          {!item.isRead && <span className="sr-only">Unread</span>}
                        </span>
                        <span className="mt-0.5 block text-[13px] text-ink-soft">{item.message}</span>
                        <span className="mt-1 block text-[12px] text-muted">
                          {formatDateTime(item.createdAt)} ·{' '}
                          {NOTIFICATION_ENTITY_LABELS[item.entityType] ?? item.entityType}
                          {!item.entityAvailable && ' · related record not available'}
                        </span>
                      </span>
                      {item.entityAvailable && (
                        <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="border-t border-line px-4 py-2.5 text-center">
              <Link
                to="/notifications"
                onClick={() => setOpen(false)}
                className="text-sm font-medium text-brand hover:text-brand-dark"
              >
                View all notifications
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
