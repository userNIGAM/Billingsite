'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Card } from '../../../../components/ui/Card';
import { Button } from '../../../../components/ui/Button';
import { Input, Select, Textarea } from '../../../../components/ui/Input';
import { Badge, statusTone } from '../../../../components/ui/Badge';
import { Modal } from '../../../../components/ui/Modal';
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog';
import { StatCard } from '../../../../components/ui/StatCard';
import { Table, TBody, Td, Th, THead, Tr } from '../../../../components/ui/Table';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { LoadingState } from '../../../../components/ui/Spinner';
import { Pagination } from '../../../../components/ui/Pagination';
import { useToast } from '../../../../providers/ToastProvider';
import { useAsync } from '../../../../hooks/useAsync';
import { khataService } from '../../../../lib/services/khataService';
import { billService, consumptionService, paymentService } from '../../../../lib/services/operationService';
import { ApiError } from '../../../../lib/apiClient';
import type { KhataLedgerSummary } from '../../../../types/api';
import { formatNPR, rupeesToPaisa, paisaToRupees } from '../../../../utils/money';
import { formatDate, startOfMonth, todayBusinessDate } from '../../../../utils/date';

type Tab = 'overview' | 'orders' | 'payments' | 'bills';

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'orders', label: 'Orders' },
  { key: 'payments', label: 'Payments' },
  { key: 'bills', label: 'Bills' },
];

