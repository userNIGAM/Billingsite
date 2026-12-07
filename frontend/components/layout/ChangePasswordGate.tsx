'use client';

import { useState } from 'react';
import { authService } from '../../lib/services/authService';
import { ApiError } from '../../lib/apiClient';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useAuth } from '../../providers/AuthProvider';
import { useToast } from '../../providers/ToastProvider';

/**
 * Shown instead of the app when an admin reset this account's password: the
 * session stays alive but every screen is locked until the person picks their
 * own password. Mounted inside both the back-office and staff layouts.
 */
export function ChangePasswordGate({ children }: { children: React.ReactNode }) {
  const { admin, refresh } = useAuth();
  const toast = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!admin?.mustChangePassword) {
    return <>{children}</>;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    if (newPassword.length < 8) {
      setError('The new password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await authService.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated.');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="text-base font-semibold text-gray-900">Set a new password</h1>
        <p className="mt-1 text-sm text-gray-500">
          An administrator reset your password. Choose a new one to continue —
          you are signed in as <span className="font-medium text-gray-700">{admin.name}</span>.
        </p>

        <form onSubmit={onSubmit} className="mt-5 flex flex-col gap-4" noValidate>
          <Input
            label="Current password"
            type="password"
            showPasswordToggle
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <Input
            label="New password"
            type="password"
            showPasswordToggle
            autoComplete="new-password"
            required
            hint="At least 8 characters."
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <Input
            label="Confirm new password"
            type="password"
            showPasswordToggle
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />

          {error ? (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          ) : null}

          <Button type="submit" loading={submitting} className="w-full">
            Save password
          </Button>
        </form>
      </div>
    </div>
  );
}
