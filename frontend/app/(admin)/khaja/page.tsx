'use client';

import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Badge } from '../../../components/ui/Badge';
import { Table, TBody, Td, Th, THead, Tr } from '../../../components/ui/Table';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LoadingState } from '../../../components/ui/Spinner';
import { useToast } from '../../../providers/ToastProvider';
import { useAsync } from '../../../hooks/useAsync';
import { useDebounced } from '../../../hooks/useDebounce';
import { itemService, consumptionService } from '../../../lib/services/operationService';
import { customerService } from '../../../lib/services/insightService';
import { ApiError } from '../../../lib/apiClient';
import { itemServings, servingLineLabel, type CustomerSearchResult, type Item, type ServingOption } from '../../../types/api';
import { formatNPR } from '../../../utils/money';
import { formatDate, todayBusinessDate } from '../../../utils/date';
import {
  clearBatchDraft,
  readBatchDraft,
  writeBatchDraft,
  type BatchDraft,
  type CartLine,
  type SelectedItem,
} from '../../../utils/batchDraft';

function lineKey(itemId: string, servingKey: string): string {
  return `${itemId}:${servingKey}`;
}

/**
 * A restored draft is a snapshot, so refresh its item/serving details from the
 * live catalogue once loaded. Prices stay authoritative on the backend either
 * way, but this keeps the queued amounts on screen accurate after a reload.
 */
function refreshItem<T extends { item: Item; option: ServingOption }>(line: T, items: Item[]): T {
  const freshItem = items.find((item) => item._id === line.item._id);
  if (!freshItem) return line;
  const freshOption = itemServings(freshItem).find((option) => option._id === line.option._id);
  return freshOption ? { ...line, item: freshItem, option: freshOption } : line;
}

/** Which ledger actually carries this person's khaja charge. */
function payerLabel(customer: CustomerSearchResult): string {
  if (customer.consumerType === 'STAFF') {
    return customer.billingResponsibility === 'SELF' ? 'Pays personally' : `${customer.khataName} pays`;
  }
  if (customer.consumerType === 'BOSS') return 'Boss pays';
  if (customer.consumerType === 'OFFICE') return 'Office pays';
  return 'Individual';
}

/** Item picker cells — one button per available serving size. */
function ItemChoices({ item, onAdd }: { item: Item; onAdd: (item: Item, option: ServingOption, unitPricePaisa?: number) => void }) {
  const options = itemServings(item);
  return (
    <>
      {options.map((option) => (
        option.isManualPrice ? (
          <ManualPriceChoice key={option._id} item={item} option={option} onAdd={onAdd} />
        ) : (
          <button
            key={option._id}
            type="button"
            onClick={() => onAdd(item, option)}
            className="flex min-h-20 flex-col items-start justify-center rounded-lg border border-gray-200 bg-white px-3 py-2 text-left transition hover:border-brand-500 hover:bg-brand-50 focus:outline-none focus:ring-2 focus:ring-brand-200"
          >
            <span className="font-medium text-gray-900">{item.name}</span>
            <span className="mt-1 text-xs text-gray-500">
              {options.length > 1 ? `${option.label} ? ` : ''}
              {formatNPR(option.pricePaisa)}
            </span>
          </button>
        )
      ))}
    </>
  );
}

function ManualPriceChoice({ item, option, onAdd }: { item: Item; option: ServingOption; onAdd: (item: Item, option: ServingOption, unitPricePaisa?: number) => void }) {
  const [amount, setAmount] = useState('');
  return (
    <div className="flex min-h-20 flex-col justify-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
      <span className="font-medium text-gray-900">{item.name}</span>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min="0"
          step="0.01"
          placeholder="Rs"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-24 rounded border border-gray-300 px-2 py-1 text-sm"
        />
        <button
          type="button"
          onClick={() => {
            const n = Number(amount);
            if (!Number.isFinite(n) || n < 0 || amount.trim() === '') return;
            onAdd(item, option, Math.round(n * 100));
            setAmount('');
          }}
          className="rounded bg-brand-600 px-2 py-1 text-xs font-medium text-white hover:bg-brand-700"
        >
          Add
        </button>
      </div>
      <span className="text-[11px] text-amber-700">Enter amount (variable price)</span>
    </div>
  );
}

