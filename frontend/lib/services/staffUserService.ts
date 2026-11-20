import { apiClient } from '../apiClient';
import { paged, unwrap, type ListResult } from './base';
import type { StaffUser } from '../../types/api';

export interface CreateStaffUserInput {
  name: string;
  email: string;
  username: string;
  password: string;
  phone?: string;
  address?: string;
  jobTitle?: string;
  salaryPaisa?: number;
  joiningDate?: string;
  emergencyContact?: string;
  notes?: string;
}

export type UpdateStaffUserInput = Partial<Omit<CreateStaffUserInput, 'email' | 'username' | 'password'>>;

/**
 * Portal LOGIN accounts for canteen workers. Distinct from `/staff`, which is
 * the billing-ledger staff of an office — same word, different thing.
 */
export const staffUserService = {
  async create(input: CreateStaffUserInput): Promise<StaffUser> {
    const data = await apiClient.post<{ staff: StaffUser }>('/staff-users', input);
    return unwrap<StaffUser>(data, 'staff');
  },

  async list(
    params: { q?: string; employmentStatus?: string; page?: number; limit?: number },
    signal?: AbortSignal
  ): Promise<ListResult<StaffUser>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: StaffUser[] }>('/staff-users', { ...params }, signal);
    return paged(data, meta);
  },

  async detail(id: string, signal?: AbortSignal): Promise<StaffUser> {
    const data = await apiClient.get<{ staff: StaffUser }>(`/staff-users/${id}`, undefined, signal);
    return unwrap<StaffUser>(data, 'staff');
  },

  async update(id: string, patch: UpdateStaffUserInput): Promise<StaffUser> {
    const data = await apiClient.patch<{ staff: StaffUser }>(`/staff-users/${id}`, patch);
    return unwrap<StaffUser>(data, 'staff');
  },

  /** Activating/deactivating grants or revokes portal access immediately. */
  async setStatus(id: string, employmentStatus: 'ACTIVE' | 'INACTIVE'): Promise<StaffUser> {
    const data = await apiClient.patch<{ staff: StaffUser }>(`/staff-users/${id}/status`, { employmentStatus });
    return unwrap<StaffUser>(data, 'staff');
  },

  /** Admin reset — the worker must choose a new password at next sign-in. */
  async resetPassword(id: string, password: string): Promise<StaffUser> {
    const data = await apiClient.post<{ staff: StaffUser }>(`/staff-users/${id}/reset-password`, { password });
    return unwrap<StaffUser>(data, 'staff');
  },
};
