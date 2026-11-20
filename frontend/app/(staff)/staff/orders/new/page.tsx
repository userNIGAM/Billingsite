'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Card, CardBody, CardHeader } from '../../../../../components/ui/Card';
import { Button } from '../../../../../components/ui/Button';
import { Input, Select, Textarea } from '../../../../../components/ui/Input';
import { Badge } from '../../../../../components/ui/Badge';
import { EmptyState } from '../../../../../components/ui/EmptyState';
import { LoadingState } from '../../../../../components/ui/Spinner';
import { useToast } from '../../../../../providers/ToastProvider';
import { useAsync } from '../../../../../hooks/useAsync';
import { useDebounced } from '../../../../../hooks/useDebounce';
import { itemService } from '../../../../../lib/services/operationService';
import { customerService } from '../../../../../lib/services/insightService';
import { orderService } from '../../../../../lib/services/orderService';
import { ApiError } from '../../../../../lib/apiClient';
import {
  itemServings,
  type CustomerSearchResult,
  type Item,
  type ServingOption,
} from '../../../../../types/api';
import { formatNPR } from '../../../../../utils/money';
import { todayBusinessDate } from '../../../../../utils/date';

interface CartLine {
  key: string;
  item: Item;
  option: ServingOption;
  quantity: number;
}

function lineKey(itemId: string, servingKey: string): string {
  return `${itemId}:${servingKey}`;
}

/** One tap-target per serving size, same as the back-office khaja record. */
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

