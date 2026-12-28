import { Link } from 'react-router-dom';
import { Building2, CalendarClock, CheckCircle2, Inbox } from 'lucide-react';
import { formatDate, formatTime } from '../../lib/format';
import type { FollowUp } from '../../types';
import { Button } from '../ui/Button';
import { FollowUpDueBadge, FollowUpPriorityBadge, FollowUpStatusBadge } from '../statusBadges';

interface FollowUpListProps {
  followUps: FollowUp[];
  emptyText: string;
  onComplete?: (followUp: FollowUp) => void;
  /** Decides per item whether the Complete button shows. Defaults to showing for all open items. */
  canComplete?: (followUp: FollowUp) => boolean;
  completingId?: string | null;
  compact?: boolean;
}

export function FollowUpList({
  followUps,
  emptyText,
  onComplete,
  canComplete,
  completingId = null,
  compact = false,
}: FollowUpListProps) {
  if (followUps.length === 0) {
    return <p className="px-5 py-6 text-sm text-muted sm:px-6">{emptyText}</p>;
  }

  return (
    <ul className="divide-y divide-line">
      {followUps.map((followUp) => {
        const active = followUp.status === 'PENDING' || followUp.status === 'IN_PROGRESS';
        return (
          <li
            key={followUp.id}
            className="flex flex-col gap-2.5 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-6"
          >
            <div className="min-w-0">
              <Link
                to={`/follow-ups/${followUp.id}`}
                className="text-sm font-medium text-ink hover:text-brand hover:underline"
              >
                {followUp.title}
              </Link>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatDate(followUp.scheduledAt)} · {formatTime(followUp.scheduledAt)}
                </span>
                {followUp.client && (
                  <Link
                    to={`/clients/${followUp.client.id}`}
                    className="inline-flex items-center gap-1 text-brand hover:underline"
                  >
                    <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {followUp.client.companyName}
                  </Link>
                )}
                {!followUp.client && followUp.enquiry && (
                  <Link
                    to={`/enquiries/${followUp.enquiry.id}`}
                    className="inline-flex items-center gap-1 text-brand hover:underline"
                  >
                    <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
                    {followUp.enquiry.title}
                  </Link>
                )}
                <span>
                  {followUp.assignedTo ? `Assigned to ${followUp.assignedTo.name}` : 'Unassigned'}
                </span>
              </div>
              {!compact && followUp.nextAction && (
                <p className="mt-1 text-[13px] text-ink-soft">Next: {followUp.nextAction}</p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
              <FollowUpPriorityBadge priority={followUp.priority} />
              <FollowUpStatusBadge status={followUp.status} />
              <FollowUpDueBadge followUp={followUp} />
              {onComplete && active && (!canComplete || canComplete(followUp)) && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={completingId === followUp.id}
                  onClick={() => onComplete(followUp)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Complete
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