export default function KhataDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const toast = useToast();

  const [tab, setTab] = useState<Tab>('overview');
  const [from, setFrom] = useState(startOfMonth());
  const [to, setTo] = useState(todayBusinessDate());

  const [editOpen, setEditOpen] = useState(false);
  const [bossOpen, setBossOpen] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const detail = useAsync((signal) => khataService.detail(id, signal), [id]);
  const ledger = useAsync(
    (signal) =>
      khataService.ledgerSummary(id, { from: from || undefined, to: to || undefined }, signal),
    [id, from, to]
  );

  if (detail.loading) return <LoadingState message="Loading khata…" />;
  if (detail.error || !detail.data) {
    return (
      <Card>
        <EmptyState
          title="Khata not found"
          description={detail.error ?? 'It may have been removed.'}
          action={
            <Link href="/khatas">
              <Button variant="secondary">Back to khatas</Button>
            </Link>
          }
        />
      </Card>
    );
  }

  const {
    khata,
    bosses: bossRows,
    staff: staffRows,
    duePaisa,
    officeOwnedOutstandingPaisa,
    memberOutstandingPaisa,
    combinedOutstandingPaisa,
    currentPeriod,
  } = detail.data;
  const billingMode = khata.billingMode ?? (khata.type === 'OFFICE' ? 'MIXED' : null);
  const isDirectOffice = khata.type === 'OFFICE' && billingMode === 'DIRECT';
  const isGroupsOffice = khata.type === 'OFFICE' && billingMode === 'GROUPS';
  const billingModeLabel: Record<string, string> = {
    DIRECT: 'Office pays directly',
    GROUPS: 'Bosses and staff only',
    MIXED: 'Office + bosses + staff',
  };

  const tabCount = (key: Tab): number | null => {
    if (!ledger.data) return null;
    if (key === 'orders') return ledger.data.orderTotals.count;
    if (key === 'payments') return ledger.data.paymentTotals.count;
    if (key === 'bills') return ledger.data.billTotals.count;
    return null;
  };

  async function setStatus(status: 'ACTIVE' | 'OFFLINE') {
    try {
      await khataService.changeStatus(id, status);
      toast.success(status === 'ACTIVE' ? 'Khata is active again.' : 'Khata moved offline.');
      detail.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update status.');
    }
  }

  async function archive() {
    try {
      await khataService.archive(id);
      toast.success('Khata archived.');
      detail.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not archive the khata.');
    } finally {
      setConfirmArchive(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={khata.displayName}
        description={`${khata.khataCode} · ${khata.type}${billingMode ? ` · ${billingModeLabel[billingMode] ?? billingMode}` : ''}`}
        actions={
          <>
            <Link href="/khaja">
              <Button variant="secondary">Record khaja</Button>
            </Link>
            <Link href={`/payments?khataId=${id}&record=1`}>
              <Button variant="secondary">Record payment</Button>
            </Link>
            <Link href={`/bills?khataId=${id}&generate=1`}>
              <Button>Generate bill</Button>
            </Link>
            <Button variant="secondary" onClick={() => setEditOpen(true)}>
              Edit account
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={khata.type === 'OFFICE' ? 'Office-owned outstanding' : 'Outstanding'}
          value={formatNPR(khata.type === 'OFFICE' ? (officeOwnedOutstandingPaisa ?? 0) : duePaisa)}
          tone={(khata.type === 'OFFICE' ? officeOwnedOutstandingPaisa ?? 0 : duePaisa) > 0 ? 'warning' : 'positive'}
        />
        {khata.type === 'OFFICE' ? (
          <StatCard
            label="Member outstanding"
            value={formatNPR(memberOutstandingPaisa ?? 0)}
            hint="Informational only; not added to office-owned outstanding"
            tone={(memberOutstandingPaisa ?? 0) > 0 ? 'warning' : 'positive'}
          />
        ) : null}
        {khata.type === 'OFFICE' ? (
          <StatCard
            label="Combined outstanding"
            value={formatNPR(combinedOutstandingPaisa ?? 0)}
            hint="Office and member balances combined for information only"
            tone={(combinedOutstandingPaisa ?? 0) > 0 ? 'warning' : 'positive'}
          />
        ) : null}
        <StatCard
          label={khata.type === 'OFFICE' ? 'Office opening balance' : 'Opening balance'}
          value={formatNPR(khata.openingBalancePaisa)}
          hint={
            khata.type === 'OFFICE'
              ? isGroupsOffice
                ? 'GROUPS offices have no office ledger — dues live on bosses and staff'
                : 'The office’s own ledger; boss and staff openings are on their own rows'
              : undefined
          }
        />
        <StatCard
          label="Current period"
          value={`${formatDate(currentPeriod.periodStart)} – ${formatDate(currentPeriod.periodEnd)}`}
        />
        <StatCard label="Status" value={khata.status} hint={khata.phone || 'No phone on file'} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-3 py-2 sm:px-4">
          <div className="flex flex-wrap gap-1">
            {TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`min-h-9 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  tab === item.key
                    ? 'bg-brand-700 text-white'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                {item.label}
                {tabCount(item.key) != null ? (
                  <span
                    className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      tab === item.key ? 'bg-white/20' : 'bg-gray-200 text-gray-700'
                    }`}
                  >
                    {tabCount(item.key)}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          {tab !== 'overview' && tab !== 'bills' ? (
            <div className="flex flex-wrap items-end gap-2">
              <Input
                label="From"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
              <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFrom('');
                  setTo('');
                }}
              >
                All time
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFrom(startOfMonth());
                  setTo(todayBusinessDate());
                }}
              >
                This month
              </Button>
            </div>
          ) : null}
        </div>

        {tab === 'overview' ? (
          <OverviewTab
            khata={khata}
            bossRows={bossRows}
            staffRows={staffRows}
            duePaisa={duePaisa}
            officeOwnedOutstandingPaisa={officeOwnedOutstandingPaisa}
            combinedOutstandingPaisa={combinedOutstandingPaisa}
            currentPeriod={currentPeriod}
            billingMode={billingMode}
            billingModeLabel={billingModeLabel}
            isDirectOffice={isDirectOffice}
            isGroupsOffice={isGroupsOffice}
            summary={ledger.data}
            summaryLoading={ledger.loading}
            from={from}
            to={to}
            onAddBoss={() => setBossOpen(true)}
            onEdit={() => setEditOpen(true)}
            onToggleStatus={() => void setStatus(khata.status === 'ACTIVE' ? 'OFFLINE' : 'ACTIVE')}
            onArchive={() => setConfirmArchive(true)}
            onBossChanged={() => detail.reload()}
          />
        ) : null}

        {tab === 'orders' ? (
          <OrdersTab khataId={id} from={from} to={to} summary={ledger.data} />
        ) : null}

        {tab === 'payments' ? (
          <PaymentsTab khataId={id} from={from} to={to} summary={ledger.data} />
        ) : null}

        {tab === 'bills' ? <BillsTab khataId={id} summary={ledger.data} /> : null}
      </Card>

      <EditKhataModal
        open={editOpen}
        khataId={id}
        isOffice={khata.type === 'OFFICE'}
        isGroups={isGroupsOffice}
        initial={{
          displayName: khata.displayName,
          phone: khata.phone,
          address: khata.address,
          notes: khata.notes,
          openingBalancePaisa: khata.openingBalancePaisa,
        }}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setEditOpen(false);
          detail.reload();
          ledger.reload();
        }}
      />

      <AddBossModal
        open={bossOpen}
        khataId={id}
        onClose={() => setBossOpen(false)}
        onSaved={() => {
          setBossOpen(false);
          detail.reload();
        }}
      />

      <ConfirmDialog
        open={confirmArchive}
        title="Archive this khata?"
        message="Archiving keeps all history but stops new entries and bills."
        confirmLabel="Archive"
        destructive
        onCancel={() => setConfirmArchive(false)}
        onConfirm={archive}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

