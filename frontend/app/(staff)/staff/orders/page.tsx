'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card, CardHeader } from '../../../../components/ui/Card';
import { Button } from '../../../../components/ui/Button';
import { Input, Select, Textarea } from '../../../../components/ui/Input';
import { Badge } from '../../../../components/ui/Badge';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { LoadingState } from '../../../../components/ui/Spinner';
import { Modal } from '../../../../components/ui/Modal';
import { Pagination } from '../../../../components/ui/Pagination';
import { Table, TBody, Td, Th, THead, Tr } from '../../../../components/ui/Table';
import { useToast } from '../../../../providers/ToastProvider';
import { useAsync } from '../../../../hooks/useAsync';
import { orderService } from '../../../../lib/services/orderService';
import { paymentRequestService } from '../../../../lib/services/queueService';
import { ApiError } from '../../../../lib/apiClient';
import type { StaffOrder } from '../../../../types/api';
import { formatNPR, rupeesToPaisa, paisaToRupees } from '../../../../utils/money';
import { formatDateTime, todayBusinessDate } from '../../../../utils/date';

const PAGE_SIZE = 20;

export default function MyOrdersPage() {
  const toast = useToast();

  const [page, setPage] = useState(1);
  const [date, setDate] = useState('');
  const [detail, setDetail] = useState<StaffOrder | null>(null);
  const [paying, setPaying] = useState<StaffOrder | null>(null);

  // Payment request form state (owned by the modal).
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'DIGITAL' | 'OTHER'>('CASH');
  const [channel, setChannel] = useState<'ESEWA' | 'KHALTI' | 'BANK' | 'QR'>('ESEWA');
  const [paymentDate, setPaymentDate] = useState(todayBusinessDate());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const orders = useAsync(
    (signal) => orderService.list({ page, limit: PAGE_SIZE, ...(date ? { businessDate: date } : {}) }, signal),
    [page, date]
  );

  function openPayment(order: StaffOrder) {
    setPaying(order);
    setAmount(String(paisaToRupees(order.totalPaisa)));
    setMethod('CASH');
    setChannel('ESEWA');
    setPaymentDate(order.businessDate || todayBusinessDate());
    setReference('');
    setNote('');
  }

  async function submitPaymentRequest() {
    if (!paying) return;
    const amountPaisa = rupeesToPaisa(Number(amount));
    if (!Number.isFinite(amountPaisa) || amountPaisa <= 0) {
      toast.error('Enter a valid amount.');
      return;
    }

    setSubmitting(true);
    try {
      const request = await paymentRequestService.submit({
        khataId: paying.khataId,
        bossId: paying.bossId,
        staffId: paying.staffId,
        amountPaisa,
        method,
        ...(method === 'DIGITAL' ? { digitalChannel: channel } : {}),
        paymentDate,
        ...(reference.trim() ? { reference: reference.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      toast.success(`Submitted ${request.requestCode} for verification.`);
      setPaying(null);
      orders.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not submit the payment.');
    } finally {
      setSubmitting(false);
    }
  }

  const rows = orders.data?.rows ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">My orders</h1>
          <p className="text-sm text-gray-500">Receipts you recorded — unpaid ones can be settled below.</p>
        </div>
        <div className="flex gap-2">
          <Input type="date" label="Business date" value={date} onChange={(e) => { setDate(e.target.value); setPage(1); }} />
          <div className="flex items-end pb-0.5">
            {date ? (
              <Button variant="ghost" size="sm" onClick={() => { setDate(''); setPage(1); }}>
                Clear
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Receipts"
          subtitle={date ? `Filtered to ${date}` : 'All dates, newest first'}
          action={
            <Link href="/staff/orders/new">
              <Button size="sm">New order</Button>
            </Link>
          }
        />
        {orders.loading ? (
          <LoadingState />
        ) : orders.error ? (
          <p className="px-5 py-4 text-sm text-red-600">{orders.error}</p>
        ) : rows.length === 0 ? (
          <EmptyState title="No orders here yet" description="Record one from the New order screen." />
        ) : (
          <>
            <Table>
              <THead>
                <Tr>
                  <Th>Receipt</Th>
                  <Th>Customer</Th>
                  <Th align="right">Items</Th>
                  <Th align="right">Amount</Th>
                  <Th>Status</Th>
                  <Th>Date</Th>
                  <Th align="right"> </Th>
                </Tr>
              </THead>
              <TBody>
                {rows.map((order) => (
                  <Tr key={order._id}>
                    <Td className="font-medium text-gray-900">{order.orderCode}</Td>
                    <Td>
                      <span className="font-medium text-gray-800">{order.consumerNameSnapshot}</span>
                      <span className="ml-2 text-xs text-gray-500">{order.consumerContextSnapshot}</span>
                    </Td>
                    <Td align="right">{order.lines.length}</Td>
                    <Td align="right">{formatNPR(order.totalPaisa)}</Td>
                    <Td>
                      <Badge tone={order.paidImmediately ? 'green' : order.paymentRequestId ? 'blue' : 'amber'}>
                        {order.paidImmediately
                          ? 'PAID'
                          : order.paymentRequestId
                            ? 'AWAITING VERIFY'
                            : 'ON KHATA'}
                      </Badge>
                    </Td>
                    <Td className="text-xs text-gray-500">{order.businessDate}</Td>
                    <Td align="right">
                      <div className="flex justify-end gap-1.5">
                        <Button variant="ghost" size="sm" onClick={() => setDetail(order)}>
                          View
                        </Button>
                        {!order.paidImmediately && !order.paymentRequestId ? (
                          <Button size="sm" onClick={() => openPayment(order)}>
                            Submit payment
                          </Button>
                        ) : null}
                      </div>
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            {orders.data?.meta ? (
              <Pagination meta={orders.data.meta} onPageChange={setPage} disabled={orders.loading} />
            ) : null}
          </>
        )}
      </Card>

      {/* Receipt detail */}
      <Modal open={Boolean(detail)} title={`Receipt ${detail?.orderCode ?? ''}`} onClose={() => setDetail(null)} size="lg">
        {detail ? (
          <div className="flex flex-col gap-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-gray-900">{detail.consumerNameSnapshot}</p>
                <p className="text-xs text-gray-500">
                  {detail.consumerContextSnapshot} · {detail.businessDate}
                </p>
              </div>
              <Badge tone={detail.paidImmediately ? 'green' : 'amber'}>
                {detail.paidImmediately ? 'PAID' : 'ON KHATA'}
              </Badge>
            </div>

            <Table>
              <THead>
                <Tr>
                  <Th>Item</Th>
                  <Th align="right">Qty</Th>
                  <Th align="right">Amount</Th>
                </Tr>
              </THead>
              <TBody>
                {detail.lines.map((line, index) => (
                  <Tr key={line.transactionId ?? `${line.itemId}-${index}`}>
                    <Td>
                      {line.itemNameSnapshot}
                      {line.servingLabel ? (
                        <span className="ml-2 text-xs text-gray-500">{line.servingLabel}</span>
                      ) : null}
                    </Td>
                    <Td align="right">{line.quantity}</Td>
                    <Td align="right">{formatNPR(line.totalPaisa)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>

            <div className="flex items-center justify-between border-t border-gray-100 pt-3">
              <span className="text-gray-500">Total</span>
              <span className="font-semibold text-gray-900">{formatNPR(detail.totalPaisa)}</span>
            </div>

            {detail.notes ? <p className="text-xs text-gray-500">Note: {detail.notes}</p> : null}
            <p className="text-xs text-gray-500">Recorded {formatDateTime(detail.createdAt)}</p>
          </div>
        ) : null}
      </Modal>

      {/* Payment request */}
      <Modal
        open={Boolean(paying)}
        title="Submit payment for verification"
        onClose={() => setPaying(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPaying(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={submitPaymentRequest} loading={submitting}>
              Submit request
            </Button>
          </>
        }
      >
        {paying ? (
          <div className="flex flex-col gap-4 text-sm">
            <p className="text-gray-600">
              Receipt <span className="font-medium text-gray-900">{paying.orderCode}</span> ·{' '}
              {paying.consumerNameSnapshot} ·{' '}
              <span className="font-medium text-gray-900">{formatNPR(paying.totalPaisa)}</span>
            </p>
            <Input
              label="Amount received"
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
              <Select label="Wallet / channel" value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)}>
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
              label="Reference (optional)"
              placeholder="Txn ID / receipt no."
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
            <Textarea label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
              An admin verifies this before it becomes a payment on the customer’s khata.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
