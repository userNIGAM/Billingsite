import { Counter } from '../models/counter.model';
import { todayBusinessDate } from '../utils/date';
import type { ClientSession } from 'mongoose';

async function nextSequence(key: string, session?: ClientSession): Promise<number> {
  const counter = await Counter.findByIdAndUpdate(
    key,
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true, session }
  );
  return counter?.seq ?? 1;
}

export function nextKhataCode(session?: ClientSession): Promise<string> {
  return nextSequence('khata', session).then((seq) => `KH-${String(seq).padStart(6, '0')}`);
}

export function nextTransactionCode(): Promise<string> {
  const year = todayBusinessDate().slice(0, 4);
  return nextSequence(`tx-${year}`).then(
    (seq) => `TX-${year}-${String(seq).padStart(6, '0')}`
  );
}

export function nextBillNumber(): Promise<string> {
  const year = todayBusinessDate().slice(0, 4);
  return nextSequence(`bill-${year}`).then(
    (seq) => `INV-${year}-${String(seq).padStart(6, '0')}`
  );
}

export function nextPaymentCode(): Promise<string> {
  const year = todayBusinessDate().slice(0, 4);
  return nextSequence(`pay-${year}`).then(
    (seq) => `PAY-${year}-${String(seq).padStart(6, '0')}`
  );
}

/** Staff user code, e.g. STF-000007. Global (not per-year) - it is an identity. */
export function nextStaffCode(): Promise<string> {
  return nextSequence('staff').then((seq) => `STF-${String(seq).padStart(6, '0')}`);
}

/** Kitchen user code, e.g. KIT-000001. Global (not per-year) - it is an identity. */
export function nextKitchenCode(): Promise<string> {
  return nextSequence('kitchen').then((seq) => `KIT-${String(seq).padStart(6, '0')}`);
}

export function nextOrderCode(): Promise<string> {
  const year = todayBusinessDate().slice(0, 4);
  return nextSequence(`order-${year}`).then(
    (seq) => `ORD-${year}-${String(seq).padStart(6, '0')}`
  );
}

export function nextPaymentRequestCode(): Promise<string> {
  const year = todayBusinessDate().slice(0, 4);
  return nextSequence(`prq-${year}`).then(
    (seq) => `PRQ-${year}-${String(seq).padStart(6, '0')}`
  );
}

export function nextCustomerRequestCode(): Promise<string> {
  const year = todayBusinessDate().slice(0, 4);
  return nextSequence(`crq-${year}`).then(
    (seq) => `CRQ-${year}-${String(seq).padStart(6, '0')}`
  );
}

export function nextVisitCode(): Promise<string> {
  const year = todayBusinessDate().slice(0, 4);
  return nextSequence(`tv-${year}`).then(
    (seq) => `TV-${year}-${String(seq).padStart(6, '0')}`
  );
}
