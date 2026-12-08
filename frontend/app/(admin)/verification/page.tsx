'use client';

import { useState } from 'react';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input, Select, Textarea } from '../../../components/ui/Input';
import { Badge, statusTone } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LoadingState } from '../../../components/ui/Spinner';
import { Modal } from '../../../components/ui/Modal';
import { Pagination } from '../../../components/ui/Pagination';
import { Table, TBody, Td, Th, THead, Tr } from '../../../components/ui/Table';
import { useToast } from '../../../providers/ToastProvider';
import { useAsync } from '../../../hooks/useAsync';
import { paymentRequestService } from '../../../lib/services/queueService';
import { ApiError } from '../../../lib/apiClient';
import type { PaymentRequest } from '../../../types/api';
import { formatNPR, paisaToRupees, rupeesToPaisa } from '../../../utils/money';
import { formatDate, formatDateTime, todayBusinessDate } from '../../../utils/date';

const PAGE_SIZE = 20;
type Filter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'ALL';
const FILTERS: Filter[] = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'ALL'];

/**
 * The admin's verification desk: staff hand in evidence of a payment, and the
 * money only enters the ledger when someone here approves it. Approving is
 * exactly-once server-side, so a double click just returns the first result.
 */
export default function PaymentVerificationPage() {
  const toast = useToast();

  const [filter, setFilter] = useState<Filter>('PENDING');
  const [page, setPage] = useState(1);

  const [decision, setDecision] = useState<{ request: PaymentRequest; mode: 'approve' | 'reject' } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState<PaymentRequest | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'DIGITAL' | 'OTHER'>('CASH');
  const [channel, setChannel] = useState<'ESEWA' | 'KHALTI' | 'BANK' | 'QR'>('ESEWA');
  const [paymentDate, setPaymentDate] = useState(todayBusinessDate());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');

  const requests = useAsync(
    (signal) =>
      paymentRequestService.list(
        { page, limit: PAGE_SIZE, ...(filter === 'ALL' ? {} : { status: filter }) },
        signal
      ),
    [page, filter]
  );

  function openDecision(request: PaymentRequest, mode: 'approve' | 'reject') {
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
        await paymentRequestService.approve(request._id, reason.trim());
        toast.success(`${request.requestCode} approved — the payment is now recorded.`);
      } else {
        await paymentRequestService.reject(request._id, reason.trim());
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

  function openEdit(request: PaymentRequest) {
    setEditing(request);
    setAmount(String(paisaToRupees(request.amountPaisa)));
    setMethod(request.method as 'CASH' | 'DIGITAL' | 'OTHER');
    setChannel((request.digitalChannel as 'ESEWA' | 'KHALTI' | 'BANK' | 'QR') ?? 'ESEWA');
    setPaymentDate(request.paymentDate || todayBusinessDate());
    setReference(request.reference);
    setNote(request.note);
  }

  async function saveEdit() {
    if (!editing) return;
    const amountPaisa = rupeesToPaisa(Number(amount));
    if (!Number.isFinite(amountPaisa) || amountPaisa <= 0) {
      toast.error('Enter a valid amount.');
      return;
    }

    setBusy(true);
    try {
      await paymentRequestService.edit(editing._id, {
        amountPaisa,
        method,
        ...(method === 'DIGITAL' ? { digitalChannel: channel } : {}),
        paymentDate,
        reference: reference.trim(),
        note: note.trim(),
      });
      toast.success(`${editing.requestCode} updated.`);
      setEditing(null);
      requests.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save the changes.');
    } finally {
      setBusy(false);
    }
  }

  const rows = requests.data?.rows ?? [];
  const pendingCount = rows.filter((row) => row.status === 'PENDING').length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Payment verification</h1>
          <p className="text-sm text-gray-500">
            Staff-submitted receipts. Approval writes the actual Payment — rejection sends it back.
          </p>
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
              {value === 'PENDING' && pendingCount > 0 && filter !== 'PENDING' ? ` (${pendingCount})` : ''}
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
          <EmptyState title="Nothing to review" description="No payment requests match this filter." />
        ) : (
          <>
            <Table>
              <THead>
                <Tr>
                  <Th>Code</Th>
                  <Th>Payer</Th>
                  <Th align="right">Amount</Th>
                  <Th>Method</Th>
                  <Th>Date</Th>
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
                      {request.payerNameSnapshot}
                      {request.reference ? (
                        <span className="ml-2 text-xs text-gray-500">ref {request.reference}</span>
                      ) : null}
                    </Td>
                    <Td align="right">{formatNPR(request.amountPaisa)}</Td>
                    <Td>
                      {request.method}
                      {request.method === 'DIGITAL' && request.digitalChannel ? (
                        <span className="ml-1 text-xs text-gray-500">{request.digitalChannel}</span>
                      ) : null}
                    </Td>
                    <Td className="text-xs text-gray-500">{formatDate(request.paymentDate)}</Td>
                    <Td className="text-xs text-gray-500">
                      {request.submittedByNameSnapshot}
                      <span className="block text-gray-400">{formatDateTime(request.createdAt)}</span>
                    </Td>
                    <Td>
                      <Badge tone={statusTone(request.status)}>{request.status}</Badge>
                      {request.status === 'APPROVED' && request.paymentId ? (
                        <span className="mt-1 block text-[10px] text-gray-400">payment recorded</span>
                      ) : null}
                      {request.status === 'REJECTED' && request.decisionReason ? (
                        <span className="mt-1 block max-w-[14rem] text-[10px] text-red-500">
                          {request.decisionReason}
                        </span>
                      ) : null}
                    </Td>
                    <Td align="right">
                      {request.status === 'PENDING' ? (
                        <div className="flex justify-end gap-1.5">
                          <Button variant="ghost" size="sm" onClick={() => openEdit(request)}>
                            Edit
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => openDecision(request, 'reject')}>
                            Reject
                          </Button>
                          <Button size="sm" onClick={() => openDecision(request, 'approve')}>
                            Approve
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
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
          Approval is atomic: whichever admin clicks first wins, the second gets a “already reviewed”
          notice.
        </CardBody>
      </Card>

      {/* Approve / reject */}
      <Modal
        open={Boolean(decision)}
        title={decision?.mode === 'approve' ? 'Approve payment?' : 'Reject payment request?'}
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
              {decision?.mode === 'approve' ? 'Approve & record payment' : 'Reject'}
            </Button>
          </>
        }
      >
        {decision ? (
          <div className="flex flex-col gap-4 text-sm">
            <p className="text-gray-600">
              <span className="font-medium text-gray-900">{decision.request.requestCode}</span> ·{' '}
              {decision.request.payerNameSnapshot} ·{' '}
              <span className="font-medium text-gray-900">{formatNPR(decision.request.amountPaisa)}</span>{' '}
              via {decision.request.method}
            </p>
            {decision.mode === 'approve' ? (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                This allocates the money across the payer’s open bills (FIFO); any remainder becomes credit
                on their khata.
              </p>
            ) : null}
            <Textarea
              label={decision.mode === 'reject' ? 'Reason (required)' : 'Note (optional)'}
              required={decision.mode === 'reject'}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={decision.mode === 'reject' ? 'Why is this not acceptable?' : 'Anything to remember…'}
            />
          </div>
        ) : null}
      </Modal>

      {/* Edit pending request */}
      <Modal
        open={Boolean(editing)}
        title={`Edit ${editing?.requestCode ?? ''}`}
        onClose={() => setEditing(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={saveEdit} loading={busy}>
              Save changes
            </Button>
          </>
        }
      >
        {editing ? (
          <div className="flex flex-col gap-4">
            <Input
              label="Amount"
              type="number"
              min="1"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <Select label="Method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              <option value="CASH">Cash</option>
              <option value="DIGITAL">Digital wallet</option>
              <option value="OTHER">Other</option>
            </Select>
            {method === 'DIGITAL' ? (
              <Select
                label="Wallet / channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value as typeof channel)}
              >
                <option value="ESEWA">eSewa</option>
                <option value="KHALTI">Khalti</option>
                <option value="BANK">Bank transfer</option>
                <option value="QR">QR</option>
              </Select>
            ) : null}
            <Input
              label="Payment date"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
            />
            <Input
              label="Reference"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Txn ID / receipt no."
            />
            <Textarea label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
            <p className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600">
              Editing keeps the request pending — it does not record anything on its own.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
