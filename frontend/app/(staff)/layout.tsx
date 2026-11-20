'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../providers/AuthProvider';
import { StaffShell } from '../../components/layout/StaffShell';
import { ChangePasswordGate } from '../../components/layout/ChangePasswordGate';
import { LoadingState } from '../../components/ui/Spinner';
import { Button } from '../../components/ui/Button';

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  const { admin, authError, loading, refresh } = useAuth();
  const router = useRouter();

  // Admins have no business in the portal; send them to the back office.
  const isAdmin = Boolean(admin && admin.role === 'ADMIN');
  useEffect(() => {
    if (isAdmin) router.replace('/dashboard');
  }, [isAdmin, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingState message="Checking your session…" />
      </div>
    );
  }

  if (!admin) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-sm text-center">
          <p className="text-sm font-medium text-gray-900">
            {authError ? 'Could not verify your session.' : 'Your session has expired.'}
          </p>
          {authError ? (
            <>
              <p className="mt-2 text-sm text-gray-600">{authError}</p>
              <Button className="mt-3" onClick={() => void refresh()}>Retry</Button>
            </>
          ) : (
            <a href="/login" className="mt-2 inline-block text-sm font-medium text-brand-700 hover:underline">
              Sign in again
            </a>
          )}
        </div>
      </div>
    );
  }

  if (isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingState message="Opening the back office…" />
      </div>
    );
  }

  return (
    <StaffShell>
      <ChangePasswordGate>{children}</ChangePasswordGate>
    </StaffShell>
  );
}
