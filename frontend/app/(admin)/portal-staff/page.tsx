'use client';

import { useState } from 'react';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LoadingState } from '../../../components/ui/Spinner';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Modal } from '../../../components/ui/Modal';
import { Pagination } from '../../../components/ui/Pagination';
import { Table, TBody, Td, Th, THead, Tr } from '../../../components/ui/Table';
import { useToast } from '../../../providers/ToastProvider';
import { useAsync } from '../../../hooks/useAsync';
import { useDebounced } from '../../../hooks/useDebounce';
import { staffUserService } from '../../../lib/services/staffUserService';
import { ApiError } from '../../../lib/apiClient';
import type { StaffUser } from '../../../types/api';
import { paisaToRupees, rupeesToPaisa } from '../../../utils/money';
import { formatDateTime } from '../../../utils/date';

const PAGE_SIZE = 20;

interface AccountForm {
  name: string;
  email: string;
  username: string;
  password: string;
  phone: string;
  jobTitle: string;
  salaryRupees: string;
  joiningDate: string;
}

const EMPTY_FORM: AccountForm = {
  name: '',
  email: '',
  username: '',
  password: '',
  phone: '',
  jobTitle: '',
  salaryRupees: '',
  joiningDate: '',
};

/**
 * Login accounts for canteen workers (`/api/staff-users`, codes STF-######).
 * Not the ledger staff of an office — that lives under /office-staff.
 */