function OverviewTab({
  khata,
  bossRows,
  staffRows,
  duePaisa,
  officeOwnedOutstandingPaisa,
  combinedOutstandingPaisa,
  currentPeriod,
  billingMode,
  billingModeLabel,
  isDirectOffice,
  isGroupsOffice,
  summary,
  summaryLoading,
  from,
  to,
  onAddBoss,
  onEdit,
  onToggleStatus,
  onArchive,
  onBossChanged,
}: {
  khata: {
    type: 'INDIVIDUAL' | 'OFFICE';
    displayName: string;
    status: string;
    startDate: string;
    billingStartDay: number;
    phone: string;
    address: string;
    notes: string;
    openingBalancePaisa: number;
    billingMode?: string | null;
  };
  bossRows: Array<{
    _id: string;
    name: string;
    phone?: string;
    isDefault: boolean;
    status: string;
    duePaisa: number;
    staffCount: number;
  }>;
  staffRows: Array<{
    _id: string;
    name: string;
    phone: string;
    bossId: string | null;
    bossName?: string;
    billingResponsibility: 'OFFICE' | 'SELF';
    status: string;
    duePaisa?: number;
  }>;
  duePaisa: number;
  officeOwnedOutstandingPaisa: number;
  combinedOutstandingPaisa: number;
  currentPeriod: { periodStart: string; periodEnd: string };
  billingMode: string | null;
  billingModeLabel: Record<string, string>;
  isDirectOffice: boolean;
  isGroupsOffice: boolean;
  summary: KhataLedgerSummary | null;
  summaryLoading: boolean;
  from: string;
  to: string;
  onAddBoss: () => void;
  onEdit: () => void;
  onToggleStatus: () => void;
  onArchive: () => void;
  onBossChanged: () => void;
}) {
  const toast = useToast();
  const rangeLabel = from || to ? `${from ? formatDate(from) : 'Start'} – ${to ? formatDate(to) : 'Today'}` : 'All time';

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-gray-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-gray-900">Profile</h2>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={onEdit}>
                Edit
              </Button>
              <Button variant="secondary" size="sm" onClick={onToggleStatus}>
                {khata.status === 'ACTIVE' ? 'Mark offline' : 'Reactivate'}
              </Button>
              <Button variant="danger" size="sm" onClick={onArchive}>
                Archive
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 px-4 py-4 text-sm sm:grid-cols-2">
            <p>
              <span className="text-gray-500">Type:</span>{' '}
              <Badge tone={khata.type === 'OFFICE' ? 'blue' : 'gray'}>{khata.type}</Badge>
            </p>
            {khata.type === 'OFFICE' && billingMode ? (
              <p>
                <span className="text-gray-500">Billing mode:</span>{' '}
                <Badge tone={isDirectOffice ? 'green' : isGroupsOffice ? 'amber' : 'blue'}>
                  {billingModeLabel[billingMode] ?? billingMode}
                </Badge>
              </p>
            ) : null}
            <p>
              <span className="text-gray-500">Status:</span>{' '}
              <Badge tone={statusTone(khata.status)}>{khata.status}</Badge>
            </p>
            <p>
              <span className="text-gray-500">Start date:</span> {formatDate(khata.startDate)}
            </p>
            <p>
              <span className="text-gray-500">Billing start day:</span> {khata.billingStartDay}
            </p>
            <p>
              <span className="text-gray-500">Phone:</span> {khata.phone || '—'}
            </p>
            <p>
              <span className="text-gray-500">Address:</span> {khata.address || '—'}
            </p>
            {khata.notes ? (
              <p className="sm:col-span-2">
                <span className="text-gray-500">Notes:</span> {khata.notes}
              </p>
            ) : null}
          </div>
        </section>

        <section className="rounded-lg border border-gray-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-gray-900">
              {khata.type === 'OFFICE' ? 'All associated ledgers' : 'Ledger totals'}
            </h2>
            <span className="text-xs text-gray-500">{rangeLabel}</span>
          </div>
          {summaryLoading ? (
            <LoadingState />
          ) : !summary ? (
            <EmptyState title="Could not load the ledger" description="Try again in a moment." />
          ) : (
            <div className="grid grid-cols-2 gap-4 px-4 py-4 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-gray-500">Orders</p>
                <p className="mt-1 font-semibold text-gray-900">{summary.orderTotals.count}</p>
                <p className="text-xs text-gray-500">{summary.orderTotals.quantity} qty</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-gray-500">
                  {khata.type === 'OFFICE' ? 'Combined sales' : 'Sales'}
                </p>
                <p className="mt-1 font-semibold text-gray-900">
                  {formatNPR(summary.orderTotals.amountPaisa)}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-gray-500">
                  {khata.type === 'OFFICE' ? 'Combined payments' : 'Payments'}
                </p>
                <p className="mt-1 font-semibold text-gray-900">
                  {formatNPR(summary.paymentTotals.amountPaisa)}
                </p>
                <p className="text-xs text-gray-500">{summary.paymentTotals.count} receipts</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-gray-500">
                  {khata.type === 'OFFICE' ? 'Combined billed' : 'Billed'}
                </p>
                <p className="mt-1 font-semibold text-gray-900">
                  {formatNPR(summary.billTotals.billedTotalPaisa)}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-gray-500">
                  {khata.type === 'OFFICE' ? 'Combined outstanding (informational)' : 'Outstanding'}
                </p>
                <p className="mt-1 font-semibold text-amber-700">
                  {formatNPR(khata.type === 'OFFICE' ? combinedOutstandingPaisa ?? 0 : summary.billTotals.outstandingPaisa)}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-gray-500">Open bills</p>
                <p className="mt-1 font-semibold text-gray-900">
                  {summary.billTotals.unpaid + summary.billTotals.partiallyPaid}
                </p>
                <p className="text-xs text-gray-500">
                  {summary.billTotals.paid} paid · {summary.billTotals.overpaid} overpaid
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
        <div className="rounded-lg border border-gray-200 px-4 py-3">
          <p className="text-xs uppercase tracking-wide text-gray-500">
            {khata.type === 'OFFICE' ? 'Office-owned outstanding now' : 'Outstanding now'}
          </p>
          <p className={`mt-1 text-xl font-semibold tabular-nums ${(khata.type === 'OFFICE' ? officeOwnedOutstandingPaisa : duePaisa) > 0 ? 'text-amber-700' : 'text-brand-700'}`}>
            {formatNPR(khata.type === 'OFFICE' ? officeOwnedOutstandingPaisa ?? 0 : duePaisa)}
          </p>
        </div>
        <div className="rounded-lg border border-gray-200 px-4 py-3">
          <p className="text-xs uppercase tracking-wide text-gray-500">Current period</p>
          <p className="mt-1 text-xl font-semibold text-gray-900">
            {formatDate(currentPeriod.periodStart)} – {formatDate(currentPeriod.periodEnd)}
          </p>
        </div>
      </div>

      {khata.type === 'OFFICE' && !isDirectOffice ? (
        <section className="rounded-lg border border-gray-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">Bosses</h2>
              <p className="mt-0.5 text-xs text-gray-500">
                {isGroupsOffice
                  ? `${bossRows.length} boss${bossRows.length === 1 ? '' : 'es'} — the office itself never pays`
                  : `${bossRows.length} boss${bossRows.length === 1 ? '' : 'es'}`}
              </p>
            </div>
            <Button size="sm" onClick={onAddBoss}>
              Add boss
            </Button>
          </div>
          {bossRows.length === 0 ? (
            <EmptyState
              title="No bosses yet"
              description={
                isGroupsOffice
                  ? 'A GROUPS office bills only through its bosses and their staff — add one to start billing.'
                  : 'Add a boss who settles bills for their staff, or keep the office paying directly.'
              }
            />
          ) : (
            <Table>
              <THead>
                <Tr>
                  <Th>Name</Th>
                  <Th>Status</Th>
                  <Th align="right">Staff</Th>
                  <Th align="right">Due</Th>
                  <Th align="right"> </Th>
                </Tr>
              </THead>
              <TBody>
                {[...bossRows]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((b) => (
                    <Tr key={b._id}>
                      <Td>
                        <Link
                          href={`/offices/${b._id}`}
                          className="font-medium text-brand-700 hover:underline"
                        >
                          {b.name}
                        </Link>
                        {b.phone ? <p className="text-xs text-gray-500">{b.phone}</p> : null}
                      </Td>
                      <Td>
                        <Badge tone={statusTone(b.status)}>{b.status}</Badge>
                      </Td>
                      <Td align="right">{b.staffCount ?? 0}</Td>
                      <Td align="right">{b.duePaisa != null ? formatNPR(b.duePaisa) : '—'}</Td>
                      <Td align="right">
                        {b.status === 'ACTIVE' ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              try {
                                await khataService.deactivateBoss(b._id);
                                toast.success(`${b.name} deactivated.`);
                                onBossChanged();
                              } catch (err) {
                                toast.error(err instanceof ApiError ? err.message : 'Failed.');
                              }
                            }}
                          >
                            Deactivate
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              try {
                                await khataService.activateBoss(b._id);
                                toast.success(`${b.name} activated.`);
                                onBossChanged();
                              } catch (err) {
                                toast.error(err instanceof ApiError ? err.message : 'Failed.');
                              }
                            }}
                          >
                            Activate
                          </Button>
                        )}
                      </Td>
                    </Tr>
                  ))}
              </TBody>
            </Table>
          )}
        </section>
      ) : null}

      {khata.type === 'OFFICE' ? (
        <section className="rounded-lg border border-gray-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">Staff</h2>
              <p className="mt-0.5 text-xs text-gray-500">
                {staffRows.length} staff member{staffRows.length === 1 ? '' : 's'}
              </p>
            </div>
            <Link href="/office-staff">
              <Button variant="secondary" size="sm">
                Manage staff
              </Button>
            </Link>
          </div>
          {staffRows.length === 0 ? (
            <EmptyState
              title="No staff yet"
              description="Add staff under a boss, or into the office pool, to start recording their khaja."
            />
          ) : (
            <Table>
              <THead>
                <Tr>
                  <Th>Name</Th>
                  <Th>Boss / pool</Th>
                  <Th>Who pays</Th>
                  <Th>Status</Th>
                  <Th align="right">Due</Th>
                </Tr>
              </THead>
              <TBody>
                {[...staffRows]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((s) => (
                    <Tr key={s._id}>
                      <Td>
                        <Link
                          href={`/office-staff/${s._id}`}
                          className="font-medium text-brand-700 hover:underline"
                        >
                          {s.name}
                        </Link>
                        {s.phone ? <p className="text-xs text-gray-500">{s.phone}</p> : null}
                      </Td>
                      <Td>{s.bossName || 'Office pool'}</Td>
                      <Td>
                        {s.billingResponsibility === 'SELF' ? (
                          <Badge tone="blue">Pays personally</Badge>
                        ) : (
                          <Badge tone="gray">Office pays</Badge>
                        )}
                      </Td>
                      <Td>
                        <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                      </Td>
                      <Td align="right">{s.duePaisa != null ? formatNPR(s.duePaisa) : '—'}</Td>
                    </Tr>
                  ))}
              </TBody>
            </Table>
          )}
        </section>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

function OrdersTab({
  khataId,
  from,
  to,
  summary,
}: {
  khataId: string;
  from: string;
  to: string;
  summary: KhataLedgerSummary | null;
}) {
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [khataId, from, to]);

  const result = useAsync(
    (signal) =>
      consumptionService.list(
        {
          khataId,
          from: from || undefined,
          to: to || undefined,
          page,
          limit: 20,
        },
        signal
      ),
    [khataId, from, to, page]
  );

  const totals = summary?.orderTotals;

  // Keep every individual transaction visible, but group the current page by
  // day so a busy day's khaja is easy to scan and reconcile with a subtotal.
  const rows = result.data?.rows ?? [];
  const dayGroups: Array<{
    date: string;
    rows: typeof rows;
    quantity: number;
    totalPaisa: number;
  }> = [];
  for (const tx of rows) {
    const current = dayGroups[dayGroups.length - 1];
    if (current && current.date === tx.businessDate) {
      current.rows.push(tx);
      current.quantity += tx.quantity;
      current.totalPaisa += tx.totalPaisa;
    } else {
      dayGroups.push({
        date: tx.businessDate,
        rows: [tx],
        quantity: tx.quantity,
        totalPaisa: tx.totalPaisa,
      });
    }
  }

  return (
    <div>
      {totals ? (
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-gray-100 px-4 py-3 text-sm">
          <span className="text-gray-500">
            Orders <span className="font-semibold text-gray-900">{totals.count}</span>
          </span>
          <span className="text-gray-500">
            Quantity <span className="font-semibold text-gray-900">{totals.quantity}</span>
          </span>
          <span className="text-gray-500">
            Amount <span className="font-semibold text-gray-900">{formatNPR(totals.amountPaisa)}</span>
          </span>
        </div>
      ) : null}

      {result.loading ? (
        <LoadingState />
      ) : result.error ? (
        <EmptyState
          title="Could not load orders"
          description={result.error}
          action={<Button onClick={result.reload}>Retry</Button>}
        />
      ) : !result.data || result.data.rows.length === 0 ? (
        <EmptyState
          title="No khaja records in this range"
          description="Record khaja or widen the date range to see the order history."
          action={
            <Link href="/khaja">
              <Button>Record khaja</Button>
            </Link>
          }
        />
      ) : (
        <>
          <Table>
            <THead>
              <Tr>
                <Th>Date</Th>
                <Th>Person</Th>
                <Th>Item</Th>
                <Th align="right">Qty</Th>
                <Th align="right">Rate</Th>
                <Th align="right">Total</Th>
                <Th>Status</Th>
              </Tr>
            </THead>
            <TBody>
              {dayGroups.map((group) => (
                <Fragment key={group.date}>
                  {group.rows.map((tx) => {
                    const reversed = tx.entryType === 'REVERSAL';
                    return (
                      <Tr key={tx._id} className={reversed ? 'text-gray-400' : undefined}>
                        <Td>{formatDate(tx.businessDate)}</Td>
                        <Td>
                          <p className="font-medium text-gray-900">{tx.consumerNameSnapshot}</p>
                          {tx.consumerContextSnapshot ? (
                            <p className="text-xs text-gray-500">{tx.consumerContextSnapshot}</p>
                          ) : null}
                        </Td>
                        <Td>
                          {tx.itemNameSnapshot}
                          {tx.servingLabel ? (
                            <span className="ml-1 text-xs text-gray-500">({tx.servingLabel})</span>
                          ) : null}
                        </Td>
                        <Td align="right">{tx.quantity}</Td>
                        <Td align="right">{formatNPR(tx.unitPricePaisa)}</Td>
                        <Td align="right" className="font-medium">
                          {formatNPR(tx.totalPaisa)}
                        </Td>
                        <Td>
                          {reversed ? (
                            <Badge tone="red">REVERSAL</Badge>
                          ) : tx.status === 'VOIDED' ? (
                            <Badge tone="amber">VOIDED</Badge>
                          ) : (
                            <Badge tone="green">ACTIVE</Badge>
                          )}
                        </Td>
                      </Tr>
                    );
                  })}
                  <Tr className="bg-gray-50 text-xs font-semibold text-gray-600">
                    <Td colSpan={3}>{formatDate(group.date)} · day subtotal</Td>
                    <Td align="right">{group.quantity}</Td>
                    <Td />
                    <Td align="right">{formatNPR(group.totalPaisa)}</Td>
                    <Td />
                  </Tr>
                </Fragment>
              ))}
            </TBody>
          </Table>
          <Pagination meta={result.data.meta} onPageChange={setPage} disabled={result.loading} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

function PaymentsTab({
  khataId,
  from,
  to,
  summary,
}: {
  khataId: string;
  from: string;
  to: string;
  summary: KhataLedgerSummary | null;
}) {
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [khataId, from, to]);

  const result = useAsync(
    (signal) =>
      paymentService.list(
        {
          khataId,
          from: from || undefined,
          to: to || undefined,
          page,
          limit: 20,
        },
        signal
      ),
    [khataId, from, to, page]
  );

  const totals = summary?.paymentTotals;

  return (
    <div>
      {totals ? (
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-gray-100 px-4 py-3 text-sm">
          <span className="text-gray-500">
            Receipts <span className="font-semibold text-gray-900">{totals.count}</span>
          </span>
          <span className="text-gray-500">
            Collected <span className="font-semibold text-gray-900">{formatNPR(totals.amountPaisa)}</span>
          </span>
          <span className="text-gray-500">
            Cash <span className="font-semibold text-gray-900">{formatNPR(totals.cashPaisa)}</span>
          </span>
          <span className="text-gray-500">
            Digital{' '}
            <span className="font-semibold text-gray-900">{formatNPR(totals.digitalPaisa)}</span>
          </span>
          {totals.otherPaisa > 0 ? (
            <span className="text-gray-500">
              Other <span className="font-semibold text-gray-900">{formatNPR(totals.otherPaisa)}</span>
            </span>
          ) : null}
        </div>
      ) : null}

      {result.loading ? (
        <LoadingState />
      ) : result.error ? (
        <EmptyState
          title="Could not load payments"
          description={result.error}
          action={<Button onClick={result.reload}>Retry</Button>}
        />
      ) : !result.data || result.data.rows.length === 0 ? (
        <EmptyState
          title="No payments in this range"
          description="Record a payment to see the receipt history here."
          action={
            <Link href={`/payments?khataId=${khataId}&record=1`}>
              <Button>Record payment</Button>
            </Link>
          }
        />
      ) : (
        <>
          <Table>
            <THead>
              <Tr>
                <Th>Date</Th>
                <Th>Receipt</Th>
                <Th>Payer</Th>
                <Th>Method</Th>
                <Th align="right">Amount</Th>
                <Th align="right">Credit left</Th>
                <Th>Status</Th>
              </Tr>
            </THead>
            <TBody>
              {result.data.rows.map((p) => (
                <Tr key={p._id}>
                  <Td>{formatDate(p.paymentDate)}</Td>
                  <Td className="font-mono text-xs">{p.paymentCode}</Td>
                  <Td>{p.payerNameSnapshot || p.khataName || '—'}</Td>
                  <Td>
                    <Badge tone="gray">{p.method}</Badge>
                    {p.digitalChannel ? (
                      <span className="ml-1 text-xs text-gray-500">{p.digitalChannel}</span>
                    ) : null}
                  </Td>
                  <Td align="right" className="font-medium">
                    {formatNPR(p.amountPaisa)}
                  </Td>
                  <Td align="right">{formatNPR(p.unallocatedPaisa)}</Td>
                  <Td>
                    {p.isVoided ? <Badge tone="red">VOIDED</Badge> : <Badge tone="green">ACTIVE</Badge>}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <Pagination meta={result.data.meta} onPageChange={setPage} disabled={result.loading} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bills
// ---------------------------------------------------------------------------

function BillsTab({ khataId, summary }: { khataId: string; summary: KhataLedgerSummary | null }) {
  const [page, setPage] = useState(1);

  const result = useAsync(
    (signal) => billService.list({ khataId, page, limit: 20 }, signal),
    [khataId, page]
  );

  const totals = summary?.billTotals;

  return (
    <div>
      {totals ? (
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-gray-100 px-4 py-3 text-sm">
          <span className="text-gray-500">
            Bills <span className="font-semibold text-gray-900">{totals.count}</span>
          </span>
          <span className="text-gray-500">
            Billed <span className="font-semibold text-gray-900">{formatNPR(totals.billedTotalPaisa)}</span>
          </span>
          <span className="text-gray-500">
            Paid <span className="font-semibold text-gray-900">{formatNPR(totals.paidPaisa)}</span>
          </span>
          <span className="text-gray-500">
            Outstanding{' '}
            <span className="font-semibold text-amber-700">{formatNPR(totals.outstandingPaisa)}</span>
          </span>
        </div>
      ) : null}

      {result.loading ? (
        <LoadingState />
      ) : result.error ? (
        <EmptyState
          title="Could not load bills"
          description={result.error}
          action={<Button onClick={result.reload}>Retry</Button>}
        />
      ) : !result.data || result.data.rows.length === 0 ? (
        <EmptyState
          title="No bills yet"
          description="Generate a period bill once this account has khaja records."
          action={
            <Link href={`/bills?khataId=${khataId}&generate=1`}>
              <Button>Generate bill</Button>
            </Link>
          }
        />
      ) : (
        <>
          <Table>
            <THead>
              <Tr>
                <Th>Bill</Th>
                <Th>Period</Th>
                <Th>Status</Th>
                <Th align="right">Payable</Th>
                <Th align="right">Paid</Th>
                <Th align="right">Due</Th>
                <Th align="right"> </Th>
              </Tr>
            </THead>
            <TBody>
              {result.data.rows.map((b) => (
                <Tr key={b._id}>
                  <Td className="font-mono text-xs">{b.billNumber}</Td>
                  <Td className="text-xs">
                    {formatDate(b.periodStart)} – {formatDate(b.periodEnd)}
                  </Td>
                  <Td>
                    {b.isVoided ? (
                      <Badge tone="red">VOIDED</Badge>
                    ) : (
                      <Badge tone={statusTone(b.status)}>{b.status}</Badge>
                    )}
                  </Td>
                  <Td align="right">{formatNPR(b.totalPayablePaisa)}</Td>
                  <Td align="right">{formatNPR(b.paidPaisa)}</Td>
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
          <Pagination meta={result.data.meta} onPageChange={setPage} disabled={result.loading} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modals
// ---------------------------------------------------------------------------

function EditKhataModal({
  open,
  khataId,
  isOffice,
  isGroups,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  khataId: string;
  isOffice: boolean;
  isGroups: boolean;
  initial: { displayName: string; phone: string; address: string; notes: string; openingBalancePaisa: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [displayName, setDisplayName] = useState(initial.displayName);
  const [phone, setPhone] = useState(initial.phone);
  const [address, setAddress] = useState(initial.address);
  const [notes, setNotes] = useState(initial.notes);
  const [openingBalance, setOpeningBalance] = useState(String(paisaToRupees(initial.openingBalancePaisa)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setSaving(true);
    setError('');
    try {
      await khataService.update(khataId, {
        displayName: displayName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        notes: notes.trim(),
        // A GROUPS office has no ledger of its own; its opening stays 0.
        ...(isGroups ? {} : { openingBalancePaisa: rupeesToPaisa(Number(openingBalance) || 0) }),
      });
      toast.success('Khata updated.');
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Edit khata"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label="Display name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          className="sm:col-span-2"
        />
        <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Input
          label={isOffice ? 'Office opening balance (NPR)' : 'Opening balance (NPR)'}
          type="number"
          step="0.01"
          value={isGroups ? '0' : openingBalance}
          disabled={isGroups}
          onChange={(e) => setOpeningBalance(e.target.value)}
          hint={
            isGroups
              ? 'A GROUPS office has no ledger of its own — dues live on bosses and staff.'
              : isOffice
                ? 'The office’s own migrated due. Edit a boss’s due on that boss.'
                : undefined
          }
        />
        <Input
          label="Address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className="sm:col-span-2"
        />
        <div className="sm:col-span-2">
          <Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      {error ? <p className="mt-3 text-xs text-red-600">{error}</p> : null}
    </Modal>
  );
}

interface BossStaffRow {
  key: string;
  name: string;
  phone: string;
  address: string;
  billingResponsibility: '' | 'OFFICE' | 'SELF';
  openingBalance: string;
}

function AddBossModal({
  open,
  khataId,
  onClose,
  onSaved,
}: {
  open: boolean;
  khataId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [notes, setNotes] = useState('');
  const [staffRows, setStaffRows] = useState<BossStaffRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function addStaffRow() {
    setStaffRows((rows) => [
      ...rows,
      {
        key: crypto.randomUUID(),
        name: '',
        phone: '',
        address: '',
        billingResponsibility: '',
        openingBalance: '0',
      },
    ]);
  }

  function updateStaffRow(key: string, patch: Partial<BossStaffRow>) {
    setStaffRows((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function removeStaffRow(key: string) {
    setStaffRows((rows) => rows.filter((row) => row.key !== key));
  }

  function resetForm() {
    setName('');
    setPhone('');
    setAddress('');
    setOpeningBalance('0');
    setNotes('');
    setStaffRows([]);
    setError('');
  }

  async function save() {
    if (!name.trim()) {
      setError('A name is required.');
      return;
    }
    if (staffRows.some((row) => !row.name.trim())) {
      setError('Every staff row needs a name, or remove the empty one.');
      return;
    }
    if (staffRows.some((row) => !row.billingResponsibility)) {
      setError("Choose who pays for every staff row's orders.");
      return;
    }
    setSaving(true);
    setError('');
    try {
      const boss = await khataService.createBoss(khataId, {
        name: name.trim(),
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        openingBalancePaisa: rupeesToPaisa(Number(openingBalance) || 0),
        notes: notes.trim() || undefined,
      });
      // Each staff is created under this boss, so it only ever belongs to them.
      for (const row of staffRows) {
        await khataService.createStaff({
          khataId,
          bossId: boss._id,
          name: row.name.trim(),
          phone: row.phone.trim() || undefined,
          address: row.address.trim() || undefined,
          billingResponsibility: row.billingResponsibility as 'OFFICE' | 'SELF',
          openingBalancePaisa:
            row.billingResponsibility === 'SELF' ? rupeesToPaisa(Number(row.openingBalance) || 0) : 0,
        });
      }
      toast.success(
        staffRows.length > 0 ? `Boss added with ${staffRows.length} staff.` : 'Boss added.'
      );
      resetForm();
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add the boss.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Add boss"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            Add boss
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Input label="Boss name" required value={name} onChange={(e) => setName(e.target.value)} />
        <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
        <Input
          label="Opening balance (NPR)"
          type="number"
          step="0.01"
          value={openingBalance}
          onChange={(e) => setOpeningBalance(e.target.value)}
          hint="Migrated due for this boss, carried into their first group bill."
        />
        <Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />

        <div className="rounded-lg border border-gray-200 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium text-gray-700">Staff under this boss</p>
            <Button type="button" variant="secondary" size="sm" onClick={addStaffRow} disabled={saving}>
              Add staff
            </Button>
          </div>

          {staffRows.length === 0 ? (
            <p className="text-xs text-gray-500">
              Optional — add staff now with their name, phone, address and any opening balance, or add them
              later from the boss page.
            </p>
          ) : null}

          <div className="flex flex-col gap-3">
            {staffRows.map((row, index) => (
              <div key={row.key} className="flex flex-col gap-2 rounded-md border border-gray-200 p-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr,1fr,auto]">
                  <Input
                    label={`Staff ${index + 1} name`}
                    required
                    value={row.name}
                    onChange={(e) => updateStaffRow(row.key, { name: e.target.value })}
                  />
                  <Input
                    label="Phone"
                    value={row.phone}
                    onChange={(e) => updateStaffRow(row.key, { phone: e.target.value })}
                  />
                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeStaffRow(row.key)}
                      disabled={saving}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
                <Input
                  label="Address"
                  value={row.address}
                  onChange={(e) => updateStaffRow(row.key, { address: e.target.value })}
                />
                <div
                  className={`grid grid-cols-1 gap-2 ${
                    row.billingResponsibility === 'SELF' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                  }`}
                >
                  <Select
                    label="Who pays for orders?"
                    required
                    value={row.billingResponsibility}
                    onChange={(e) =>
                      updateStaffRow(row.key, {
                        billingResponsibility: e.target.value as '' | 'OFFICE' | 'SELF',
                      })
                    }
                  >
                    <option value="">Choose who pays…</option>
                    <option value="OFFICE">Boss pays (office)</option>
                    <option value="SELF">Staff pays personally</option>
                  </Select>
                  {row.billingResponsibility === 'SELF' ? (
                    <Input
                      label="Opening balance (NPR)"
                      type="number"
                      step="0.01"
                      value={row.openingBalance}
                      onChange={(e) => updateStaffRow(row.key, { openingBalance: e.target.value })}
                    />
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {error ? <p className="mt-3 text-xs text-red-600">{error}</p> : null}
    </Modal>
  );
}
