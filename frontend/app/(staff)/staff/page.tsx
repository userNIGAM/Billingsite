'use client';

import Link from 'next/link';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { StatCard } from '../../../components/ui/StatCard';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LoadingState } from '../../../components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '../../../components/ui/Table';
import { useAsync } from '../../../hooks/useAsync';
import { orderService } from '../../../lib/services/orderService';
import { formatNPR } from '../../../utils/money';
import { formatDateTime, todayBusinessDate } from '../../../utils/date';

export default function StaffHomePage() {
  const summary = useAsync((signal) => orderService.summary(signal), []);

  if (summary.loading) {
    return <LoadingState message="Loading your day…" />;
  }

  if (summary.error) {
    return (
      <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        Could not load your summary: {summary.error}
      </p>
    );
  }

  const data = summary.data;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">My day</h1>
          <p className="text-sm text-gray-500">{todayBusinessDate()}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/staff/orders/new">
            <Button>New order</Button>
          </Link>
          <Link href="/staff/visitor">
            <Button variant="secondary">Visitor sale</Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Orders today" value={String(data?.todayOrderCount ?? 0)} />
        <StatCard
          label="Sales today"
          value={formatNPR(data?.todaySalesPaisa ?? 0)}
          tone="positive"
          hint="Recorded by you"
        />
        <StatCard
          label="Payment approvals pending"
          value={String(data?.pendingPaymentRequests ?? 0)}
          tone={data && data.pendingPaymentRequests > 0 ? 'warning' : 'default'}
        />
        <StatCard
          label="Customer requests pending"
          value={String(data?.pendingCustomerRequests ?? 0)}
          tone={data && data.pendingCustomerRequests > 0 ? 'warning' : 'default'}
        />
      </div>

      <Card>
        <CardHeader
          title="Recent orders"
          subtitle="The latest receipts you recorded"
          action={
            <Link href="/staff/orders">
              <Button variant="secondary" size="sm">View all</Button>
            </Link>
          }
        />
        {!data || data.recentOrders.length === 0 ? (
          <EmptyState
            title="No orders yet today"
            description="Record your first order and it will show up here."
            action={
              <Link href="/staff/orders/new">
                <Button>New order</Button>
              </Link>
            }
          />
        ) : (
          <Table>
            <THead>
              <Tr>
                <Th>Receipt</Th>
                <Th>Customer</Th>
                <Th align="right">Items</Th>
                <Th align="right">Amount</Th>
                <Th>Status</Th>
                <Th>Time</Th>
              </Tr>
            </THead>
            <TBody>
              {data.recentOrders.map((order) => (
                <Tr key={order._id}>
                  <Td className="font-medium text-gray-900">{order.orderCode}</Td>
                  <Td>
                    <span className="font-medium text-gray-800">{order.consumerNameSnapshot}</span>
                    <span className="ml-2 text-xs text-gray-500">{order.consumerContextSnapshot}</span>
                  </Td>
                  <Td align="right">{order.lines.length}</Td>
                  <Td align="right">{formatNPR(order.totalPaisa)}</Td>
                  <Td>
                    <Badge tone={order.paidImmediately ? 'green' : 'amber'}>
                      {order.paidImmediately ? 'PAID' : order.paymentRequestId ? 'REQUESTED' : 'ON KHATA'}
                    </Badge>
                  </Td>
                  <Td className="text-xs text-gray-500">{formatDateTime(order.createdAt)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
        <CardBody className="border-t border-gray-100 text-right text-xs text-gray-500">
          Money only settles into the ledger after an admin verifies a payment.
        </CardBody>
      </Card>
    </div>
  );
}
