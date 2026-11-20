'use client';

import { useState } from 'react';
import { Card, CardBody, CardHeader } from '../../../../components/ui/Card';
import { Button } from '../../../../components/ui/Button';
import { Input, Textarea } from '../../../../components/ui/Input';
import { Badge } from '../../../../components/ui/Badge';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { LoadingState } from '../../../../components/ui/Spinner';
import { Pagination } from '../../../../components/ui/Pagination';
import { Table, TBody, Td, Th, THead, Tr } from '../../../../components/ui/Table';
import { useToast } from '../../../../providers/ToastProvider';
import { useAsync } from '../../../../hooks/useAsync';
import { itemService } from '../../../../lib/services/operationService';
import { visitorOrderService } from '../../../../lib/services/orderService';
import { ApiError } from '../../../../lib/apiClient';
import { itemServings, type Item, type ServingOption } from '../../../../types/api';
import { formatNPR, rupeesToPaisa } from '../../../../utils/money';
import { todayBusinessDate } from '../../../../utils/date';

interface CartLine {
  key: string;
  item: Item;
  option: ServingOption;
  quantity: number;
}

function lineKey(itemId: string, servingKey: string): string {
  return `${itemId}:${servingKey}`;
}

function ItemChoices({ item, onAdd }: { item: Item; onAdd: (item: Item, option: ServingOption) => void }) {
  const options = itemServings(item);
  return (
    <>
      {options.map((option) => (
        <button
          key={option._id}
          type="button"
          onClick={() => onAdd(item, option)}
          className="flex min-h-20 flex-col items-start justify-center rounded-lg border border-gray-200 bg-white px-3 py-2 text-left transition hover:border-brand-500 hover:bg-brand-50 focus:outline-none focus:ring-2 focus:ring-brand-200"
        >
          <span className="font-medium text-gray-900">{item.name}</span>
          <span className="mt-1 text-xs text-gray-500">
            {options.length > 1 ? `${option.label} · ` : ''}
            {formatNPR(option.pricePaisa)}
          </span>
        </button>
      ))}
    </>
  );
}

const PAGE_SIZE = 20;

