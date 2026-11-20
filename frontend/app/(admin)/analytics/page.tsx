'use client';

import { useState } from 'react';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LoadingState } from '../../../components/ui/Spinner';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Pagination } from '../../../components/ui/Pagination';
import { StatCard } from '../../../components/ui/StatCard';
import { Table, TBody, Td, Th, THead, Tr } from '../../../components/ui/Table';
import { useToast } from '../../../providers/ToastProvider';
import { useAsync } from '../../../hooks/useAsync';
import { analyticsService, retentionService } from '../../../lib/services/analyticsService';
import { ApiError } from '../../../lib/apiClient';
import { formatNPR } from '../../../utils/money';
import { formatDate, startOfMonth, todayBusinessDate } from '../../../utils/date';

const MONTH_PAGE_SIZE = 12;
const RUN_PAGE_SIZE = 8;

/**
 * Sales/collection analytics plus the two maintenance jobs that keep the data
 * honest: monthly summaries for closed periods, and the retention run that
 * finalizes months, prunes settled visitor rows, and drops paid details older
 * than 10 days.
 */
export default function AnalyticsPage() {
  const toast = useToast();

  const [from, setFrom] = useState(startOfMonth());
  const [to, setTo] = useState(todayBusinessDate());
  const [monthPage, setMonthPage] = useState(1);
  const [runPage, setRunPage] = useState(1);

  const [confirmRun, setConfirmRun] = useState<'dry' | 'real' | null>(null);
  const [runBusy, setRunBusy] = useState(false);
  const [generating, setGenerating] = useState(false);

  const overview = useAsync((signal) => analyticsService.overview({ from, to }, signal), [from, to]);
  const months = useAsync((signal) => analyticsService.monthly({ page: monthPage, limit: MONTH_PAGE_SIZE }, signal), [monthPage]);
  const runs = useAsync((signal) => retentionService.runs({ page: runPage, limit: RUN_PAGE_SIZE }, signal), [runPage]);

  async function runRetention() {
    const dryRun = confirmRun === 'dry';
    setRunBusy(true);
    try {
      const result = await retentionService.run(dryRun);
      toast.success(
        `Retention ${dryRun ? 'previewed' : 'completed'}: ${result.visitorOrdersDeleted} visitor row(s), ` +
          `${result.paidDetailsDeleted} paid detail(s) removed, ${result.summarizedMonths.length} month(s) finalized.`
      );
      setConfirmRun(null);
      runs.reload();
      months.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not run retention.');
    } finally {
      setRunBusy(false);
    }
  }

  async function generateMonth() {
    setGenerating(true);
    try {
      const summary = await analyticsService.generateMonth();
      toast.success(`Summary ${summary.periodKey} ${summary.isFinalized ? 'finalized' : 'generated'}.`);
      months.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not generate the summary.');
    } finally {
      setGenerating(false);
    }
  }

  const data = overview.data;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Analytics &amp; retention</h1>
          <p className="text-sm text-gray-500">Sales, verified collections, and the monthly cleanup jobs.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Input label="From" type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="To" type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {overview.loading ? (
        <LoadingState message="Loading analytics…" />
      ) : overview.error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{overview.error}</p>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Credit sales (khata)" value={formatNPR(data.creditSalesPaisa)} hint={`${data.orderCount} orders`} />
            <StatCard label="Visitor sales" value={formatNPR(data.visitorSalesPaisa)} hint={`${data.visitorCount} visits`} tone="positive" />
            <StatCard
              label="Verified collections"
              value={formatNPR(data.verifiedCollectionsPaisa)}
              hint="Approvals only"
            />
            <StatCard
              label="Outstanding dues"
              value={formatNPR(data.outstandingDuesPaisa)}
              tone={data.outstandingDuesPaisa > 0 ? 'warning' : 'positive'}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <StatCard label="Total sales" value={formatNPR(data.totalSalesPaisa)} />
            <StatCard label="Visitor paid in hand" value={formatNPR(data.visitorPaidPaisa)} />
            <StatCard
              label="Visitor due"
              value={formatNPR(data.visitorDuePaisa)}
              tone={data.visitorDuePaisa > 0 ? 'warning' : 'default'}
            />
          </div>

          <Card>
            <CardHeader title="Daily breakdown" subtitle={`${formatDate(from)} → ${formatDate(to)}`} />
            {data.dailySeries.length === 0 ? (
              <EmptyState title="No activity in this range" />
            ) : (
              <Table>
                <THead>
                  <Tr>
                    <Th>Date</Th>
                    <Th align="right">Credit sales</Th>
                    <Th align="right">Visitor sales</Th>
                    <Th align="right">Verified collections</Th>
                  </Tr>
                </THead>
                <TBody>
                  {data.dailySeries.map((day) => (
                    <Tr key={day.date}>
                      <Td className="font-medium text-gray-900">{formatDate(day.date)}</Td>
                      <Td align="right">{formatNPR(day.creditSalesPaisa)}</Td>
                      <Td align="right">{formatNPR(day.visitorSalesPaisa)}</Td>
                      <Td align="right">{formatNPR(day.collectionsPaisa)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </>
      ) : null}

      <Card>
        <CardHeader
          title="Monthly summaries"
          subtitle="Finalized records of closed months"
          action={
            <Button size="sm" onClick={generateMonth} loading={generating}>
              Generate current month
            </Button>
          }
        />
        {months.loading ? (
          <LoadingState />
        ) : months.error ? (
          <p className="px-5 py-4 text-sm text-red-600">{months.error}</p>
        ) : !months.data || months.data.rows.length === 0 ? (
          <EmptyState
            title="No summaries yet"
            description="Generate the current month, or wait for the retention job to finalize closed months."
          />
        ) : (
          <>
            <Table>
              <THead>
                <Tr>
                  <Th>Period</Th>
                  <Th align="right">Total sales</Th>
                  <Th align="right">Credit</Th>
                  <Th align="right">Visitor</Th>
                  <Th align="right">Collections</Th>
                  <Th>Status</Th>
                </Tr>
              </THead>
              <TBody>
                {months.data.rows.map((summary) => (
                  <Tr key={summary._id}>
                    <Td className="font-medium text-gray-900">{summary.periodKey}</Td>
                    <Td align="right">{formatNPR(summary.totalSalesPaisa)}</Td>
                    <Td align="right">{formatNPR(summary.creditSalesPaisa)}</Td>
                    <Td align="right">{formatNPR(summary.temporaryVisitorSalesPaisa)}</Td>
                    <Td align="right">{formatNPR(summary.verifiedCollectionsPaisa)}</Td>
                    <Td>
                      <Badge tone={summary.isFinalized ? 'green' : 'amber'}>
                        {summary.isFinalized ? 'FINALIZED' : 'OPEN'}
                      </Badge>
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            {months.data.meta ? (
              <Pagination meta={months.data.meta} onPageChange={setMonthPage} disabled={months.loading} />
            ) : null}
          </>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Retention job"
          subtitle="Finalize closed months, prune settled visitor rows, drop paid details after 10 days"
          action={
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmRun('dry')}>
                Preview (dry run)
              </Button>
              <Button size="sm" onClick={() => setConfirmRun('real')}>
                Run now
              </Button>
            </div>
          }
        />
        {runs.loading ? (
          <LoadingState />
        ) : runs.error ? (
          <p className="px-5 py-4 text-sm text-red-600">{runs.error}</p>
        ) : !runs.data || runs.data.rows.length === 0 ? (
          <EmptyState title="No runs yet" description="The job also runs automatically every 24 hours." />
        ) : (
          <>
            <Table>
              <THead>
                <Tr>
                  <Th>Started</Th>
                  <Th>Mode</Th>
                  <Th>Status</Th>
                  <Th align="right">Visitor rows</Th>
                  <Th align="right">Paid details</Th>
                  <Th>Error</Th>
                </Tr>
              </THead>
              <TBody>
                {runs.data.rows.map((run) => {
                  const details = (run.details ?? {}) as {
                    visitorOrdersDeleted?: number;
                    paidDetailsDeleted?: number;
                  };
                  return (
                    <Tr key={run._id}>
                      <Td className="text-xs text-gray-500">{formatDate(run.startedAt.slice(0, 10))}</Td>
                      <Td>{run.dryRun ? 'DRY RUN' : 'LIVE'}</Td>
                      <Td>
                        <Badge tone={run.status === 'SUCCESS' ? 'green' : run.status === 'FAILED' ? 'red' : 'amber'}>
                          {run.status}
                        </Badge>
                      </Td>
                      <Td align="right">
                        {details.visitorOrdersDeleted ?? run.deleted ?? 0}
                      </Td>
                      <Td align="right">{details.paidDetailsDeleted ?? 0}</Td>
                      <Td className="max-w-[16rem] truncate text-xs text-red-600">{run.error ?? '—'}</Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
            {runs.data.meta ? (
              <Pagination meta={runs.data.meta} onPageChange={setRunPage} disabled={runs.loading} />
            ) : null}
          </>
        )}
        <CardBody className="border-t border-gray-100 text-xs text-gray-500">
          A dry run reports what would change and writes nothing.
        </CardBody>
      </Card>

      <ConfirmDialog
        open={Boolean(confirmRun)}
        title={confirmRun === 'dry' ? 'Preview retention?' : 'Run retention for real?'}
        message={
          confirmRun === 'dry' ? (
            'Nothing is changed — you’ll see what the job would delete.'
          ) : (
            <>
              Months still open stay untouched. Settled visitor rows past their cutoff are deleted, approved
              payment requests older than 10 days lose their detail copy, and closed months are finalized.
            </>
          )
        }
        confirmLabel={confirmRun === 'dry' ? 'Run preview' : 'Run retention'}
        destructive={confirmRun === 'real'}
        loading={runBusy}
        onConfirm={runRetention}
        onCancel={() => setConfirmRun(null)}
      />
    </div>
  );
}
