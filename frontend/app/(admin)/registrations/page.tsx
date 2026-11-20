'use client';

import { useState } from 'react';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Textarea } from '../../../components/ui/Input';
import { Badge, statusTone } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LoadingState } from '../../../components/ui/Spinner';
import { Modal } from '../../../components/ui/Modal';
import { Pagination } from '../../../components/ui/Pagination';
import { Table, TBody, Td, Th, THead, Tr } from '../../../components/ui/Table';
import { useToast } from '../../../providers/ToastProvider';
import { useAsync } from '../../../hooks/useAsync';
import { customerRequestService } from '../../../lib/services/queueService';
import { ApiError } from '../../../lib/apiClient';
import type { CustomerRequest } from '../../../types/api';
import { formatDate, formatDateTime } from '../../../utils/date';

const PAGE_SIZE = 20;
type Filter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';
const FILTERS: Filter[] = ['PENDING', 'APPROVED', 'REJECTED', 'ALL'];

/**
 * New-customer queue. Approving an INDIVIDUAL/OFFICE creates the khata and an
 * EMPLOYEE creates the office staff row — in one atomic claim, so two admins
 * cannot both create the same customer.
 */
export default function CustomerRegistrationsPage() {
  const toast = useToast();

  const [filter, setFilter] = useState<Filter>('PENDING');
  const [page, setPage] = useState(1);
  const [decision, setDecision] = useState<{ request: CustomerRequest; mode: 'approve' | 'reject' } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const requests = useAsync(
    (signal) =>
      customerRequestService.list(
        { page, limit: PAGE_SIZE, ...(filter === 'ALL' ? {} : { status: filter }) },
        signal
      ),
    [page, filter]
  );

  function openDecision(request: CustomerRequest, mode: 'approve' | 'reject') {
    setDecision({ request, mode });
    setReason('');
  }

  async function submitDecision() {
    if (!decision) return;
    const { request, mode } = decision;
    if (mode === 'reject' && reason.trim().length < 2) {
      toast.error('A reason is required to reject.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'approve') {
        const approved = await customerRequestService.approve(request._id, reason.trim());
        toast.success(
          approved.createdKhataId || approved.createdStaffId
            ? `${request.name} is now a customer — you can take their first order.`
            : `${request.requestCode} approved.`
        );
      } else {
        await customerRequestService.reject(request._id, reason.trim());
        toast.success(`${request.requestCode} rejected.`);
      }
      setDecision(null);
      requests.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save the decision.');
    } finally {
      setBusy(false);
    }
  }

  const rows = requests.data?.rows ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Customer registrations</h1>
          <p className="text-sm text-gray-500">Proposed customers submitted by staff — nothing exists until approved.</p>
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((value) => (
            <Button
              key={value}
              variant={filter === value ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                setFilter(value);
                setPage(1);
              }}
            >
              {value}
            </Button>
          ))}
        </div>
      </div>

      <Card>
        <CardHeader
          title="Requests"
          subtitle={`${filter} · newest first`}
          action={
            <Button variant="secondary" size="sm" onClick={requests.reload} disabled={requests.loading}>
              Refresh
            </Button>
          }
        />
        {requests.loading ? (
          <LoadingState />
        ) : requests.error ? (
          <p className="px-5 py-4 text-sm text-red-600">{requests.error}</p>
        ) : rows.length === 0 ? (
          <EmptyState title="No registration requests" description="Nothing matches this filter." />
        ) : (
          <>
            <Table>
              <THead>
                <Tr>
                  <Th>Code</Th>
                  <Th>Name</Th>
                  <Th>Type</Th>
                  <Th>Contact</Th>
                  <Th>Submitted by</Th>
                  <Th>Status</Th>
                  <Th align="right">Actions</Th>
                </Tr>
              </THead>
              <TBody>
                {rows.map((request) => (
                  <Tr key={request._id}>
                    <Td className="font-medium text-gray-900">{request.requestCode}</Td>
                    <Td>
                      <span className="font-medium text-gray-800">{request.name}</span>
                      {request.officeKhataId ? (
                        <span className="mt-0.5 block text-[10px] text-gray-500">office attached</span>
                      ) : null}
                      {request.billingMode ? (
                        <span className="mt-0.5 block text-[10px] text-gray-500">
                          billing {request.billingMode}
                          {request.billingStartDay ? ` · day ${request.billingStartDay}` : ''}
                        </span>
                      ) : null}
                    </Td>
                    <Td>
                      <Badge tone={request.requestType === 'INDIVIDUAL' ? 'gray' : 'blue'}>
                        {request.requestType}
                      </Badge>
                    </Td>
                    <Td className="text-xs text-gray-500">
                      {request.phone || '—'}
                      {request.address ? <span className="block text-gray-400">{request.address}</span> : null}
                    </Td>
                    <Td className="text-xs text-gray-500">
                      {request.submittedByNameSnapshot}
                      <span className="block text-gray-400">{formatDateTime(request.createdAt)}</span>
                    </Td>
                    <Td>
                      <Badge tone={statusTone(request.status)}>{request.status}</Badge>
                      {request.status !== 'PENDING' && request.decisionReason ? (
                        <span className="mt-1 block max-w-[14rem] text-[10px] text-gray-500">
                          {request.decisionReason}
                        </span>
                      ) : null}
                    </Td>
                    <Td align="right">
                      {request.status === 'PENDING' ? (
                        <div className="flex justify-end gap-1.5">
                          <Button variant="secondary" size="sm" onClick={() => openDecision(request, 'reject')}>
                            Reject
                          </Button>
                          <Button size="sm" onClick={() => openDecision(request, 'approve')}>
                            Approve
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">
                          {request.status === 'APPROVED' ? formatDate(request.reviewedAt) : '—'}
                        </span>
                      )}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            {requests.data?.meta ? (
              <Pagination meta={requests.data.meta} onPageChange={setPage} disabled={requests.loading} />
            ) : null}
          </>
        )}
        <CardBody className="border-t border-gray-100 text-xs text-gray-500">
          Approving an office employee attaches them to the selected office khata; approving an individual
          or office creates a brand-new khata.
        </CardBody>
      </Card>

      <Modal
        open={Boolean(decision)}
        title={decision?.mode === 'approve' ? 'Approve registration?' : 'Reject registration?'}
        onClose={() => setDecision(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDecision(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant={decision?.mode === 'reject' ? 'danger' : 'primary'}
              onClick={submitDecision}
              loading={busy}
            >
              {decision?.mode === 'approve' ? 'Approve & create' : 'Reject'}
            </Button>
          </>
        }
      >
        {decision ? (
          <div className="flex flex-col gap-4 text-sm">
            <p className="text-gray-600">
              <span className="font-medium text-gray-900">{decision.request.name}</span> ·{' '}
              {decision.request.requestType}
              {decision.request.phone ? ` · ${decision.request.phone}` : ''}
            </p>
            {decision.mode === 'approve' ? (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                This creates the khata/staff row immediately and permanently.
              </p>
            ) : null}
            <Textarea
              label={decision.mode === 'reject' ? 'Reason (required)' : 'Note (optional)'}
              required={decision.mode === 'reject'}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={decision.mode === 'reject' ? 'Why not?' : 'Anything to remember…'}
            />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
