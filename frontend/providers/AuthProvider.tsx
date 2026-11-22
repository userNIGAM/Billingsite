'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { authService } from '../lib/services/authService';
import { ApiError } from '../lib/apiClient';
import type { Admin } from '../types/api';

interface AuthContextValue {
  admin: Admin | null;
  authError: string | null;
  loading: boolean;
  /** True while the cached session is being re-checked against the API. */
  verifying: boolean;
  refresh: () => Promise<Admin | null>;
  logout: () => Promise<void>;
  setAdmin: (admin: Admin) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// A short-lived UI cache only. The cookie is still the source of truth, every
// API call is checked server-side, and sessionStorage dies with the tab.
const ADMIN_CACHE_KEY = 'khaja.auth.admin.v1';

function isPublicPath(path: string): boolean {
  return path === '/login' || path.startsWith('/login/') ||
    path === '/setup' || path.startsWith('/setup/');
}

function readCachedAdmin(): Admin | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(ADMIN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Admin>;
    if (
      typeof parsed?._id !== 'string' ||
      typeof parsed.name !== 'string' ||
      (parsed.role !== 'ADMIN' && parsed.role !== 'STAFF')
    ) return null;
    return parsed as Admin;
  } catch {
    return null;
  }
}

function writeCachedAdmin(admin: Admin): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(ADMIN_CACHE_KEY, JSON.stringify(admin));
  } catch {
    // Storage can be disabled; the app still works, just without the fast path.
  }
}

function clearCachedAdmin(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ADMIN_CACHE_KEY);
  } catch {
    // Ignore — clearing is best-effort.
  }
}

/**
 * Holds the signed-in admin for the UI. The session itself lives in an HttpOnly
 * cookie, so this only mirrors the server's answer from `/auth/me`. The last
 * answer is kept in sessionStorage so a hard reload can paint immediately and
 * re-verify in the background instead of sitting behind a full-page spinner.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdminState] = useState<Admin | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  const refresh = useCallback(async (): Promise<Admin | null> => {
    setLoading(true);
    setVerifying(true);
    setAuthError(null);
    try {
      const me = await authService.me();
      setAdminState(me);
      writeCachedAdmin(me);
      return me;
    } catch (err) {
      setAdminState(null);
      clearCachedAdmin();
      if (!(err instanceof ApiError) || !err.isUnauthorized) {
        setAuthError(err instanceof Error ? err.message : 'Could not verify your session.');
      }
      return null;
    } finally {
      setLoading(false);
      setVerifying(false);
    }
  }, []);

  // One verification per page load. The provider lives in the root layout, so
  // client-side navigation must NOT re-run /auth/me (that used to show the
  // "Checking your session…" spinner on every route change).
  useEffect(() => {
    if (isPublicPath(window.location.pathname)) {
      clearCachedAdmin();
      setAdminState(null);
      setAuthError(null);
      setLoading(false);
      setVerifying(false);
      return;
    }

    const cached = readCachedAdmin();
    if (cached) {
      setAdminState(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }

    let active = true;
    setVerifying(true);
    authService.me()
      .then((me) => {
        if (!active) return;
        setAdminState(me);
        writeCachedAdmin(me);
        setAuthError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setAdminState(null);
        clearCachedAdmin();
        if (err instanceof ApiError && err.isUnauthorized) {
          const here = window.location.pathname;
          const next = here === '/' ? '' : `?next=${encodeURIComponent(here)}`;
          router.replace(`/login${next}`);
        } else {
          setAuthError(err instanceof Error ? err.message : 'Could not verify your session.');
        }
      })
      .finally(() => {
        if (active) {
          setVerifying(false);
          setLoading(false);
        }
      });

    return () => { active = false; };
  }, [router]);

  // Leaving to a public route drops the cached identity so a different user
  // can't inherit it, and returning to the app verifies from scratch.
  useEffect(() => {
    if (!isPublicPath(pathname)) return;
    clearCachedAdmin();
    setAdminState(null);
    setAuthError(null);
    setLoading(false);
    setVerifying(false);
  }, [pathname]);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      clearCachedAdmin();
      setAdminState(null);
      router.replace('/login');
    }
  }, [router]);

  const setAdmin = useCallback((next: Admin) => {
    setAdminState(next);
    writeCachedAdmin(next);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ admin, authError, loading, verifying, refresh, logout, setAdmin }),
    [admin, authError, loading, verifying, refresh, logout, setAdmin]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
