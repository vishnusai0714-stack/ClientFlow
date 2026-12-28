import { Link } from 'react-router-dom';
import { Building2, Clock, Inbox, Users } from 'lucide-react';
import { formatDateTime } from '../../lib/format';
import type { Communication } from '../../types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { CommunicationTypeBadge } from '../statusBadges';

interface CommunicationListProps {
  items: Communication[];
  emptyText: string;
  onEdit?: (communication: Communication) => void;
  /** Decides per record whether the Edit button shows. Defaults to showing for all. */
  canEdit?: (communication: Communication) => boolean;
  /** When set, records that only have a different clientId are tagged as enquiry history. */
  fromEnquiryTag?: boolean;
  showTarget?: boolean;
}

export function CommunicationList({
  items,
  emptyText,
  onEdit,
  canEdit,
  fromEnquiryTag = false,
  showTarget = true,
}: CommunicationListProps) {
  if (items.length === 0) {
    return <p className="px-5 py-6 text-sm text-muted sm:px-6">{emptyText}</p>;
  }

  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.id} className="px-5 py-4 sm:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <CommunicationTypeBadge type={item.type} />
                <p className="text-sm font-medium text-ink">{item.subject}</p>
                {fromEnquiryTag && item.enquiry && !item.clientId && (
                  <Badge tone="neutral">From enquiry</Badge>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                <span>{formatDateTime(item.communicatedAt)}</span>
                {item.durationMinutes !== null && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.durationMinutes} min
                  </span>
                )}
                {item.participants && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.participants}
                  </span>
                )}
                <span>Logged by {item.createdBy.name}</span>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {showTarget && item.client && (
                <Link
                  to={`/clients/${item.client.id}`}
                  className="inline-flex items-center gap-1 text-[13px] text-brand hover:underline"
                >
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.client.companyName}
                </Link>
              )}
              {showTarget && !item.client && item.enquiry && (
                <Link
                  to={`/enquiries/${item.enquiry.id}`}
                  className="inline-flex items-center gap-1 text-[13px] text-brand hover:underline"
                >
                  <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.enquiry.title}
                </Link>
              )}
              {onEdit && (!canEdit || canEdit(item)) && (
                <Button size="sm" variant="secondary" onClick={() => onEdit(item)}>
                  Edit
                </Button>
              )}
            </div>
          </div>
          <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{item.description}</p>
          {(item.outcome || item.nextAction) && (
            <dl className="mt-2.5 grid gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2">
              {item.outcome && (
                <div className="flex gap-1.5">
                  <dt className="text-muted">Outcome:</dt>
                  <dd className="text-ink-soft">{item.outcome}</dd>
                </div>
              )}
              {item.nextAction && (
                <div className="flex gap-1.5">
                  <dt className="text-muted">Next action:</dt>
                  <dd className="text-ink-soft">{item.nextAction}</dd>
                </div>
              )}
            </dl>
          )}
        </li>
      ))}
    </ul>
  );
}
