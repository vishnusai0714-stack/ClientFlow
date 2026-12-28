import { Menu } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { UserMenu } from './UserMenu';
import { NotificationBell } from './NotificationBell';
import { GlobalSearch } from './GlobalSearch';

const titles: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/analytics': 'Analytics',
  '/reports': 'Reports',
  '/clients': 'Clients',
  '/enquiries': 'Enquiries',
  '/follow-ups': 'Follow-ups',
  '/communications': 'Communications',
  '/projects': 'Projects',
  '/tasks': 'Tasks',
  '/documents': 'Documents',
  '/notifications': 'Notifications',
  '/users': 'User management',
  '/profile': 'My profile',
};

function getTitle(pathname: string): string {
  if (titles[pathname]) return titles[pathname]!;
  if (pathname.startsWith('/clients/')) return 'Client details';
  if (pathname.startsWith('/users')) return 'User management';
  if (pathname.startsWith('/enquiries/')) return 'Enquiry details';
  if (pathname.startsWith('/follow-ups/')) return 'Follow-up detail';
  if (pathname.startsWith('/projects/')) return 'Project details';
  return 'ClientFlow';
}

export function Topbar({ onMenuClick }: { onMenuClick: () => void }) {
  const location = useLocation();

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-line bg-surface/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open navigation"
          className="inline-flex h-11 w-11 items-center justify-center rounded-md p-1.5 text-ink-soft hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
        <p className="text-sm font-semibold text-ink">{getTitle(location.pathname)}</p>
      </div>
      <GlobalSearch />
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <NotificationBell />
        <UserMenu />
      </div>
    </header>
  );
}