export default function KhajaRecordPage() {
  const toast = useToast();

  const [businessDate, setBusinessDate] = useState(todayBusinessDate());
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounced(query, 300);
  const [selected, setSelected] = useState<CustomerSearchResult | null>(null);
  const [itemQuery, setItemQuery] = useState('');
  const [selectedItems, setSelectedItems] = useState<SelectedItem[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [saving, setSaving] = useState(false);
  // Draft state is restored after mount (localStorage is not available during
  // SSR/prerender). Writes are gated until then so an empty first render can't
  // wipe a saved draft.
  const [draftReady, setDraftReady] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);

  const items = useAsync((signal) => itemService.listActive(signal), []);

  const search = useAsync(
    (signal) => customerService.search(debouncedQuery.trim(), false, signal),
    [debouncedQuery],
    { enabled: debouncedQuery.trim().length >= 2 }
  );

  const daily = useAsync(
    (signal) => consumptionService.daily({ date: businessDate }, signal),
    [businessDate]
  );
  const recentOrders = useAsync(
    (signal) => consumptionService.list({ consumerId: selected?.consumerId, page: 1, limit: 100 }, signal),
    [selected?.consumerId],
    { enabled: Boolean(selected) }
  );

  // Restore the unsaved batch after hydration. Reading storage during render
  // would produce a server/client mismatch, so this runs only in the browser.
  useEffect(() => {
    const draft = readBatchDraft();
    if (draft) {
      if (draft.businessDate) setBusinessDate(draft.businessDate);
      setCart(draft.cart);
      setSelected(draft.selected);
      setSelectedItems(draft.selectedItems);
      setDraftRestored(
        draft.cart.length > 0 || draft.selectedItems.length > 0 || Boolean(draft.selected)
      );
    }
    setDraftReady(true);
  }, []);

  // Keep the draft in step with the queue and the person being picked.
  useEffect(() => {
    if (!draftReady) return;
    if (cart.length === 0 && selectedItems.length === 0 && !selected) {
      clearBatchDraft();
      return;
    }
    const draft: BatchDraft = { version: 1, businessDate, cart, selected, selectedItems };
    writeBatchDraft(draft);
  }, [draftReady, businessDate, cart, selected, selectedItems]);

  // Refresh snapshotted prices/options from the live item catalogue.
  useEffect(() => {
    if (!draftReady || !items.data) return;
    const catalogue = items.data;
    setCart((previous) => previous.map((line) => refreshItem(line, catalogue)));
    setSelectedItems((previous) => previous.map((line) => refreshItem(line, catalogue)));
  }, [draftReady, items.data]);

  const availableItems = items.data ?? [];
  const recentItemIds = [...new Set(
    (recentOrders.data?.rows ?? [])
      .filter((transaction) => transaction.status === 'ACTIVE' && transaction.entryType === 'ORDER')
      .map((transaction) => transaction.itemId)
  )].slice(0, 10);
  const recentItems = recentItemIds
    .map((itemId) => availableItems.find((item) => item._id === itemId))
    .filter((item): item is Item => Boolean(item));
  const matchingItems = availableItems.filter((item) =>
    item.name.toLocaleLowerCase().includes(itemQuery.trim().toLocaleLowerCase())
  );
  const cartTotal = cart.reduce(
    (sum, line) => sum + ((line.option.isManualPrice ? (line.unitPricePaisa ?? 0) : line.option.pricePaisa) * line.quantity),
    0
  );
  const cartPeople = new Set(
    cart.map((line) => `${line.consumer.consumerType}-${line.consumer.consumerId}`)
  ).size;

  function resetPicker() {
    setSelected(null);
    setQuery('');
    setItemQuery('');
    setSelectedItems([]);
  }

  function discardDraft() {
    clearBatchDraft();
    setCart([]);
    setSelected(null);
    setQuery('');
    setItemQuery('');
    setSelectedItems([]);
    setDraftRestored(false);
  }

  function addItem(item: Item, option: ServingOption, unitPricePaisa?: number) {
    const resolvedPrice = option.isManualPrice ? unitPricePaisa : undefined;
    if (option.isManualPrice) {
      if (resolvedPrice == null || !Number.isInteger(resolvedPrice) || resolvedPrice < 0) return;
    }
    const key = lineKey(item._id, option._id) + (option.isManualPrice ? `:${resolvedPrice}` : '');
    setSelectedItems((previous) => {
      const existing = previous.find((row) => (lineKey(row.item._id, row.option._id) + (row.option.isManualPrice ? `:${row.unitPricePaisa ?? 0}` : '')) === key);
      return existing
        ? previous.map((row) =>
            (lineKey(row.item._id, row.option._id) + (row.option.isManualPrice ? `:${row.unitPricePaisa ?? 0}` : '')) === key
              ? { ...row, quantity: row.quantity + 1 }
              : row
          )
        : [...previous, { item, option, quantity: 1, ...(resolvedPrice != null ? { unitPricePaisa: resolvedPrice } : {}) }];
    });
  }

  function rowKey(row: SelectedItem) {
    return lineKey(row.item._id, row.option._id) + (row.option.isManualPrice ? `:${row.unitPricePaisa ?? 0}` : '');
  }

  function reduceItem(key: string) {
    setSelectedItems((previous) =>
      previous.flatMap((row) => {
        if (rowKey(row) !== key) return [row];
        return row.quantity > 1 ? [{ ...row, quantity: row.quantity - 1 }] : [];
      })
    );
  }

  function addPersonToBatch() {
    if (!selected) return;
    if (selectedItems.length === 0) {
      toast.error('Choose at least one item for this person.');
      return;
    }
    const missingManual = selectedItems.find((r) => r.option.isManualPrice && (r.unitPricePaisa == null || r.unitPricePaisa < 0));
    if (missingManual) {
      toast.error(`Enter amount for ${missingManual.item.name}.`);
      return;
    }

    const lines = selectedItems.map(({ item, option, quantity, unitPricePaisa }) => ({
      key: crypto.randomUUID(),
      item,
      option,
      quantity,
      ...(unitPricePaisa != null ? { unitPricePaisa } : {}),
      consumer: selected,
      businessDate,
    }));

    setCart((previous) => [...previous, ...lines]);
    resetPicker();
  }

  async function saveAll() {
    if (cart.length === 0) return;
    setSaving(true);
    const failed: CartLine[] = [];
    let ok = 0;
    let firstError = '';
    // The API records one item per request, so the cart is flushed line by
    // line. Lines that fail stay in the cart so nothing is silently dropped.
    for (const line of cart) {
      try {
        await consumptionService.record({
          consumerType: line.consumer.consumerType,
          consumerId: line.consumer.consumerId,
          itemId: line.item._id,
          servingKey: line.option._id,
          quantity: line.quantity,
          ...(line.unitPricePaisa != null ? { unitPricePaisa: line.unitPricePaisa } : {}),
          businessDate: line.businessDate,
        });
        ok += 1;
      } catch (err) {
        failed.push(line);
        if (!firstError) {
          firstError = err instanceof ApiError ? err.message : 'Unknown error';
        }
      }
    }
    setSaving(false);
    // Update storage in the same tick as the state change so a quick reload
    // can't re-offer lines that were just recorded. Failed lines stay drafted.
    const remainingCart = failed.length === 0 ? [] : failed;
    const stillHasDraft = remainingCart.length > 0 || selectedItems.length > 0 || Boolean(selected);
    if (stillHasDraft) {
      writeBatchDraft({ version: 1, businessDate, cart: remainingCart, selected, selectedItems });
    } else {
      clearBatchDraft();
    }

    if (failed.length === 0) {
      toast.success(`Recorded ${ok} ${ok === 1 ? 'entry' : 'entries'}.`);
      setCart([]);
      setDraftRestored(false);
    } else {
      setCart(failed);
      toast.error(`${failed.length} line(s) failed: ${firstError}`);
    }
    void daily.reload();
  }

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardBody className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            {!selected ? (
              <Input
                label="Find a person or office"
                placeholder="Search by name, phone, or khata ID…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full sm:w-1/2 [&_input]:h-14 [&_input]:text-base"
                hint="Find an individual, office, boss, or staff member by name, phone or khata ID."
              />
            ) : <div className="w-full sm:w-1/2" />}
            <Input
              className="sm:w-48"
              label="Business date"
              type="date"
              value={businessDate}
              onChange={(e) => setBusinessDate(e.target.value)}
            />
          </div>

          {selected ? (
            <>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="font-medium text-brand-900">{selected.name}</span>{' '}
                <span className="font-mono text-xs text-brand-700">{selected.khataCode}</span>
                <span className="block text-xs text-brand-700">
                  {selected.isOfficeDirect ? 'OFFICE' : selected.consumerType} · {selected.context} · {payerLabel(selected)}
                </span>
              </span>
              <Button variant="secondary" size="sm" onClick={resetPicker}>
                Change
              </Button>
              </div>

              <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-900">Recently ordered</h3>
                {recentOrders.loading && <span className="text-xs text-gray-500">Loading…</span>}
              </div>
              {recentOrders.error ? (
                <p className="text-sm text-red-600">Could not load recent items: {recentOrders.error}</p>
              ) : recentItems.length > 0 ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {recentItems.map((item) => (
                    <ItemChoices key={item._id} item={item} onAdd={addItem} />
                  ))}
                </div>
              ) : !recentOrders.loading ? (
                <p className="text-sm text-gray-500">No previous items for this customer. Search below to add an item.</p>
              ) : null}
              </div>

              <Input
              label="Find an item"
              placeholder="Search available items…"
              value={itemQuery}
              onChange={(e) => setItemQuery(e.target.value)}
              className="w-full sm:w-1/2"
              />

              {itemQuery.trim() && (
              matchingItems.length > 0 ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {matchingItems.map((item) => (
                    <ItemChoices key={item._id} item={item} onAdd={addItem} />
                  ))}
                </div>
              ) : <p className="text-sm text-gray-500">No available items match that search.</p>
              )}

              {selectedItems.length > 0 && (
              <div className="flex flex-col gap-2 rounded-xl border border-gray-200 p-3">
                <h3 className="text-sm font-semibold text-gray-900">Order items</h3>
                {selectedItems.map((row) => {
                  const { item, option, quantity } = row;
                  const key = rowKey(row);
                  const label = itemServings(item).length > 1 ? option.label : null;
                  const unit = option.isManualPrice ? (row.unitPricePaisa ?? 0) : option.pricePaisa;
                  return (
                  <div key={key} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-gray-800">
                      {item.name}
                      {label ? <span className="ml-2 text-xs text-gray-500">{label}</span> : null}
                      {option.isManualPrice ? <span className="ml-2 text-xs text-amber-700">(Rs manual)</span> : null}
                    </span>
                    <div className="flex shrink-0 items-center gap-3">
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Reduce ${item.name} quantity`}
                        onClick={() => reduceItem(key)}
                      >
                        -
                      </Button>
                      <span className="w-6 text-center font-medium text-gray-900">{quantity}</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Increase ${item.name} quantity`}
                        onClick={() => addItem(item, option, row.unitPricePaisa)}
                      >
                        +
                      </Button>
                      <span className="w-20 text-right text-gray-700">
                        {formatNPR(unit * quantity)}
                      </span>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end border-t border-gray-100 pt-2">
              <Button onClick={addPersonToBatch}>
                Add {selected.name} to batch
              </Button>
            </div>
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
                      setSelectedItems([]);
                      setItemQuery('');
                    }}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm hover:bg-gray-50"
                  >
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-x-2">
                        <span className="font-medium text-gray-900">{customer.name}</span>
                        {customer.khataCode ? (
                          <span className="font-mono text-[11px] text-gray-400">{customer.khataCode}</span>
                        ) : null}
                      </span>
                      <span className="block text-xs text-gray-500">
                        {customer.context} · {payerLabel(customer)}
                      </span>
                    </span>
                    <Badge tone={customer.consumerType === 'INDIVIDUAL' ? 'gray' : 'blue'}>
                      {customer.isOfficeDirect ? 'OFFICE' : customer.consumerType}
                    </Badge>
                  </button>
                </li>
              ))}
            </ul>
          ) : !selected && debouncedQuery.trim().length >= 2 && !search.loading ? (
            <p className="text-sm text-gray-500">No matching people found.</p>
          ) : null}

        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Batch queue"
          subtitle={`${cartPeople} ${cartPeople === 1 ? 'person' : 'people'} · ${cart.length} ${cart.length === 1 ? 'item' : 'items'} · ${formatNPR(cartTotal)}`}
          action={
            <Button onClick={saveAll} loading={saving} disabled={cart.length === 0}>
              Save batch
            </Button>
          }
        />
        {draftRestored ? (
          <div className="flex flex-col gap-2 border-b border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <span>
              Unsaved batch restored from this browser. It stays here until you save it or discard it.
            </span>
            <Button variant="ghost" size="sm" onClick={discardDraft}>
              Discard draft
            </Button>
          </div>
        ) : null}
        {cart.length === 0 ? (
          <EmptyState title="No orders in this batch" description="Add a person's items above to start a batch." />
        ) : (
          <Table>
            <THead>
              <Tr>
                <Th>Customer</Th>
                <Th>Item</Th>
                <Th align="right">Qty</Th>
                <Th align="right">Amount</Th>
                <Th align="right"> </Th>
              </Tr>
            </THead>
            <TBody>
              {cart.map((line) => (
                <Tr key={line.key}>
                  <Td>{line.consumer.name}</Td>
                  <Td>
                    {line.item.name}
                    {itemServings(line.item).length > 1 ? (
                      <span className="ml-2 text-xs text-gray-500">{line.option.label}</span>
                    ) : null}
                  </Td>
                  <Td align="right">{line.quantity}</Td>
                  <Td align="right">{formatNPR(((line.option.isManualPrice ? (line.unitPricePaisa ?? 0) : line.option.pricePaisa)) * line.quantity)}</Td>
                  <Td align="right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setCart((prev) => prev.filter((l) => l.key !== line.key))}
                    >
                      Remove
                    </Button>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Recorded for this date"
          subtitle={formatDate(businessDate)}
          action={
            <Button variant="secondary" size="sm" onClick={daily.reload}>
              Refresh
            </Button>
          }
        />
        {daily.loading ? (
          <LoadingState />
        ) : !daily.data || daily.data.length === 0 ? (
          <EmptyState title="Nothing recorded for this date" />
        ) : (
          <Table>
            <THead>
              <Tr>
                <Th>Customer</Th>
                <Th>Item</Th>
                <Th align="right">Qty</Th>
                <Th align="right">Amount</Th>
              </Tr>
            </THead>
            <TBody>
              {daily.data.map((row) => (
                <Tr
                  key={
                    row._id ??
                    `${row.consumerType}:${row.consumerId}:${row.bossId ?? 'direct'}:${row.businessDate}:${row.itemId}:${row.servingKey ?? row.servingSize}:${row.unitPricePaisa}`
                  }
                >
                  <Td>
                    <span className="font-medium text-gray-900">{row.consumerName}</span>
                    <span className="ml-2 text-xs text-gray-500">{row.consumerContext}</span>
                  </Td>
                  <Td>
                    {row.itemName}
                    {servingLineLabel(row) ? (
                      <span className="ml-2 text-xs text-gray-500">{servingLineLabel(row)}</span>
                    ) : null}
                  </Td>
                  <Td align="right">{row.quantity}</Td>
                  <Td align="right">{formatNPR(row.totalPaisa)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
        <CardBody className="border-t border-gray-100 text-right text-sm">
          <span className="text-gray-500">Total: </span>
          <span className="font-semibold text-gray-900">
            {formatNPR((daily.data ?? []).reduce((sum, r) => sum + r.totalPaisa, 0))}
          </span>
        </CardBody>
      </Card>
    </div>
  );
}
