'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card, CardBody, CardHeader } from '../../../../components/ui/Card';
import { Button } from '../../../../components/ui/Button';
import { Badge, statusTone } from '../../../../components/ui/Badge';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { LoadingState } from '../../../../components/ui/Spinner';
import { Pagination } from '../../../../components/ui/Pagination';
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog';
import { Table, TBody, Td, Th, THead, Tr } from '../../../../components/ui/Table';
import { useToast } from '../../../../providers/ToastProvider';
import { useAsync } from '../../../../hooks/useAsync';
import { paymentRequestService, customerRequestService } from '../../../../lib/services/queueService';
import { ApiError } from '../../../../lib/apiClient';
import type { PaymentRequest } from '../../../../types/api';
import { formatNPR } from '../../../../utils/money';
import { formatDate, formatDateTime } from '../../../../utils/date';

const PAGE_SIZE = 10;
type Filter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED';

const FILTERS: Filter[] = ['ALL', 'PENDING', 'APPROVED', 'REJECTED'];

export default function StaffRequestsPage() {
  const toast = useToast();

  const [filter, setFilter] = useState<Filter>('ALL');
  const [payPage, setPayPage] = useState(1);
  const [custPage, setCustPage] = useState(1);
  const [cancelling, setCancelling] = useState<PaymentRequest | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);

  const payments = useAsync(
    (signal) =>
      paymentRequestService.list(
        { page: payPage, limit: PAGE_SIZE, ...(filter === 'ALL' ? {} : { status: filter }) },
        signal
      ),
    [payPage, filter]
  );
  const customers = useAsync(
    (signal) =>
      customerRequestService.list(
        { page: custPage, limit: PAGE_SIZE, ...(filter === 'ALL' ? {} : { status: filter }) },
        signal
      ),
    [custPage, filter]
  );

  async function cancelSelected() {
    if (!cancelling) return;
    setCancelLoading(true);
    try {
      await paymentRequestService.cancel(cancelling._id);
      toast.success('Request cancelled.');
      setCancelling(null);
      payments.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not cancel the request.');
    } finally {
      setCancelLoading(false);
    }
  }

  const paymentRows = payments.data?.rows ?? [];
  const customerRows = customers.data?.rows ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">My requests</h1>
          <p className="text-sm text-gray-500">Payments you submitted and customers you asked for.</p>
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((value) => (
            <Button
              key={value}
              variant={filter === value ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                setFilter(value);
                setPayPage(1);
                setCustPage(1);
              }}
            >
              {value}
            </Button>
          ))}
        </div>
      </div>

      <Card>
        <CardHeader
          title="Payment approvals"
          subtitle="Cash/digital received by you, waiting on admin verification"
          action={
            <Link href="/staff/orders">
              <Button variant="secondary" size="sm">From an order</Button>
            </Link>
          }
        />
        {payments.loading ? (
          <LoadingState />
        ) : payments.error ? (
          <p className="px-5 py-4 text-sm text-red-600">{payments.error}</p>
        ) : paymentRows.length === 0 ? (
          <EmptyState
            title="No payment requests"
            description="Submit one from an unpaid receipt under My orders."
          />
        ) : (
          <>
            <Table>
              <THead>
                <Tr>
                  <Th>Code</Th>
                  <Th>Payer</Th>
                  <Th align="right">Amount</Th>
                  <Th>Method</Th>
                  <Th>Status</Th>
                  <Th>Submitted</Th>
                  <Th align="right"> </Th>
                </Tr>
              </THead>
              <TBody>
                {paymentRows.map((request) => (
                  <Tr key={request._id}>
                    <Td className="font-medium text-gray-900">{request.requestCode}</Td>
                    <Td>{request.payerNameSnapshot}</Td>
                    <Td align="right">{formatNPR(request.amountPaisa)}</Td>
                    <Td>
                      {request.method}
                      {request.method === 'DIGITAL' && request.digitalChannel ? (
                        <span className="ml-1 text-xs text-gray-500">{request.digitalChannel}</span>
                      ) : null}
                    </Td>
                    <Td>
                      <Badge tone={statusTone(request.status)}>{request.status}</Badge>
                    </Td>
                    <Td className="text-xs text-gray-500">{formatDateTime(request.createdAt)}</Td>
                    <Td align="right">
                      {request.status === 'PENDING' ? (
                        <Button variant="ghost" size="sm" onClick={() => setCancelling(request)}>
                          Cancel
                        </Button>
                      ) : request.status === 'REJECTED' && request.decisionReason ? (
                        <span className="text-xs text-red-600">{request.decisionReason}</span>
                      ) : null}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            {payments.data?.meta ? (
              <Pagination meta={payments.data.meta} onPageChange={setPayPage} disabled={payments.loading} />
            ) : null}
          </>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Customer requests"
          subtitle="New customers waiting for an admin to create them"
          action={
            <Link href="/staff/customers">
              <Button variant="secondary" size="sm">New request</Button>
            </Link>
          }
        />
        {customers.loading ? (
          <LoadingState />
        ) : customers.error ? (
          <p className="px-5 py-4 text-sm text-red-600">{customers.error}</p>
        ) : customerRows.length === 0 ? (
          <EmptyState title="No customer requests" description="Ask for a new customer from the Customers screen." />
        ) : (
          <>
            <Table>
              <THead>
                <Tr>
                  <Th>Code</Th>
                  <Th>Name</Th>
                  <Th>Type</Th>
                  <Th>Status</Th>
                  <Th>Submitted</Th>
                  <Th>Decision</Th>
                </Tr>
              </THead>
              <TBody>
                {customerRows.map((request) => (
                  <Tr key={request._id}>
                    <Td className="font-medium text-gray-900">{request.requestCode}</Td>
                    <Td>{request.name}</Td>
                    <Td>{request.requestType}</Td>
                    <Td>
                      <Badge tone={statusTone(request.status)}>{request.status}</Badge>
                    </Td>
                    <Td className="text-xs text-gray-500">{formatDate(request.createdAt)}</Td>
                    <Td className="text-xs text-gray-500">
                      {request.decisionReason || request.reviewedByNameSnapshot || '—'}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            {customers.data?.meta ? (
              <Pagination meta={customers.data.meta} onPageChange={setCustPage} disabled={customers.loading} />
            ) : null}
          </>
        )}
        <CardBody className="border-t border-gray-100 text-xs text-gray-500">
          Once approved, the customer becomes searchable — you can take their first order right away.
        </CardBody>
      </Card>

      <ConfirmDialog
        open={Boolean(cancelling)}
        title="Cancel this payment request?"
        message={
          cancelling ? (
            <>
              <span className="font-medium">{cancelling.requestCode}</span> ·{' '}
              {formatNPR(cancelling.amountPaisa)} will be withdrawn. Nothing was credited, so the khata is
              unchanged.
            </>
          ) : null
        }
        confirmLabel="Cancel request"
        destructive
        loading={cancelLoading}
        onConfirm={cancelSelected}
        onCancel={() => setCancelling(null)}
      />
    </div>
  );
}
