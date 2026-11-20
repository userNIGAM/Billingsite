'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card, CardBody } from '../../../../components/ui/Card';
import { Button } from '../../../../components/ui/Button';
import { Input, Select, Textarea } from '../../../../components/ui/Input';
import { Badge } from '../../../../components/ui/Badge';
import { StatCard } from '../../../../components/ui/StatCard';
import { LoadingState } from '../../../../components/ui/Spinner';
import { Modal } from '../../../../components/ui/Modal';
import { useToast } from '../../../../providers/ToastProvider';
import { useAsync } from '../../../../hooks/useAsync';
import { useDebounced } from '../../../../hooks/useDebounce';
import { customerService } from '../../../../lib/services/insightService';
import { customerRequestService } from '../../../../lib/services/queueService';
import { ApiError } from '../../../../lib/apiClient';
import type { CustomerSearchResult } from '../../../../types/api';
import { formatNPR } from '../../../../utils/money';
import { todayBusinessDate } from '../../../../utils/date';

export default function StaffCustomersPage() {
  const toast = useToast();

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounced(query, 300);
  const [selected, setSelected] = useState<CustomerSearchResult | null>(null);

  const [requestOpen, setRequestOpen] = useState(false);
  const [requestType, setRequestType] = useState<'INDIVIDUAL' | 'OFFICE' | 'EMPLOYEE'>('INDIVIDUAL');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [startDate, setStartDate] = useState(todayBusinessDate());
  const [billingMode, setBillingMode] = useState<'DIRECT' | 'GROUPS' | 'MIXED'>('MIXED');
  const [billingStartDay, setBillingStartDay] = useState('');
  const [officeQuery, setOfficeQuery] = useState('');
  const debouncedOfficeQuery = useDebounced(officeQuery, 300);
  const [office, setOffice] = useState<{ khataId: string; khataName: string } | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
  const offices = useAsync(
    (signal) => customerService.search(debouncedOfficeQuery.trim(), false, signal),
    [debouncedOfficeQuery],
    { enabled: requestOpen && requestType === 'EMPLOYEE' && debouncedOfficeQuery.trim().length >= 2 && !office }
  );

  function openRequest() {
    setRequestType('INDIVIDUAL');
    setName('');
    setPhone('');
    setAddress('');
    setStartDate(todayBusinessDate());
    setBillingMode('MIXED');
    setBillingStartDay('');
    setOfficeQuery('');
    setOffice(null);
    setNote('');
    setRequestOpen(true);
  }

  async function submitRequest() {
    if (name.trim().length < 2) {
      toast.error('Enter the customer’s name.');
      return;
    }
    if (requestType === 'EMPLOYEE' && !office) {
      toast.error('Pick the office this employee belongs to.');
      return;
    }

    setSubmitting(true);
    try {
      const request = await customerRequestService.submit({
        requestType,
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        notes: note.trim(),
        startDate,
        ...(requestType === 'OFFICE'
          ? {
              billingMode,
              ...(billingStartDay ? { billingStartDay: Number(billingStartDay) } : {}),
            }
          : {}),
        ...(requestType === 'EMPLOYEE' && office ? { officeKhataId: office.khataId } : {}),
      });
      toast.success(`Request ${request.requestCode} sent for approval.`);
      setRequestOpen(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not submit the request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Customers</h1>
          <p className="text-sm text-gray-500">Check a balance, or ask for a new customer to be created.</p>
        </div>
        <Button onClick={openRequest}>Request new customer</Button>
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
                <span>
                  <span className="font-medium text-brand-900">{selected.name}</span>{' '}
                  <span className="text-brand-700">
                    ({selected.isOfficeDirect ? 'OFFICE' : selected.consumerType} · {selected.context})
                  </span>
                </span>
                <div className="flex shrink-0 gap-2">
                  <Link href="/staff/orders/new">
                    <Button size="sm">Take an order</Button>
                  </Link>
                  <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>
                    Change
                  </Button>
                </div>
              </div>

              {outstanding.loading ? (
                <LoadingState message="Loading balance…" />
              ) : outstanding.error ? (
                <p className="text-sm text-red-600">{outstanding.error}</p>
              ) : outstanding.data ? (
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <StatCard
                    label="Outstanding due"
                    value={formatNPR(outstanding.data.duePaisa)}
                    tone={outstanding.data.duePaisa > 0 ? 'warning' : 'positive'}
                  />
                  <StatCard label="Billed" value={formatNPR(outstanding.data.billedPaisa)} />
                  <StatCard label="Paid" value={formatNPR(outstanding.data.paidPaisa)} />
                  <StatCard label="Bills" value={String(outstanding.data.billCount)} />
                </div>
              ) : null}
            </>
          ) : null}

          {!selected && search.loading ? (
            <LoadingState message="Searching people…" />
          ) : !selected && search.data && search.data.length > 0 ? (
            <ul className="max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
              {search.data.map((customer) => (
                <li key={`${customer.consumerType}-${customer.consumerId}`}>
                  <button
                    type="button"
                    onClick={() => setSelected(customer)}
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
            <div className="rounded-xl border border-dashed border-gray-300 px-4 py-5 text-center">
              <p className="text-sm text-gray-600">No matching customer found.</p>
              <p className="mt-1 text-xs text-gray-500">You can ask an admin to create one.</p>
              <Button className="mt-3" size="sm" variant="secondary" onClick={openRequest}>
                Request new customer
              </Button>
            </div>
          ) : null}
        </CardBody>
      </Card>

      <Modal
        open={requestOpen}
        title="Request a new customer"
        onClose={() => setRequestOpen(false)}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRequestOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={submitRequest} loading={submitting}>
              Send request
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Select
            label="Customer type"
            value={requestType}
            onChange={(e) => setRequestType(e.target.value as typeof requestType)}
          >
            <option value="INDIVIDUAL">Individual (new khata)</option>
            <option value="OFFICE">Office (new khata)</option>
            <option value="EMPLOYEE">Employee of an existing office</option>
          </Select>

          <Input
            label="Name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full name / office name"
          />

          {requestType === 'EMPLOYEE' ? (
            <div className="flex flex-col gap-1">
              <Input
                label="Office"
                required
                value={office ? office.khataName : officeQuery}
                onChange={(e) => {
                  setOffice(null);
                  setOfficeQuery(e.target.value);
                }}
                placeholder="Search the office…"
                hint={office ? 'Office selected.' : 'Type at least 2 characters, then pick from the list.'}
              />
              {!office && offices.loading ? <LoadingState message="Searching offices…" /> : null}
              {!office && offices.data && offices.data.length > 0 ? (
                <ul className="max-h-40 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
                  {offices.data
                    .filter((row) => row.khataName)
                    .map((row) => (
                      <li key={`${row.khataId}-${row.consumerType}-${row.consumerId}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setOffice({ khataId: row.khataId, khataName: row.khataName });
                            if (!name.trim()) setName(row.khataName);
                          }}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-gray-50"
                        >
                          <span className="font-medium text-gray-900">{row.khataName}</span>
                          <Badge tone="blue">{row.consumerType}</Badge>
                        </button>
                      </li>
                    ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Input label="Start date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            <Input
              label="Address (optional)"
              className="sm:col-span-2"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />

            {requestType === 'OFFICE' ? (
              <>
                <Select
                  label="Billing mode"
                  value={billingMode}
                  onChange={(e) => setBillingMode(e.target.value as typeof billingMode)}
                >
                  <option value="DIRECT">Direct (office pays)</option>
                  <option value="GROUPS">Groups (boss pays)</option>
                  <option value="MIXED">Mixed</option>
                </Select>
                <Input
                  label="Billing start day (1–28)"
                  type="number"
                  min="1"
                  max="28"
                  value={billingStartDay}
                  onChange={(e) => setBillingStartDay(e.target.value)}
                  placeholder="Optional"
                />
              </>
            ) : null}
          </div>

          <Textarea
            label="Note for the admin (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why this customer should be added…"
          />

          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Nothing is created until an admin approves this. You’ll see the status under My requests.
          </p>
        </div>
      </Modal>
    </div>
  );
}
