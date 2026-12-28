import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '../components/ui/EmptyState';

export function NotFoundPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-md rounded-lg border border-line bg-surface">
        <EmptyState
          icon={<Compass className="h-5 w-5" aria-hidden="true" />}
          title="Page not found"
          description="The page you asked for does not exist or has moved."
          action={
            <Link
              to="/dashboard"
              className="inline-flex items-center rounded-md bg-brand px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-dark"
            >
              Go to dashboard
            </Link>
          }
        />
      </div>
    </div>
  );
}
