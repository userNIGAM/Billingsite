'use client';

import { useState } from 'react';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LoadingState } from '../../../components/ui/Spinner';
import { Pagination } from '../../../components/ui/Pagination';
import { Table, TBody, Td, Th, THead, Tr } from '../../../components/ui/Table';
import { useAsync } from '../../../hooks/useAsync';
import { visitorOrderService } from '../../../lib/services/orderService';
import { formatNPR } from '../../../utils/money';
import { formatDate, startOfMonth, todayBusinessDate } from '../../../utils/date';

const PAGE_SIZE = 25;

/**
 * Temporary-visitor sales: kept out of every credit ledger, paid on the spot,
 * and pruned once their month is finalized. `retentionDeleteAfter` is the date
 * the retention job is allowed to remove the row (and its paid details).
 */
export default function VisitorOrdersPage() {
  const [from, setFrom] = useState(startOfMonth());
  const [to, setTo] = useState(todayBusinessDate());
  const [page, setPage] = useState(1);

  const orders = useAsync(
    (signal) => visitorOrderService.list({ from, to, page, limit: PAGE_SIZE }, signal),
    [from, to, page]
  );

  const rows = orders.data?.rows ?? [];
  const totals = rows.reduce(
    (acc, row) => ({
      total: acc.total + row.totalPaisa,
      paid: acc.paid + row.amountPaidPaisa,
      due: acc.due + row.duePaisa,
    }),
    { total: 0, paid: 0, due: 0 }
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Visitor sales</h1>
          <p className="text-sm text-gray-500">
            Walk-in cash sales. Rows are deleted (paid details included) once their month is finalized.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Input
            label="From"
            type="date"
            className="w-40"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
          <Input
            label="To"
            type="date"
            className="w-40"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <p className="text-sm text-gray-600">Sales in range</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-gray-900">{formatNPR(totals.total)}</p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <p className="text-sm text-gray-600">Paid on the spot</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-brand-700">{formatNPR(totals.paid)}</p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <p className="text-sm text-gray-600">Still due (before cleanup)</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-amber-700">{formatNPR(totals.due)}</p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <p className="text-sm text-gray-600">Rows shown</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-gray-900">
            {orders.data?.meta.total ?? rows.length}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Visitor orders"
          subtitle={`${formatDate(from)} → ${formatDate(to)}`}
          action={
            <Button variant="secondary" size="sm" onClick={orders.reload} disabled={orders.loading}>
              Refresh
            </Button>
          }
        />
        {orders.loading ? (
          <LoadingState />
        ) : orders.error ? (
          <p className="px-5 py-4 text-sm text-red-600">{orders.error}</p>
        ) : rows.length === 0 ? (
          <EmptyState title="No visitor sales in this range" />
        ) : (
          <>
            <Table>
              <THead>
                <Tr>
                  <Th>Code</Th>
                  <Th>Visitor</Th>
                  <Th>Date</Th>
                  <Th align="right">Items</Th>
                  <Th align="right">Total</Th>
                  <Th align="right">Paid</Th>
                  <Th align="right">Due</Th>
                  <Th>Recorded by</Th>
                  <Th>Prunable after</Th>
                </Tr>
              </THead>
              <TBody>
                {rows.map((order) => (
                  <Tr key={order._id}>
                    <Td className="font-medium text-gray-900">{order.visitCode}</Td>
                    <Td>
                      {order.visitorName || 'Walk-in'}
                      {order.visitorPhone ? (
                        <span className="ml-2 text-xs text-gray-500">{order.visitorPhone}</span>
                      ) : null}
                    </Td>
                    <Td className="text-xs text-gray-500">{order.businessDate}</Td>
                    <Td align="right">{order.lines.length}</Td>
                    <Td align="right">{formatNPR(order.totalPaisa)}</Td>
                    <Td align="right">{formatNPR(order.amountPaidPaisa)}</Td>
                    <Td align="right">
                      {order.duePaisa > 0 ? (
                        <Badge tone="amber">{formatNPR(order.duePaisa)}</Badge>
                      ) : (
                        <Badge tone="green">SETTLED</Badge>
                      )}
                    </Td>
                    <Td className="text-xs text-gray-500">{order.recordedByNameSnapshot}</Td>
                    <Td className="text-xs text-gray-500">{formatDate(order.retentionDeleteAfter)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            {orders.data?.meta ? (
              <Pagination meta={orders.data.meta} onPageChange={setPage} disabled={orders.loading} />
            ) : null}
          </>
        )}
        <CardBody className="border-t border-gray-100 text-xs text-gray-500">
          Due amounts are informational: visitors are expected to settle on the spot, and unpaid rows
          survive until the month closes so nothing disappears while money is outstanding.
        </CardBody>
      </Card>
    </div>
  );
}
