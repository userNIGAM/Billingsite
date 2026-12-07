import mongoose from 'mongoose';
import { StaffOrder, type StaffOrderDoc } from '../models/staffOrder.model';
import { PaymentRequest } from '../models/paymentRequest.model';
import { CustomerRequest } from '../models/customerRequest.model';
import { Item } from '../models/item.model';
import { ApiError } from '../utils/ApiError';
import { buildPageMeta } from '../utils/pagination';
import { addDays, todayBusinessDate, validateDateStr } from '../utils/date';
import { sumPaisa } from '../utils/paisa';
import { nextOrderCode } from './counter.service';
import { writeAuditLog } from './audit.service';
import { recordConsumption } from './consumption.service';
import { resolveConsumer, type ConsumerType } from './customer.service';
import { resolveOrderServing, type ServingSize } from './serving.util';
import { submitPaymentRequest, type PaymentMethod, type DigitalChannel } from './paymentRequest.service';
import type { CurrentAdmin } from '../middleware/auth';

export interface OrderLineInput {
  itemId: string;
  servingKey?: string;
  servingSize?: ServingSize;
  quantity: number;
}

export interface RecordOrderInput {
  consumerType: ConsumerType;
  consumerId: string;
  lines: OrderLineInput[];
  clientRequestId?: string;
  notes?: string;
  businessDate?: string;
  paidImmediately?: boolean;
  payment?: {
    amountPaisa: number;
    method: PaymentMethod;
    digitalChannel?: DigitalChannel | null;
    paymentDate?: string;
    reference?: string;
    note?: string;
  };
}

function mapLine(raw: Record<string, unknown>) {
  const line = raw as {
    itemId: unknown;
    itemNameSnapshot?: string;
    servingKey?: string;
    servingLabel?: string;
    servingUnit?: string;
    servingSize?: string;
    quantity?: number;
    unitPricePaisa?: number;
    totalPaisa?: number;
    transactionId?: unknown;
  };
  return {
    itemId: String(line.itemId),
    itemNameSnapshot: line.itemNameSnapshot ?? '',
    servingKey: line.servingKey ?? 'FULL',
    servingLabel: line.servingLabel ?? '',
    servingUnit: line.servingUnit ?? '',
    servingSize: line.servingSize ?? 'FULL',
    quantity: line.quantity ?? 0,
    unitPricePaisa: line.unitPricePaisa ?? 0,
    totalPaisa: line.totalPaisa ?? 0,
    transactionId: line.transactionId ? String(line.transactionId) : null,
  };
}

function serialize(doc: StaffOrderDoc | (Record<string, unknown> & { _id: unknown })) {
  const o = doc as unknown as Record<string, unknown>;
  const lines = (o.lines as Array<Record<string, unknown>> | undefined) ?? [];
  return {
    _id: String(o._id),
    orderCode: String(o.orderCode ?? ''),
    khataId: String(o.khataId ?? ''),
    bossId: o.bossId ? String(o.bossId) : null,
    staffId: o.staffId ? String(o.staffId) : null,
    consumerType: String(o.consumerType ?? ''),
    consumerId: String(o.consumerId ?? ''),
    consumerNameSnapshot: (o.consumerNameSnapshot as string) ?? '',
    consumerContextSnapshot: (o.consumerContextSnapshot as string) ?? '',
    lines: lines.map(mapLine),
    totalPaisa: Number(o.totalPaisa ?? 0),
    businessDate: String(o.businessDate ?? ''),
    paidImmediately: Boolean(o.paidImmediately),
    paymentRequestId: o.paymentRequestId ? String(o.paymentRequestId) : null,
    recordedBy: o.recordedBy ? String(o.recordedBy) : null,
    recordedByNameSnapshot: (o.recordedByNameSnapshot as string) ?? '',
    notes: (o.notes as string) ?? '',
    createdAt: (o.createdAt as Date | null) ?? null,
  };
}

/**
 * Records a staff order: one header + N consumption lines through the existing
 * consumption engine (which owns pricing, the daily read model and the
 * finalized-bill guard). Everything is validated BEFORE the header is claimed
 * and any line is written, so a mid-order failure cannot leave a half-charge.
 *
 * `clientRequestId` makes submission idempotent: the first writer claims the
 * unique key, every retry returns that same order instead of re-charging.
 */
