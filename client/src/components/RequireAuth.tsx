import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { FullPageLoader } from './ui/Spinner';
import { EmptyState } from './ui/EmptyState';
import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageLoader label="Checking your session…" />;
  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

export function ForbiddenState() {
  return (
    <div className="rounded-lg border border-line bg-surface">
      <EmptyState
        icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
        title="You do not have access to this page"
        description="Your role does not include this permission. Ask an administrator if you need access."
        action={
          <Link
            to="/dashboard"
            className="inline-flex items-center rounded-md border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
          >
            Back to dashboard
          </Link>
        }
      />
    </div>
  );
}

export function RequirePermission({
  permission,
  children,
}: {
  permission: string;
  children: ReactNode;
}) {
  const { can } = useAuth();
  if (!can(permission)) return <ForbiddenState />;
  return <>{children}</>;
}
