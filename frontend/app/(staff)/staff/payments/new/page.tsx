'use client';

import { useState } from 'react';
import { Card, CardBody, CardHeader } from '../../../../../components/ui/Card';
import { Button } from '../../../../../components/ui/Button';
import { Input, Select } from '../../../../../components/ui/Input';
import { LoadingState } from '../../../../../components/ui/Spinner';
import { useAsync } from '../../../../../hooks/useAsync';
import { useDebounced } from '../../../../../hooks/useDebounce';
import { useToast } from '../../../../../providers/ToastProvider';
import { customerService } from '../../../../../lib/services/insightService';
import { paymentService } from '../../../../../lib/services/operationService';
import { ApiError } from '../../../../../lib/apiClient';
import type { CustomerSearchResult } from '../../../../../types/api';
import { todayBusinessDate } from '../../../../../utils/date';
import { rupeesToPaisa, formatNPR } from '../../../../../utils/money';

export default function StaffPaymentPage() {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CustomerSearchResult | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'DIGITAL' | 'OTHER'>('CASH');
  const [channel, setChannel] = useState<'ESEWA' | 'KHALTI' | 'BANK' | 'QR'>('ESEWA');
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);
  const debouncedQuery = useDebounced(query, 250);
  const search = useAsync(
    (signal) => customerService.search(debouncedQuery, false, signal),
    [debouncedQuery]
  );

  async function submit() {
    if (!selected) return toast.error('Select an account first.');
    const amountPaisa = rupeesToPaisa(Number(amount));
    if (!Number.isInteger(amountPaisa) || amountPaisa < 1) return toast.error('Enter a valid amount.');
    setSaving(true);
    try {
      await paymentService.record({
        khataId: selected.khataId,
        bossId: selected.bossId,
        staffId: selected.consumerType === 'STAFF' ? selected.consumerId : null,
        amountPaisa,
        method,
        ...(method === 'DIGITAL' ? { digitalChannel: channel } : {}),
        paymentDate: todayBusinessDate(),
        reference: reference.trim(),
      });
      toast.success(`Payment of ${formatNPR(amountPaisa)} recorded.`);
      setSelected(null);
      setQuery('');
      setAmount('');
      setReference('');
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not record payment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">Record payment</h1>
        <p className="text-sm text-gray-500">Payments are allocated to the selected account’s oldest balance.</p>
      </div>
      <Card>
        <CardHeader title="Account" subtitle="Search an existing individual, office, billing group, or office staff member." />
        <CardBody className="flex flex-col gap-3">
          {!selected ? (
            <>
              <Input label="Search account" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, phone, or code…" />
              {search.loading ? <LoadingState message="Searching…" /> : null}
              <div className="divide-y rounded-lg border">
                {(search.data ?? []).map((customer) => (
                  <button type="button" key={`${customer.consumerType}-${customer.consumerId}`} className="flex w-full justify-between px-3 py-3 text-left text-sm hover:bg-gray-50" onClick={() => setSelected(customer)}>
                    <span><strong>{customer.name}</strong><span className="ml-2 text-gray-500">{customer.context}</span></span>
                    <span className="text-xs text-gray-500">{customer.consumerType}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between rounded-lg bg-brand-50 px-3 py-3 text-sm">
              <span><strong>{selected.name}</strong><span className="ml-2 text-brand-700">{selected.context}</span></span>
              <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>Change</Button>
            </div>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Payment details" subtitle={`Business date: ${todayBusinessDate()}`} />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Input label="Amount (NPR)" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
          <Select label="Method" value={method} onChange={(event) => setMethod(event.target.value as typeof method)}>
            <option value="CASH">Cash</option><option value="DIGITAL">Digital</option><option value="OTHER">Other</option>
          </Select>
          {method === 'DIGITAL' ? <Select label="Channel" value={channel} onChange={(event) => setChannel(event.target.value as typeof channel)}>
            <option value="ESEWA">eSewa</option><option value="KHALTI">Khalti</option><option value="BANK">Bank</option><option value="QR">QR</option>
          </Select> : null}
          <Input label="Reference (optional)" value={reference} onChange={(event) => setReference(event.target.value)} />
          <div className="sm:col-span-2"><Button onClick={submit} disabled={!selected || saving}>{saving ? 'Saving…' : 'Record payment'}</Button></div>
        </CardBody>
      </Card>
    </div>
  );
}