export async function recordOrder(input: RecordOrderInput, admin: CurrentAdmin) {
  if (!input.lines.length) {
    throw ApiError.validation('An order must contain at least one item.');
  }

  const businessDate = input.businessDate ?? todayBusinessDate();
  if (admin.role === 'STAFF' && businessDate !== todayBusinessDate()) {
    throw ApiError.forbidden('Staff can record orders only for today.', 'STAFF_CURRENT_DAY_ONLY');
  }
  if (input.businessDate && !validateDateStr(input.businessDate)) {
    throw ApiError.validation('businessDate must be a valid YYYY-MM-DD date.');
  }

  // Idempotent replay: return the original order untouched.
  if (input.clientRequestId) {
    const existing = await StaffOrder.findOne({ clientRequestId: input.clientRequestId }).lean();
    if (existing) return { order: serialize(existing), duplicate: true };
  }

  const consumer = await resolveConsumer(input.consumerType, input.consumerId);
  if (consumer.khata.status !== 'ACTIVE') {
    throw ApiError.conflict(
      'KHATA_OFFLINE',
      `"${consumer.khata.displayName}" is offline and cannot receive new orders.`
    );
  }

  // Pre-resolve every line against the live item config so pricing is trusted
  // and an unavailable serving fails before anything is written.
  const itemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await Item.find({ _id: { $in: itemIds } });
  const itemById = new Map(items.map((i) => [String(i._id), i]));

  const prepared = input.lines.map((line) => {
    const item = itemById.get(line.itemId);
    if (!item) throw ApiError.notFound('Item not found.', 'ITEM_NOT_FOUND');
    if (!item.isActive) throw ApiError.conflict('ITEM_INACTIVE', `"${item.name}" is deactivated and cannot be ordered.`);
    const resolved = resolveOrderServing(item, { servingKey: line.servingKey, servingSize: line.servingSize });
    return {
      itemId: item._id,
      itemNameSnapshot: item.name,
      servingKey: resolved.servingKey,
      servingLabel: resolved.servingLabel,
      servingUnit: resolved.servingUnit,
      servingSize: resolved.servingSize,
      quantity: line.quantity,
      unitPricePaisa: resolved.unitPricePaisa,
      totalPaisa: resolved.unitPricePaisa * line.quantity,
      transactionId: null,
    };
  });

  const totalPaisa = sumPaisa(prepared.map((l) => l.totalPaisa));

  // Claim the idempotency key (and the receipt) before writing any money.
  const orderCode = await nextOrderCode();
  let created: StaffOrderDoc;
  try {
    created = await StaffOrder.create({
      orderCode,
      clientRequestId: input.clientRequestId || undefined,
      khataId: consumer.khataId,
      bossId: consumer.bossId,
      staffId: consumer.payerStaffId,
      consumerType: input.consumerType,
      consumerId: input.consumerId,
      consumerNameSnapshot: consumer.consumerName,
      consumerContextSnapshot: consumer.context,
      lines: [],
      totalPaisa: 0,
      businessDate,
      paidImmediately: Boolean(input.paidImmediately),
      recordedBy: admin.adminId || null,
      recordedByNameSnapshot: admin.adminName,
      notes: input.notes ?? '',
    });
  } catch (err) {
    // Lost a race on the same clientRequestId — return the winner's order.
    if (input.clientRequestId && err && typeof err === 'object' && 'code' in err && err.code === 11000) {
      const existing = await StaffOrder.findOne({ clientRequestId: input.clientRequestId }).lean();
      if (existing) return { order: serialize(existing), duplicate: true };
    }
    throw err;
  }

  const orderId = String(created._id);

  // Now write the financial lines through the single existing engine.
  const writtenLines: Array<Record<string, unknown>> = [];
  for (const line of prepared) {
    const result = await recordConsumption(
      {
        consumerType: input.consumerType,
        consumerId: input.consumerId,
        itemId: String(line.itemId),
        servingKey: line.servingKey,
        quantity: line.quantity,
        businessDate,
        notes: input.notes,
      },
      admin
    );
    writtenLines.push({
      itemId: line.itemId,
      itemNameSnapshot: line.itemNameSnapshot,
      servingKey: line.servingKey,
      servingLabel: line.servingLabel,
      servingUnit: line.servingUnit,
      servingSize: line.servingSize,
      quantity: line.quantity,
      unitPricePaisa: line.unitPricePaisa,
      totalPaisa: line.totalPaisa,
      transactionId: new mongoose.Types.ObjectId(result._id),
    });
  }

  // Optional immediate payment still goes through verification (never direct).
  let paymentRequestId: mongoose.Types.ObjectId | null = null;
  if (input.paidImmediately && input.payment && input.payment.amountPaisa > 0) {
    const pr = await submitPaymentRequest(
      {
        khataId: consumer.khataId,
        bossId: consumer.bossId,
        staffId: consumer.payerStaffId,
        amountPaisa: input.payment.amountPaisa,
        method: input.payment.method,
        digitalChannel: input.payment.digitalChannel ?? null,
        paymentDate: input.payment.paymentDate ?? businessDate,
        reference: input.payment.reference,
        note: input.payment.note,
        sourceOrderId: orderId,
      },
      admin
    );
    paymentRequestId = new mongoose.Types.ObjectId(String((pr as { _id: string })._id));
  }

  await StaffOrder.updateOne(
    { _id: orderId },
    { $set: { lines: writtenLines, totalPaisa, paymentRequestId } }
  );

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'STAFF_ORDER_RECORDED',
    entity: 'StaffOrder',
    entityId: orderId,
    after: {
      orderCode,
      consumerName: consumer.consumerName,
      lineCount: writtenLines.length,
      totalPaisa,
      paidImmediately: Boolean(input.paidImmediately),
    },
  });

  const finalOrder = await StaffOrder.findById(orderId).lean();
  return { order: serialize(finalOrder ?? created), duplicate: false };
}