export default function VisitorSalePage() {
  const toast = useToast();

  const [cart, setCart] = useState<CartLine[]>([]);
  const [visitorName, setVisitorName] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [paidRupees, setPaidRupees] = useState('');
  const [businessDate, setBusinessDate] = useState(todayBusinessDate());
  const [saving, setSaving] = useState(false);

  const [page, setPage] = useState(1);

  const items = useAsync((signal) => itemService.listActive(signal), []);
  const todayList = useAsync(
    (signal) => visitorOrderService.list({ businessDate, page, limit: PAGE_SIZE }, signal),
    [businessDate, page]
  );

  const cartTotal = cart.reduce((sum, line) => sum + line.option.pricePaisa * line.quantity, 0);
  const paidPaisa = Math.max(0, rupeesToPaisa(Number(paidRupees) || 0));

  function addItem(item: Item, option: ServingOption) {
    const key = lineKey(item._id, option._id);
    setCart((previous) => {
      const existing = previous.find((row) => lineKey(row.item._id, row.option._id) === key);
      return existing
        ? previous.map((row) =>
            lineKey(row.item._id, row.option._id) === key ? { ...row, quantity: row.quantity + 1 } : row
          )
        : [...previous, { key: crypto.randomUUID(), item, option, quantity: 1 }];
    });
  }

  function reduceItem(key: string) {
    setCart((previous) =>
      previous.flatMap((line) => {
        if (line.key !== key) return [line];
        return line.quantity > 1 ? [{ ...line, quantity: line.quantity - 1 }] : [];
      })
    );
  }

  async function submit() {
    if (cart.length === 0) {
      toast.error('Add at least one item.');
      return;
    }
    if (paidPaisa > cartTotal) {
      toast.error('Amount paid cannot exceed the order total.');
      return;
    }

    setSaving(true);
    try {
      const order = await visitorOrderService.create({
        lines: cart.map((line) => ({
          itemId: line.item._id,
          servingKey: line.option._id,
          quantity: line.quantity,
        })),
        visitorName: visitorName.trim(),
        visitorPhone: visitorPhone.trim(),
        notes: notes.trim(),
        businessDate,
        amountPaidPaisa: paidPaisa,
      });
      toast.success(`Visitor sale ${order.visitCode} recorded.`);
      setCart([]);
      setVisitorName('');
      setVisitorPhone('');
      setNotes('');
      setPaidRupees('');
      todayList.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not record the visitor sale.');
    } finally {
      setSaving(false);
    }
  }

  if (items.loading) return <LoadingState message="Loading the menu…" />;

  if (items.error) {
    return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{items.error}</p>;
  }

  const rows = todayList.data?.rows ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">Visitor sale</h1>
        <p className="text-sm text-gray-500">
          Walk-ins with no khata. These stay out of credit and are pruned once their month is closed.
        </p>
      </div>

      <Card>
        <CardBody className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Visitor name (optional)"
              value={visitorName}
              onChange={(e) => setVisitorName(e.target.value)}
            />
            <Input label="Phone (optional)" value={visitorPhone} onChange={(e) => setVisitorPhone(e.target.value)} />
            <Input
              label="Business date"
              type="date"
              value={businessDate}
              onChange={(e) => setBusinessDate(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {(items.data ?? []).map((item) => (
              <ItemChoices key={item._id} item={item} onAdd={addItem} />
            ))}
          </div>

          {cart.length > 0 ? (
            <div className="flex flex-col gap-2 rounded-xl border border-gray-200 p-3">
              <h3 className="text-sm font-semibold text-gray-900">Sale items</h3>
              {cart.map((line) => {
                const label = itemServings(line.item).length > 1 ? line.option.label : null;
                return (
                  <div key={line.key} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-gray-800">
                      {line.item.name}
                      {label ? <span className="ml-2 text-xs text-gray-500">{label}</span> : null}
                    </span>
                    <div className="flex shrink-0 items-center gap-3">
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Reduce ${line.item.name} quantity`}
                        onClick={() => reduceItem(line.key)}
                      >
                        −
                      </Button>
                      <span className="min-w-5 text-center font-medium">×{line.quantity}</span>
                      <span className="w-20 text-right text-gray-600">
                        {formatNPR(line.option.pricePaisa * line.quantity)}
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Add ${line.item.name}`}
                        onClick={() => addItem(line.item, line.option)}
                      >
                        +
                      </Button>
                    </div>
                  </div>
                );
              })}

              <div className="grid gap-3 border-t border-gray-100 pt-3 sm:grid-cols-2">
                <Input
                  label="Amount paid now (NPR)"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0 = full amount due"
                  value={paidRupees}
                  onChange={(e) => setPaidRupees(e.target.value)}
                  hint={`Total: ${formatNPR(cartTotal)}`}
                />
                <Textarea label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3">
                <div className="text-sm text-gray-500">
                  Total:{' '}
                  <span className="font-semibold text-gray-900">{formatNPR(cartTotal)}</span>{' '}
                  · Due:{' '}
                  <span className="font-semibold text-gray-900">{formatNPR(Math.max(0, cartTotal - paidPaisa))}</span>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setCart([])} disabled={saving}>
                    Clear
                  </Button>
                  <Button onClick={submit} loading={saving}>
                    Save visitor sale
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <EmptyState title="No items yet" description="Tap items above to build the sale." />
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Visitor sales for this date"
          subtitle={businessDate}
          action={
            <Button variant="secondary" size="sm" onClick={todayList.reload}>
              Refresh
            </Button>
          }
        />
        {todayList.loading ? (
          <LoadingState />
        ) : todayList.error ? (
          <p className="px-5 py-4 text-sm text-red-600">{todayList.error}</p>
        ) : rows.length === 0 ? (
          <EmptyState title="No visitor sales for this date" />
        ) : (
          <>
            <Table>
              <THead>
                <Tr>
                  <Th>Code</Th>
                  <Th>Visitor</Th>
                  <Th align="right">Items</Th>
                  <Th align="right">Total</Th>
                  <Th align="right">Paid</Th>
                  <Th align="right">Due</Th>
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
                  </Tr>
                ))}
              </TBody>
            </Table>
            {todayList.data?.meta ? (
              <Pagination meta={todayList.data.meta} onPageChange={setPage} disabled={todayList.loading} />
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
}
