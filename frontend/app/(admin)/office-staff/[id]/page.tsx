'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '../../../../components/ui/Card';
import { Button } from '../../../../components/ui/Button';
import { Badge, statusTone } from '../../../../components/ui/Badge';
import { StatCard } from '../../../../components/ui/StatCard';
import { Table, TBody, Td, Th, THead, Tr } from '../../../../components/ui/Table';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { LoadingState } from '../../../../components/ui/Spinner';
import { useAsync } from '../../../../hooks/useAsync';
import { khataService } from '../../../../lib/services/khataService';
import { formatNPR } from '../../../../utils/money';
import { formatDate } from '../../../../utils/date';

export default function StaffProfilePage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const summary = useAsync((signal) => khataService.staffSummary(id, signal), [id]);

  if (summary.loading) return <LoadingState message="Loading staff…" />;
  if (summary.error || !summary.data) {
    return (
      <Card>
        <EmptyState
          title="Staff member not found"
          description={summary.error ?? 'They may have been removed.'}
          action={
            <Link href="/office-staff">
              <Button variant="secondary">Back to staff</Button>
            </Link>
          }
        />
      </Card>
    );
  }

  const { staff, duePaisa, bills, payments, consumption } = summary.data;
  const isSelf = staff.billingResponsibility === 'SELF';

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={staff.name}
        description={`${staff.khataName || 'Office'} · ${staff.bossName ? `Boss: ${staff.bossName}` : 'Office pool'} · ${
          isSelf ? 'Pays personally' : 'Office pays'
        }`}
        actions={
          <>
            <Link href="/khaja">
              <Button variant="secondary">Record khaja</Button>
            </Link>
            {isSelf ? (
              <Link href={`/payments?khataId=${staff.khataId}&staffId=${staff._id}&record=1`}>
                <Button variant="secondary">Record payment</Button>
              </Link>
            ) : null}
            <Link href={`/bills?khataId=${staff.khataId}&staffId=${staff._id}`}>
              <Button>Bills</Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={isSelf ? 'Outstanding' : 'Paid by office'}
          value={isSelf ? formatNPR(duePaisa) : '—'}
          tone={isSelf && duePaisa > 0 ? 'warning' : 'default'}
          hint={
            isSelf
              ? undefined
              : `Their orders bill the ${staff.bossName ? `boss (${staff.bossName})` : 'office pool'}, not this person.`
          }
        />
        <StatCard label="Billing" value={isSelf ? 'Self' : 'Office'} hint={isSelf ? 'Personal ledger' : 'No personal ledger'} />
        <StatCard label="Status" value={staff.status} hint={staff.phone || 'No phone on file'} />
        <StatCard label="Started" value={formatDate(staff.startDate)} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Office" subtitle="Where this person records khaja." />
          <CardBody className="flex flex-col gap-2 text-sm">
            <p>
              <span className="text-gray-500">Office:</span>{' '}
              <Link href={`/khatas/${staff.khataId}`} className="font-medium text-brand-700 hover:underline">
                {staff.khataName || staff.khataId}
              </Link>
            </p>
            <p>
              <span className="text-gray-500">Billing group:</span>{' '}
              {staff.bossId ? (
                <Link href={`/offices/${staff.bossId}`} className="font-medium text-brand-700 hover:underline">
                  {staff.bossName || staff.bossId}
                </Link>
              ) : (
                <Badge tone="gray">Office pool</Badge>
              )}
            </p>
            <p>
              <span className="text-gray-500">Office status:</span>{' '}
              <Badge tone={statusTone(staff.officeStatus)}>{staff.officeStatus}</Badge>
            </p>
            <p>
              <span className="text-gray-500">Address:</span> {staff.address || '—'}
            </p>
            {staff.notes ? (
              <p>
                <span className="text-gray-500">Notes:</span> {staff.notes}
              </p>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Recent orders"
            subtitle="This person's khaja history, regardless of who pays."
          />
          {consumption.length === 0 ? (
            <EmptyState title="No orders yet" description="Record khaja for this person to build their history." />
          ) : (
            <Table>
              <THead>
                <Tr>
                  <Th>Date</Th>
                  <Th>Item</Th>
                  <Th align="right">Qty</Th>
                  <Th align="right">Total</Th>
                </Tr>
              </THead>
              <TBody>
                {consumption.map((tx) => (
                  <Tr key={tx._id}>
                    <Td>{formatDate(tx.businessDate)}</Td>
                    <Td>
                      {tx.itemNameSnapshot}
                      {tx.servingLabel ? (
                        <span className="ml-1 text-xs text-gray-500">({tx.servingLabel})</span>
                      ) : null}
                    </Td>
                    <Td align="right">{tx.quantity}</Td>
                    <Td align="right" className="font-medium">
                      {formatNPR(tx.totalPaisa)}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </div>

      {isSelf ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Bills" subtitle="Personal bills for this staff member." />
            {bills.length === 0 ? (
              <EmptyState title="No personal bills yet" description="Generate a bill once they have khaja records." />
            ) : (
              <Table>
                <THead>
                  <Tr>
                    <Th>Bill</Th>
                    <Th>Period</Th>
                    <Th align="right">Due</Th>
                    <Th align="right"> </Th>
                  </Tr>
                </THead>
                <TBody>
                  {bills.map((b) => (
                    <Tr key={b._id}>
                      <Td className="font-mono text-xs">{b.billNumber}</Td>
                      <Td className="text-xs">
                        {formatDate(b.periodStart)} – {formatDate(b.periodEnd)}
                      </Td>
                      <Td align="right" className="font-medium">
                        {formatNPR(b.duePaisa)}
                      </Td>
                      <Td align="right">
                        <Link href={`/bills/${b._id}`}>
                          <Button variant="secondary" size="sm">
                            Open
                          </Button>
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader title="Payments" subtitle="Receipts recorded against this person." />
            {payments.length === 0 ? (
              <EmptyState title="No payments yet" description="Record a payment to see the receipt history." />
            ) : (
              <Table>
                <THead>
                  <Tr>
                    <Th>Date</Th>
                    <Th>Receipt</Th>
                    <Th align="right">Amount</Th>
                  </Tr>
                </THead>
                <TBody>
                  {payments.map((p) => (
                    <Tr key={p._id}>
                      <Td>{formatDate(p.paymentDate)}</Td>
                      <Td className="font-mono text-xs">{p.paymentCode}</Td>
                      <Td align="right" className="font-medium">
                        {formatNPR(p.amountPaisa)}
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