export async function listOrders(params: {
  recordedBy?: string;
  khataId?: string;
  consumerId?: string;
  businessDate?: string;
  from?: string;
  to?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = {};
  if (params.recordedBy) filter.recordedBy = params.recordedBy;
  if (params.khataId) filter.khataId = params.khataId;
  if (params.consumerId) filter.consumerId = params.consumerId;
  if (params.businessDate) filter.businessDate = params.businessDate;
  if (params.from || params.to) {
    filter.businessDate = {
      ...(params.from ? { $gte: params.from } : {}),
      ...(params.to ? { $lte: params.to } : {}),
    };
  }

  const [rows, total] = await Promise.all([
    StaffOrder.find(filter).sort({ createdAt: -1 }).skip((params.page - 1) * params.limit).limit(params.limit).lean(),
    StaffOrder.countDocuments(filter),
  ]);

  return { rows: rows.map(serialize), meta: buildPageMeta(total, params.page, params.limit) };
}

export async function getOrder(id: string) {
  const order = await StaffOrder.findById(id).lean();
  if (!order) throw ApiError.notFound('Order not found.', 'ORDER_NOT_FOUND');
  return serialize(order);
}

/**
 * The staff-portal home: today's own production plus the queues they are
 * waiting on (payments and customer registrations still being verified).
 */
export async function staffSummary(staffId: string) {
  const today = todayBusinessDate();
  const since = addDays(today, -7);

  const [todayAgg, pendingPayments, pendingCustomers, recent] = await Promise.all([
    StaffOrder.aggregate<{ count: number; total: number }>([
      { $match: { recordedBy: new mongoose.Types.ObjectId(staffId), businessDate: today } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$totalPaisa' } } },
    ]),
    PaymentRequest.countDocuments({ submittedBy: staffId, status: 'PENDING' }),
    CustomerRequest.countDocuments({ submittedBy: staffId, status: 'PENDING' }),
    StaffOrder.find({ recordedBy: new mongoose.Types.ObjectId(staffId), businessDate: { $gte: since } })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  return {
    todayOrderCount: todayAgg[0]?.count ?? 0,
    todaySalesPaisa: todayAgg[0]?.total ?? 0,
    pendingPaymentRequests: pendingPayments,
    pendingCustomerRequests: pendingCustomers,
    recentOrders: recent.map(serialize),
  };
}
