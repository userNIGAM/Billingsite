import { TemporaryVisitorOrder, VISITOR_DESIGNATION, type TemporaryVisitorOrderDoc } from '../models/temporaryVisitorOrder.model';
import { Item } from '../models/item.model';
import { ApiError } from '../utils/ApiError';
import { buildPageMeta } from '../utils/pagination';
import { addDays, endOfMonthDate, monthKey, todayBusinessDate, validateDateStr } from '../utils/date';
import { sumPaisa } from '../utils/paisa';
import { nextVisitCode } from './counter.service';
import { writeAuditLog } from './audit.service';
import { resolveOrderServing, type ServingSize } from './serving.util';
import type { CurrentAdmin } from '../middleware/auth';

export interface VisitorLineInput {
  itemId: string;
  servingKey?: string;
  servingSize?: ServingSize;
  quantity: number;
}

export interface RecordVisitorOrderInput {
  lines: VisitorLineInput[];
  visitorName?: string;
  visitorPhone?: string;
  notes?: string;
  businessDate?: string;
  amountPaidPaisa?: number;
}

/** First day of the month AFTER the order's month — the retention cutoff. */
export function retentionCutoff(businessDate: string): string {
  return addDays(endOfMonthDate(monthKey(businessDate)), 1);
}

function serialize(doc: TemporaryVisitorOrderDoc | (Record<string, unknown> & { _id: unknown })) {
  const v = doc as unknown as Record<string, unknown>;
  return {
    _id: String(v._id),
    visitCode: String(v.visitCode ?? ''),
    designation: String(v.designation ?? VISITOR_DESIGNATION),
    visitorName: (v.visitorName as string) ?? '',
    visitorPhone: (v.visitorPhone as string) ?? '',
    notes: (v.notes as string) ?? '',
    businessDate: String(v.businessDate ?? ''),
    lines: ((v.lines as Array<Record<string, unknown>> | undefined) ?? []).map((l) => ({
      itemId: String(l.itemId),
      itemNameSnapshot: (l.itemNameSnapshot as string) ?? '',
      servingKey: (l.servingKey as string) ?? 'FULL',
      servingLabel: (l.servingLabel as string) ?? '',
      servingUnit: (l.servingUnit as string) ?? '',
      servingSize: (l.servingSize as string) ?? 'FULL',
      quantity: Number(l.quantity ?? 0),
      unitPricePaisa: Number(l.unitPricePaisa ?? 0),
      totalPaisa: Number(l.totalPaisa ?? 0),
    })),
    totalPaisa: Number(v.totalPaisa ?? 0),
    amountPaidPaisa: Number(v.amountPaidPaisa ?? 0),
    duePaisa: Number(v.duePaisa ?? 0),
    recordedBy: v.recordedBy ? String(v.recordedBy) : null,
    recordedByNameSnapshot: (v.recordedByNameSnapshot as string) ?? '',
    retentionDeleteAfter: (v.retentionDeleteAfter as string) ?? '',
    createdAt: (v.createdAt as Date | null) ?? null,
  };
}

/**
 * A walk-in sale. Prices are resolved from the live item config (never the
 * client) exactly like a ledger order, but the result is stored in its own
 * collection so temporary visitors never touch the credit ledger.
 */
export async function recordVisitorOrder(input: RecordVisitorOrderInput, admin: CurrentAdmin) {
  if (!input.lines.length) throw ApiError.validation('A visitor order must contain at least one item.');

  const businessDate = input.businessDate ?? todayBusinessDate();
  if (input.businessDate && !validateDateStr(input.businessDate)) {
    throw ApiError.validation('businessDate must be a valid YYYY-MM-DD date.');
  }

  const itemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await Item.find({ _id: { $in: itemIds } });
  const itemById = new Map(items.map((i) => [String(i._id), i]));

  const lines = input.lines.map((line) => {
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
    };
  });

  const totalPaisa = sumPaisa(lines.map((l) => l.totalPaisa));
  const amountPaidPaisa = Math.min(input.amountPaidPaisa ?? 0, totalPaisa);

  const visitCode = await nextVisitCode();
  const order = await TemporaryVisitorOrder.create({
    visitCode,
    designation: VISITOR_DESIGNATION,
    visitorName: input.visitorName ?? '',
    visitorPhone: input.visitorPhone ?? '',
    notes: input.notes ?? '',
    businessDate,
    lines,
    totalPaisa,
    amountPaidPaisa,
    duePaisa: totalPaisa - amountPaidPaisa,
    recordedBy: admin.adminId || null,
    recordedByNameSnapshot: admin.adminName,
    retentionDeleteAfter: retentionCutoff(businessDate),
  });

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'VISITOR_ORDER_RECORDED',
    entity: 'TemporaryVisitorOrder',
    entityId: String(order._id),
    after: { visitCode, totalPaisa, amountPaidPaisa },
  });

  return serialize(order);
}

export async function listVisitorOrders(params: {
  businessDate?: string;
  from?: string;
  to?: string;
  recordedBy?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = {};
  if (params.recordedBy) filter.recordedBy = params.recordedBy;
  if (params.businessDate) filter.businessDate = params.businessDate;
  if (params.from || params.to) {
    filter.businessDate = {
      ...(params.from ? { $gte: params.from } : {}),
      ...(params.to ? { $lte: params.to } : {}),
    };
  }

  const [rows, total] = await Promise.all([
    TemporaryVisitorOrder.find(filter).sort({ createdAt: -1 }).skip((params.page - 1) * params.limit).limit(params.limit).lean(),
    TemporaryVisitorOrder.countDocuments(filter),
  ]);
  return { rows: rows.map(serialize), meta: buildPageMeta(total, params.page, params.limit) };
}

export async function getVisitorOrder(id: string) {
  const order = await TemporaryVisitorOrder.findById(id).lean();
  if (!order) throw ApiError.notFound('Visitor order not found.', 'VISITOR_ORDER_NOT_FOUND');
  return serialize(order);
}
