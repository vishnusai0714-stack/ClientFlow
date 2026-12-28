import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { getErrorMessage } from '../lib/api';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

export function LoginPage() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to={from} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh bg-canvas">
      {/* Brand panel */}
      <div className="relative hidden w-[42%] flex-col justify-between border-r border-line bg-sidebar px-10 py-10 text-sidebar-text lg:flex xl:px-14">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand font-display text-lg font-semibold text-white">
            CF
          </div>
          <div>
            <p className="font-display text-xl leading-tight text-white">ClientFlow</p>
            <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-sidebar-muted">
              Basixera Tech
            </p>
          </div>
        </div>

        <div className="max-w-md">
          <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-soft">
            Client &amp; project management
          </p>
          <h1 className="font-display text-4xl leading-[1.15] text-white xl:text-[2.75rem]">
            One clear place for clients, projects and the team behind them.
          </h1>
          <p className="mt-5 text-[15px] leading-relaxed text-sidebar-text">
            Sign in with the account your administrator created for you. Every action is checked
            against your role, so each person sees only the work meant for them.
          </p>
        </div>

        <p className="text-xs text-sidebar-muted">Internal platform · Accounts are created by administrators</p>
      </div>

      {/* Form panel */}
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand font-display text-lg font-semibold text-white">
              CF
            </div>
            <div>
              <p className="font-display text-xl leading-tight">ClientFlow</p>
              <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                Basixera Tech
              </p>
            </div>
          </div>

          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
            Welcome back
          </p>
          <h2 className="font-display text-3xl">Sign in to your workspace</h2>
          <p className="mt-2 text-sm text-muted">
            Use the email and password from your administrator.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
            {error && <Alert tone="error">{error}</Alert>}

            <Input
              label="Email address"
              type="email"
              name="email"
              autoComplete="email"
              autoFocus
              placeholder="you@basixera.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
            />

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-ink-soft">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  className="input-base pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-muted hover:text-ink focus-visible:outline-none"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <Button type="submit" loading={submitting} className="mt-2 w-full">
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <div className="mt-7 flex items-start gap-2.5 rounded-md border border-line bg-surface px-3.5 py-3 text-[13px] text-muted">
            <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" aria-hidden="true" />
            <p>
              There is no public sign-up. If you cannot sign in, contact an administrator to check
              your account.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
