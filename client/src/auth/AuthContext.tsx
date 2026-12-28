import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  api,
  onSessionExpired,
  refreshSession,
  setAccessToken,
} from '../lib/api';
import type { AuthPayload, MePayload, User } from '../types';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  permissions: string[];
  can: (permission: string) => boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);

  const applyAuth = useCallback((payload: AuthPayload) => {
    setAccessToken(payload.accessToken);
    setUser(payload.user);
    setPermissions(payload.permissions);
    setStatus('authenticated');
  }, []);

  const clearAuth = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setPermissions([]);
    setStatus('unauthenticated');
  }, []);

  // On first load, try to get a new access token from the refresh cookie.
  useEffect(() => {
    let active = true;
    refreshSession().then((payload) => {
      if (!active) return;
      if (payload) {
        applyAuth(payload);
      } else {
        clearAuth();
      }
    });
    return () => {
      active = false;
    };
  }, [applyAuth, clearAuth]);

  // When an API call fails after a refresh attempt, drop to the login screen.
  useEffect(() => {
    onSessionExpired(() => clearAuth());
    return () => onSessionExpired(null);
  }, [clearAuth]);

  const login = useCallback(
    async (email: string, password: string) => {
      const payload = await api<AuthPayload>('/api/auth/login', {
        method: 'POST',
        body: { email, password },
        skipRefresh: true,
      });
      applyAuth(payload);
    },
    [applyAuth],
  );

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST', skipRefresh: true });
    } catch {
      // Clear local state even when the request fails.
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const logoutAll = useCallback(async () => {
    try {
      await api('/api/auth/logout-all', { method: 'POST', skipRefresh: true });
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const refreshProfile = useCallback(async () => {
    try {
      const me = await api<MePayload>('/api/auth/me');
      setUser(me.user);
      setPermissions(me.permissions);
    } catch {
      // A failed refresh is handled by the session-expired handler.
    }
  }, []);

  const can = useCallback(
    (permission: string) => permissions.includes(permission),
    [permissions],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, permissions, can, login, logout, logoutAll, refreshProfile }),
    [status, user, permissions, can, login, logout, logoutAll, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