export default function PortalStaffPage() {
  const toast = useToast();

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounced(query, 300);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<AccountForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<StaffUser | null>(null);
  const [editForm, setEditForm] = useState<AccountForm>(EMPTY_FORM);

  const [resetting, setResetting] = useState<StaffUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [toggling, setToggling] = useState<StaffUser | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);

  const staff = useAsync(
    (signal) =>
      staffUserService.list(
        {
          page,
          limit: PAGE_SIZE,
          ...(debouncedQuery.trim() ? { q: debouncedQuery.trim() } : {}),
          ...(status ? { employmentStatus: status } : {}),
        },
        signal
      ),
    [page, debouncedQuery, status]
  );

  async function createAccount() {
    if (form.name.trim().length < 2) return toast.error('Enter the name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return toast.error('Enter a valid email.');
    if (!/^[a-zA-Z0-9._-]+$/.test(form.username.trim())) {
      return toast.error('Username may use letters, numbers, dot, dash or underscore.');
    }
    if (form.password.length < 8) return toast.error('Password must be at least 8 characters.');

    setSaving(true);
    try {
      const created = await staffUserService.create({
        name: form.name.trim(),
        email: form.email.trim(),
        username: form.username.trim(),
        password: form.password,
        phone: form.phone.trim(),
        jobTitle: form.jobTitle.trim(),
        salaryPaisa: rupeesToPaisa(Number(form.salaryRupees) || 0),
        joiningDate: form.joiningDate,
      });
      toast.success(`Account created — staff code ${created.staffCode}.`);
      setCreating(false);
      setForm(EMPTY_FORM);
      staff.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the account.');
    } finally {
      setSaving(false);
    }
  }

  function openEdit(user: StaffUser) {
    setEditing(user);
    setEditForm({
      name: user.name,
      email: user.email,
      username: user.username,
      password: '',
      phone: user.phone ?? '',
      jobTitle: user.jobTitle ?? '',
      salaryRupees: user.salaryPaisa ? String(paisaToRupees(user.salaryPaisa)) : '',
      joiningDate: user.joiningDate ?? '',
    });
  }

  async function saveEdit() {
    if (!editing) return;
    if (editForm.name.trim().length < 2) return toast.error('Enter the name.');

    setSaving(true);
    try {
      await staffUserService.update(editing._id, {
        name: editForm.name.trim(),
        phone: editForm.phone.trim(),
        jobTitle: editForm.jobTitle.trim(),
        salaryPaisa: rupeesToPaisa(Number(editForm.salaryRupees) || 0),
        joiningDate: editForm.joiningDate,
      });
      toast.success('Account updated.');
      setEditing(null);
      staff.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save the changes.');
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword() {
    if (!resetting) return;
    if (newPassword.length < 8) return toast.error('Password must be at least 8 characters.');

    setDialogBusy(true);
    try {
      await staffUserService.resetPassword(resetting._id, newPassword);
      toast.success(`Password reset for ${resetting.name} — they must change it at next sign-in.`);
      setResetting(null);
      setNewPassword('');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not reset the password.');
    } finally {
      setDialogBusy(false);
    }
  }

  async function toggleStatus() {
    if (!toggling) return;
    const next = toggling.employmentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';

    setDialogBusy(true);
    try {
      await staffUserService.setStatus(toggling._id, next);
      toast.success(`${toggling.name} is now ${next.toLowerCase()}.`);
      setToggling(null);
      staff.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not change the status.');
    } finally {
      setDialogBusy(false);
    }
  }

  const rows = staff.data?.rows ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Portal accounts</h1>
          <p className="text-sm text-gray-500">Sign-in accounts for canteen workers (staff codes STF-######).</p>
        </div>
        <Button onClick={() => { setForm(EMPTY_FORM); setCreating(true); }}>New account</Button>
      </div>

      <Card>
        <CardHeader
          title="Accounts"
          action={
            <div className="flex flex-wrap items-end gap-2">
              <Input
                label="Search"
                placeholder="Name, email, username…"
                className="w-56"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(1); }}
              />
              <Select
                label="Status"
                className="w-36"
                value={status}
                onChange={(e) => { setStatus(e.target.value); setPage(1); }}
              >
                <option value="">All</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </div>
          }
        />
        {staff.loading ? (
          <LoadingState />
        ) : staff.error ? (
          <p className="px-5 py-4 text-sm text-red-600">{staff.error}</p>
        ) : rows.length === 0 ? (
          <EmptyState title="No portal accounts" description="Create the first worker account to get started." />
        ) : (
          <>
            <Table>
              <THead>
                <Tr>
                  <Th>Name</Th>
                  <Th>Staff code</Th>
                  <Th>Username</Th>
                  <Th>Job title</Th>
                  <Th>Status</Th>
                  <Th>Last sign-in</Th>
                  <Th align="right">Actions</Th>
                </Tr>
              </THead>
              <TBody>
                {rows.map((user) => (
                  <Tr key={user._id}>
                    <Td>
                      <span className="font-medium text-gray-900">{user.name}</span>
                      <span className="block text-xs text-gray-500">{user.email}</span>
                    </Td>
                    <Td className="font-medium text-gray-800">{user.staffCode}</Td>
                    <Td>{user.username}</Td>
                    <Td className="text-xs text-gray-500">{user.jobTitle || '—'}</Td>
                    <Td>
                      <Badge tone={user.employmentStatus === 'ACTIVE' ? 'green' : 'red'}>
                        {user.employmentStatus}
                      </Badge>
                      {user.mustChangePassword ? (
                        <span className="mt-1 block text-[10px] text-amber-600">password reset pending</span>
                      ) : null}
                    </Td>
                    <Td className="text-xs text-gray-500">{formatDateTime(user.lastLoginAt)}</Td>
                    <Td align="right">
                      <div className="flex justify-end gap-1.5">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(user)}>
                          Edit
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => { setResetting(user); setNewPassword(''); }}>
                          Reset password
                        </Button>
                        <Button
                          variant={user.employmentStatus === 'ACTIVE' ? 'secondary' : 'primary'}
                          size="sm"
                          onClick={() => setToggling(user)}
                        >
                          {user.employmentStatus === 'ACTIVE' ? 'Suspend' : 'Activate'}
                        </Button>
                      </div>
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            {staff.data?.meta ? (
              <Pagination meta={staff.data.meta} onPageChange={setPage} disabled={staff.loading} />
            ) : null}
          </>
        )}
        <CardBody className="border-t border-gray-100 text-xs text-gray-500">
          Suspending blocks sign-in immediately; past orders and requests keep their author’s name.
        </CardBody>
      </Card>

      {/* Create */}
      <Modal
        open={creating}
        title="New portal account"
        onClose={() => setCreating(false)}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreating(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={createAccount} loading={saving}>
              Create account
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Input
            label="Email"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Input
            label="Username"
            required
            hint="Letters, numbers, dot, dash or underscore."
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
          />
          <Input
            label="Initial password"
            type="text"
            required
            hint="At least 8 characters — they change it at first sign-in."
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input
            label="Job title"
            value={form.jobTitle}
            onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
            placeholder="Khaja server, cashier…"
          />
          <Input
            label="Monthly salary (NPR)"
            type="number"
            min="0"
            value={form.salaryRupees}
            onChange={(e) => setForm({ ...form, salaryRupees: e.target.value })}
          />
          <Input
            label="Joining date"
            type="date"
            value={form.joiningDate}
            onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
          />
        </div>
      </Modal>

      {/* Edit */}
      <Modal
        open={Boolean(editing)}
        title={`Edit ${editing?.name ?? ''}`}
        onClose={() => setEditing(null)}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={saveEdit} loading={saving}>
              Save changes
            </Button>
          </>
        }
      >
        {editing ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Name"
              required
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
            />
            <Input label="Email (fixed)" value={editForm.email} disabled />
            <Input label="Username (fixed)" value={editForm.username} disabled />
            <Input label="Phone" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
            <Input
              label="Job title"
              value={editForm.jobTitle}
              onChange={(e) => setEditForm({ ...editForm, jobTitle: e.target.value })}
            />
            <Input
              label="Monthly salary (NPR)"
              type="number"
              min="0"
              value={editForm.salaryRupees}
              onChange={(e) => setEditForm({ ...editForm, salaryRupees: e.target.value })}
            />
            <Input
              label="Joining date"
              type="date"
              value={editForm.joiningDate}
              onChange={(e) => setEditForm({ ...editForm, joiningDate: e.target.value })}
            />
            <div className="sm:col-span-2 rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600">
              Staff code <span className="font-semibold">{editing.staffCode}</span> is assigned by the system
              and never changes.
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Reset password */}
      <Modal
        open={Boolean(resetting)}
        title={`Reset password for ${resetting?.name ?? ''}`}
        onClose={() => setResetting(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetting(null)} disabled={dialogBusy}>
              Cancel
            </Button>
            <Button onClick={resetPassword} loading={dialogBusy}>
              Reset password
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-sm">
          <Input
            label="New password"
            type="text"
            required
            hint="At least 8 characters. They will be forced to change it at next sign-in."
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggling)}
        title={toggling?.employmentStatus === 'ACTIVE' ? 'Suspend this account?' : 'Activate this account?'}
        message={
          toggling ? (
            toggling.employmentStatus === 'ACTIVE' ? (
              <>
                <span className="font-medium">{toggling.name}</span> will be signed out and blocked from the
                portal until reactivated.
              </>
            ) : (
              <>
                <span className="font-medium">{toggling.name}</span> will be able to sign in again.
              </>
            )
          ) : null
        }
        confirmLabel={toggling?.employmentStatus === 'ACTIVE' ? 'Suspend' : 'Activate'}
        destructive={toggling?.employmentStatus === 'ACTIVE'}
        loading={dialogBusy}
        onConfirm={toggleStatus}
        onCancel={() => setToggling(null)}
      />
    </div>
  );
}