export default function NewOrderPage() {
  const toast = useToast();

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounced(query, 300);
  const [selected, setSelected] = useState<CustomerSearchResult | null>(null);
  const [itemQuery, setItemQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [businessDate, setBusinessDate] = useState(todayBusinessDate());
  const [notes, setNotes] = useState('');
  const [paidNow, setPaidNow] = useState(false);
  const [method, setMethod] = useState<'CASH' | 'DIGITAL' | 'OTHER'>('CASH');
  const [channel, setChannel] = useState<'ESEWA' | 'KHALTI' | 'BANK' | 'QR'>('ESEWA');
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);

  // Stays fixed across retries of the same cart, so a double-tap replays the
  // original request instead of charging the customer twice.
  const clientRequestId = useRef(crypto.randomUUID());

  const items = useAsync((signal) => itemService.listActive(signal), []);
  const search = useAsync(
    (signal) => customerService.search(debouncedQuery.trim(), false, signal),
    [debouncedQuery],
    { enabled: debouncedQuery.trim().length >= 2 && !selected }
  );
  const outstanding = useAsync(
    async (signal) => {
      const customer = selected;
      if (!customer) return null;
      return customerService.outstanding(customer.consumerType, customer.consumerId, signal);
    },
    [selected?.consumerId, selected?.consumerType],
    { enabled: Boolean(selected) }
  );

  const availableItems = items.data ?? [];
  const matchingItems = availableItems.filter((item) =>
    item.name.toLocaleLowerCase().includes(itemQuery.trim().toLocaleLowerCase())
  );
  const cartTotal = cart.reduce((sum, line) => sum + line.option.pricePaisa * line.quantity, 0);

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

  function resetAll() {
    setSelected(null);
    setQuery('');
    setItemQuery('');
    setCart([]);
    setNotes('');
    setPaidNow(false);
    setReference('');
    clientRequestId.current = crypto.randomUUID();
  }

  async function submit() {
    if (!selected) return;
    if (cart.length === 0) {
      toast.error('Add at least one item.');
      return;
    }

    setSaving(true);
    try {
      const result = await orderService.create({
        consumerType: selected.consumerType,
        consumerId: selected.consumerId,
        lines: cart.map((line) => ({
          itemId: line.item._id,
          servingKey: line.option._id,
          quantity: line.quantity,
        })),
        clientRequestId: clientRequestId.current,
        businessDate,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        paidImmediately: paidNow,
        ...(paidNow && cartTotal > 0
          ? {
              payment: {
                amountPaisa: cartTotal,
                method,
                ...(method === 'DIGITAL' ? { digitalChannel: channel } : {}),
                ...(reference.trim() ? { reference: reference.trim() } : {}),
              },
            }
          : {}),
      });

      if (result.duplicate) {
        toast.success(`Already recorded as ${result.order.orderCode} — no double charge.`);
      } else {
        toast.success(`Order ${result.order.orderCode} recorded.`);
      }
      resetAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not record the order.');
    } finally {
      setSaving(false);
    }
  }

  if (items.loading) return <LoadingState message="Loading the menu…" />;

  if (items.error) {
    return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{items.error}</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">New order</h1>
          <p className="text-sm text-gray-500">One customer per order — it lands on their khata.</p>
        </div>
        <Link href="/staff/orders">
          <Button variant="secondary">My orders</Button>
        </Link>
      </div>

      <Card>
        <CardBody className="flex flex-col gap-4">
          {!selected ? (
            <Input
              label="Find a person or office"
              placeholder="Search by name or phone…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full sm:w-1/2 [&_input]:h-14 [&_input]:text-base"
              hint="Type at least 2 characters."
            />
          ) : null}

          {selected ? (
            <>
              <div className="flex items-center justify-between rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="font-medium text-brand-900">{selected.name}</span>{' '}
                  <span className="text-brand-700">
                    ({selected.isOfficeDirect ? 'OFFICE' : selected.consumerType} · {selected.context})
                  </span>
                </span>
                <div className="flex shrink-0 items-center gap-3">
                  {outstanding.data ? (
                    <Badge tone={outstanding.data.duePaisa > 0 ? 'amber' : 'green'}>
                      DUE {formatNPR(outstanding.data.duePaisa)}
                    </Badge>
                  ) : null}
                  <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>
                    Change
                  </Button>
                </div>
              </div>

              <Input
                label="Find an item"
                placeholder="Search available items…"
                value={itemQuery}
                onChange={(e) => setItemQuery(e.target.value)}
                className="w-full sm:w-1/2"
              />

              {itemQuery.trim() ? (
                matchingItems.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                    {matchingItems.map((item) => (
                      <ItemChoices key={item._id} item={item} onAdd={addItem} />
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">No available items match that search.</p>
                )
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {availableItems.map((item) => (
                    <ItemChoices key={item._id} item={item} onAdd={addItem} />
                  ))}
                </div>
              )}
            </>
          ) : null}

          {!selected && search.loading ? (
            <LoadingState message="Searching people…" />
          ) : !selected && search.data && search.data.length > 0 ? (
            <ul className="max-h-52 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
              {search.data.map((customer) => (
                <li key={`${customer.consumerType}-${customer.consumerId}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(customer);
                      setItemQuery('');
                    }}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-gray-50"
                  >
                    <span>
                      <span className="font-medium text-gray-900">{customer.name}</span>
                      <span className="ml-2 text-xs text-gray-500">{customer.context}</span>
                    </span>
                    <Badge tone={customer.consumerType === 'INDIVIDUAL' ? 'gray' : 'blue'}>
                      {customer.isOfficeDirect ? 'OFFICE' : customer.consumerType}
                    </Badge>
                  </button>
                </li>
              ))}
            </ul>
          ) : !selected && debouncedQuery.trim().length >= 2 && !search.loading ? (
            <p className="text-sm text-gray-500">
              No matching people found.{' '}
              <Link href="/staff/customers" className="font-medium text-brand-700 hover:underline">
                Request a new customer
              </Link>
            </p>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Order"
          subtitle={`${cart.length} ${cart.length === 1 ? 'item' : 'items'} · ${formatNPR(cartTotal)}`}
        />
        <CardBody className="flex flex-col gap-4">
          {cart.length === 0 ? (
            <EmptyState title="Nothing chosen yet" description="Pick a customer, then tap items to add them." />
          ) : (
            <div className="flex flex-col gap-2">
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
            </div>
          )}

          <div className="grid gap-3 border-t border-gray-100 pt-4 sm:grid-cols-2">
            <Input
              label="Business date"
              type="date"
              value={businessDate}
              onChange={(e) => setBusinessDate(e.target.value)}
            />
            <label className="flex items-end gap-2 pb-1 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={paidNow}
                onChange={(e) => setPaidNow(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-brand-700 focus:ring-brand-600"
              />
              Paid right now (cash/digital in hand)
            </label>

            {paidNow ? (
              <>
                <Select
                  label="Payment method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as typeof method)}
                >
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
                  label="Reference (optional)"
                  placeholder="Txn ID / receipt no."
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
                <div className="flex flex-col justify-end pb-1 text-sm text-gray-700">
                  <span className="text-xs text-gray-500">Payment amount</span>
                  <span className="font-semibold text-gray-900">{formatNPR(cartTotal)}</span>
                </div>
              </>
            ) : (
              <div className="sm:col-span-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Without “paid right now”, the total is added to this customer’s khata. Cash handed over
                should instead be submitted for verification from <strong>My orders</strong>.
              </div>
            )}

            <Textarea
              label="Notes (optional)"
              className="sm:col-span-2"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything the admin should know…"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
            <div className="text-sm text-gray-500">
              Total due:{' '}
              <span className="font-semibold text-gray-900">{formatNPR(cartTotal)}</span>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={resetAll} disabled={saving || (cart.length === 0 && !selected)}>
                Clear
              </Button>
              <Button onClick={submit} loading={saving} disabled={!selected || cart.length === 0}>
                Save order
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
