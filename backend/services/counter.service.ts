import { Counter } from '../models/counter.model';
import { businessNow } from '../utils/date';

async function nextSequence(key: string): Promise<number> {
  const counter = await Counter.findByIdAndUpdate(
    key,
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return counter?.seq ?? 1;
}

export function nextKhataCode(): Promise<string> {
  return nextSequence('khata').then((seq) => `KH-${String(seq).padStart(6, '0')}`);
}

export function nextTransactionCode(): Promise<string> {
  const year = businessNow().year();
  return nextSequence(`tx-${year}`).then(
    (seq) => `TX-${year}-${String(seq).padStart(6, '0')}`
  );
}

export function nextBillNumber(): Promise<string> {
  const year = businessNow().year();
  return nextSequence(`bill-${year}`).then(
    (seq) => `INV-${year}-${String(seq).padStart(6, '0')}`
  );
}

export function nextPaymentCode(): Promise<string> {
  const year = businessNow().year();
  return nextSequence(`pay-${year}`).then(
    (seq) => `PAY-${year}-${String(seq).padStart(6, '0')}`
  );
}

/** Staff user code, e.g. STF-000007. Global (not per-year) — it is an identity. */
export function nextStaffCode(): Promise<string> {
  return nextSequence('staff').then((seq) => `STF-${String(seq).padStart(6, '0')}`);
}

export function nextOrderCode(): Promise<string> {
  const year = businessNow().year();
  return nextSequence(`order-${year}`).then(
    (seq) => `ORD-${year}-${String(seq).padStart(6, '0')}`
  );
}

export function nextPaymentRequestCode(): Promise<string> {
  const year = businessNow().year();
  return nextSequence(`prq-${year}`).then(
    (seq) => `PRQ-${year}-${String(seq).padStart(6, '0')}`
  );
}

export function nextCustomerRequestCode(): Promise<string> {
  const year = businessNow().year();
  return nextSequence(`crq-${year}`).then(
    (seq) => `CRQ-${year}-${String(seq).padStart(6, '0')}`
  );
}

export function nextVisitCode(): Promise<string> {
  const year = businessNow().year();
  return nextSequence(`tv-${year}`).then(
    (seq) => `TV-${year}-${String(seq).padStart(6, '0')}`
  );
}