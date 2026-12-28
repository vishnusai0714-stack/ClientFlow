import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  ListChecks,
  MessagesSquare,
  Users,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { ROLE_LABELS } from '../../types';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  permission?: string;
}

const primaryNav: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/analytics', label: 'Analytics', icon: BarChart3, permission: 'analytics:read' },
  { to: '/reports', label: 'Reports', icon: FileSpreadsheet, permission: 'reports:export' },
  { to: '/clients', label: 'Clients', icon: Building2, permission: 'clients:read' },
  { to: '/enquiries', label: 'Enquiries', icon: Inbox, permission: 'enquiries:read' },
  { to: '/projects', label: 'Projects', icon: FolderKanban, permission: 'projects:read' },
  { to: '/tasks', label: 'Tasks', icon: ListChecks, permission: 'projects:read' },
  { to: '/documents', label: 'Documents', icon: FileText, permission: 'documents:read' },
  { to: '/follow-ups', label: 'Follow-ups', icon: CalendarClock, permission: 'follow-ups:read' },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/communications', label: 'Communications', icon: MessagesSquare, permission: 'communications:read' },
  { to: '/users', label: 'Users', icon: Users, permission: 'users:read' },
];

const accountNav: NavItem[] = [{ to: '/profile', label: 'My profile', icon: UserRound }];

function NavSection({ title, items, onNavigate }: { title: string; items: NavItem[]; onNavigate: () => void }) {
  const { can } = useAuth();
  const visible = items.filter((item) => !item.permission || can(item.permission));
  if (visible.length === 0) return null;

  return (
    <div className="mb-6">
      <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-sidebar-muted">
        {title}
      </p>
      <nav className="space-y-0.5" aria-label={title}>
        {visible.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md border-l-2 px-3 py-2 text-sm transition-colors max-sm:min-h-11 ${
                  isActive
                    ? 'border-brand bg-brand/20 font-semibold text-white'
                    : 'border-transparent text-sidebar-text hover:bg-sidebar-raised hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {item.label}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}

export function Sidebar({ mobileOpen, onClose }: { mobileOpen: boolean; onClose: () => void }) {
  const { user } = useAuth();

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-ink/50 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-sidebar text-sidebar-text transition-transform duration-150 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Main navigation"
      >
        <div className="flex items-center justify-between px-4 pb-5 pt-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-brand font-display text-base font-semibold text-white">
              CF
            </div>
            <div>
              <p className="font-display text-lg leading-tight text-white">ClientFlow</p>
              <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-sidebar-muted">
                Basixera Tech
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="inline-flex h-11 w-11 items-center justify-center rounded-md p-1.5 text-sidebar-muted hover:bg-sidebar-raised hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pt-2">
          <NavSection title="Workspace" items={primaryNav} onNavigate={onClose} />
          <NavSection title="Account" items={accountNav} onNavigate={onClose} />
        </div>

        <div className="border-t border-sidebar-line px-4 py-4">
          {user && (
            <div>
              <p className="truncate text-sm font-medium text-white">{user.name}</p>
              <p className="mt-0.5 text-xs text-sidebar-muted">
                {ROLE_LABELS[user.role]} · {user.email}
              </p>
            </div>
          )}
          <p className="mt-3 text-[11px] text-sidebar-muted">Phase 6 · Analytics &amp; reports</p>
        </div>
      </aside>
    </>
  );
}
