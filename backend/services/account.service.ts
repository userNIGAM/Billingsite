import mongoose from 'mongoose';
import { Khata } from '../models/khata.model';
import { Boss } from '../models/boss.model';
import { Staff } from '../models/staff.model';
import { Bill } from '../models/bill.model';
import { Payment } from '../models/payment.model';
import { ConsumptionTransaction } from '../models/consumptionTransaction.model';
import { ApiError } from '../utils/ApiError';
import { escapeRegex, normalizeSearch } from '../utils/pagination';

/**
 * Account-level search used by the dashboard "Search khata" box and the khata
 * picker. Unlike `customerService.search`, this returns EVERY account (offices
 * included, even GROUPS-only offices) and matches name, khata code and phone.
 *
 * The financial figure on each row is the account's OWN ledger:
 *   - INDIVIDUAL / OFFICE → bills with bossId=null and staffId=null
 *   - BOSS                → bills with that bossId and staffId=null
 *   - STAFF               → only a SELF-billed staff member has a personal
 *                           ledger; an office-paid staff member shows no due.
 * An opening balance is added only until the account's first bill exists, which
 * is the same rule used by the bill engine (never double-counted).
 */
export type AccountType = 'INDIVIDUAL' | 'OFFICE' | 'BOSS' | 'STAFF';

export interface AccountSearchResult {
  accountType: AccountType;
  accountId: string;
  name: string;
  khataId: string;
  khataCode: string;
  khataName: string;
  officeName: string | null;
  bossId: string | null;
  bossName: string | null;
  phone: string;
  status: 'ACTIVE' | 'OFFLINE' | 'INACTIVE';
  billingResponsibility: 'OFFICE' | 'SELF' | null;
  billingMode: string | null;
  duePaisa: number;
  context: string;
}

interface BillDueRow {
  _id: mongoose.Types.ObjectId | null;
  due: number;
  count: number;
}

async function khataBillDues(ids: mongoose.Types.ObjectId[]) {
  const map = new Map<string, { due: number; count: number }>();
  if (ids.length === 0) return map;
  const rows = await Bill.aggregate<BillDueRow>([
    { $match: { khataId: { $in: ids }, bossId: null, staffId: null, isVoided: false } },
    { $group: { _id: '$khataId', due: { $sum: '$duePaisa' }, count: { $sum: 1 } } },
  ]);
  for (const row of rows) map.set(String(row._id), { due: row.due, count: row.count });
  return map;
}

async function bossBillDues(ids: mongoose.Types.ObjectId[]) {
  const map = new Map<string, { due: number; count: number }>();
  if (ids.length === 0) return map;
  const rows = await Bill.aggregate<BillDueRow>([
    { $match: { bossId: { $in: ids }, staffId: null, isVoided: false } },
    { $group: { _id: '$bossId', due: { $sum: '$duePaisa' }, count: { $sum: 1 } } },
  ]);
  for (const row of rows) map.set(String(row._id), { due: row.due, count: row.count });
  return map;
}

async function staffBillDues(ids: mongoose.Types.ObjectId[]) {
  const map = new Map<string, { due: number; count: number }>();
  if (ids.length === 0) return map;
  const rows = await Bill.aggregate<BillDueRow>([
    { $match: { staffId: { $in: ids }, isVoided: false } },
    { $group: { _id: '$staffId', due: { $sum: '$duePaisa' }, count: { $sum: 1 } } },
  ]);
  for (const row of rows) map.set(String(row._id), { due: row.due, count: row.count });
  return map;
}

export async function searchAccounts(
  q: string,
  options: { includeOffline?: boolean; limit?: number } = {}
): Promise<AccountSearchResult[]> {
  const term = normalizeSearch(q);
  if (term.length === 0) return [];

  const includeOffline = options.includeOffline ?? true;
  const limit = Math.min(Math.max(options.limit ?? 12, 1), 50);
  const safe = escapeRegex(term);
  const rawSafe = escapeRegex(q.trim());
  const nameOrCodeOrPhone = [
    { searchName: { $regex: safe } },
    { khataCode: { $regex: safe, $options: 'i' } },
    { phone: { $regex: rawSafe, $options: 'i' } },
  ];

  const khataFilter: Record<string, unknown> = {
    ...(includeOffline ? {} : { status: 'ACTIVE' }),
    $or: nameOrCodeOrPhone,
  };

  const khatas = await Khata.find(khataFilter)
    .select('khataCode displayName type status phone billingMode openingBalancePaisa')
    .limit(limit)
    .lean();

  // Typing an office name should also surface that office's bosses and staff,
  // not just the office row itself.
  const matchedOfficeIds = khatas
    .filter((khata) => khata.type === 'OFFICE')
    .map((khata) => khata._id);

  const bossOr: Record<string, unknown>[] = [
    { searchName: { $regex: safe } },
    { phone: { $regex: rawSafe, $options: 'i' } },
  ];
  const staffOr: Record<string, unknown>[] = [
    { searchName: { $regex: safe } },
    { phone: { $regex: rawSafe, $options: 'i' } },
  ];
  if (matchedOfficeIds.length > 0) {
    bossOr.push({ khataId: { $in: matchedOfficeIds } });
    staffOr.push({ khataId: { $in: matchedOfficeIds } });
  }

  const [bosses, staffs] = await Promise.all([
    Boss.find({
      ...(includeOffline ? {} : { status: 'ACTIVE' }),
      $or: bossOr,
    })
      .select('khataId name status phone openingBalancePaisa isDefault')
      .limit(limit)
      .lean(),
    Staff.find({
      ...(includeOffline ? {} : { status: 'ACTIVE' }),
      $or: staffOr,
    })
      .select('khataId bossId name status phone billingResponsibility openingBalancePaisa')
      .limit(limit)
      .lean(),
  ]);

  const officeIds = [
    ...new Set([
      ...bosses.map((b) => String(b.khataId)),
      ...staffs.map((s) => String(s.khataId)),
    ]),
  ].map((id) => new mongoose.Types.ObjectId(id));

  const [offices, bossDues, staffDues, khataDues] = await Promise.all([
    officeIds.length > 0
      ? Khata.find({ _id: { $in: officeIds } }).select('khataCode displayName status billingMode').lean()
      : Promise.resolve([]),
    bossBillDues(bosses.map((b) => b._id)),
    staffBillDues(staffs.map((s) => s._id)),
    khataBillDues(khatas.map((k) => k._id)),
  ]);

  const officeById = new Map(offices.map((office) => [String(office._id), office]));
  const bossNameById = new Map(
    (
      await Boss.find({ _id: { $in: staffs.map((s) => s.bossId).filter((id): id is mongoose.Types.ObjectId => !!id) } })
        .select('name')
        .lean()
    ).map((boss) => [String(boss._id), boss.name])
  );

  const rows: AccountSearchResult[] = [];

  for (const khata of khatas) {
    // A GROUPS office has no office ledger of its own; its dues live on bosses
    // and staff. Showing the sum of their bills here would be misleading.
    const ownLedger = khata.type === 'INDIVIDUAL'
      || (khata.billingMode ?? 'MIXED') === 'DIRECT'
      || (khata.billingMode ?? 'MIXED') === 'MIXED';
    const bill = khataDues.get(String(khata._id));
    const opening = ownLedger && (bill?.count ?? 0) === 0 ? (khata.openingBalancePaisa ?? 0) : 0;
    rows.push({
      accountType: khata.type,
      accountId: String(khata._id),
      name: khata.displayName,
      khataId: String(khata._id),
      khataCode: khata.khataCode,
      khataName: khata.displayName,
      officeName: khata.type === 'OFFICE' ? khata.displayName : null,
      bossId: null,
      bossName: null,
      phone: khata.phone ?? '',
      status: khata.status as AccountSearchResult['status'],
      billingResponsibility: null,
      billingMode: khata.type === 'OFFICE' ? khata.billingMode ?? 'MIXED' : null,
      duePaisa: ownLedger ? (bill?.due ?? 0) + opening : 0,
      context: khata.type === 'OFFICE'
        ? `Office · ${khata.billingMode ?? 'MIXED'}`
        : 'Individual',
    });
  }

  for (const boss of bosses) {
    const office = officeById.get(String(boss.khataId));
    if (!office) continue;
    if (!includeOffline && office.status !== 'ACTIVE') continue;
    const bill = bossDues.get(String(boss._id));
    const opening = (bill?.count ?? 0) === 0 ? (boss.openingBalancePaisa ?? 0) : 0;
    rows.push({
      accountType: 'BOSS',
      accountId: String(boss._id),
      name: boss.name,
      khataId: String(boss.khataId),
      khataCode: office.khataCode,
      khataName: office.displayName,
      officeName: office.displayName,
      bossId: String(boss._id),
      bossName: boss.name,
      phone: boss.phone ?? '',
      status: boss.status as AccountSearchResult['status'],
      billingResponsibility: null,
      billingMode: office.billingMode ?? 'MIXED',
      duePaisa: (bill?.due ?? 0) + opening,
      context: `${office.displayName} · Boss`,
    });
  }

  for (const staff of staffs) {
    const office = officeById.get(String(staff.khataId));
    if (!office) continue;
    if (!includeOffline && office.status !== 'ACTIVE') continue;
    const isSelf = (staff.billingResponsibility ?? 'OFFICE') === 'SELF';
    const bill = staffDues.get(String(staff._id));
    const opening = isSelf && (bill?.count ?? 0) === 0 ? (staff.openingBalancePaisa ?? 0) : 0;
    const bossName = staff.bossId ? bossNameById.get(String(staff.bossId)) ?? '' : '';
    rows.push({
      accountType: 'STAFF',
      accountId: String(staff._id),
      name: staff.name,
      khataId: String(staff.khataId),
      khataCode: office.khataCode,
      khataName: office.displayName,
      officeName: office.displayName,
      bossId: staff.bossId ? String(staff.bossId) : null,
      bossName: bossName || null,
      phone: staff.phone ?? '',
      status: staff.status as AccountSearchResult['status'],
      billingResponsibility: isSelf ? 'SELF' : 'OFFICE',
      billingMode: office.billingMode ?? 'MIXED',
      duePaisa: isSelf ? (bill?.due ?? 0) + opening : 0,
      context: `${office.displayName} · ${bossName ? `Boss: ${bossName}` : 'Office pool'} · ${isSelf ? 'Pays personally' : 'Office pays'}`,
    });
  }

  // Exact/prefix name matches first, then offices/individuals before groups.
  const typeRank: Record<AccountType, number> = { OFFICE: 0, INDIVIDUAL: 1, BOSS: 2, STAFF: 3 };
  rows.sort((a, b) => {
    const an = normalizeSearch(a.name);
    const bn = normalizeSearch(b.name);
    const aExact = an === term ? 0 : an.startsWith(term) ? 1 : 2;
    const bExact = bn === term ? 0 : bn.startsWith(term) ? 1 : 2;
    if (aExact !== bExact) return aExact - bExact;
    if (typeRank[a.accountType] !== typeRank[b.accountType]) {
      return typeRank[a.accountType] - typeRank[b.accountType];
    }
    return an.localeCompare(bn);
  });

  return rows.slice(0, limit);
}

export interface LedgerFilters {
  from?: string;
  to?: string;
  itemId?: string;
  bossId?: string;
  staffId?: string;
  consumerId?: string;
}

export interface KhataLedgerSummary {
  orderTotals: { count: number; quantity: number; amountPaisa: number };
  paymentTotals: { count: number; amountPaisa: number; cashPaisa: number; digitalPaisa: number; otherPaisa: number };
  billTotals: {
    count: number;
    billedTotalPaisa: number;
    paidPaisa: number;
    outstandingPaisa: number;
    unpaid: number;
    partiallyPaid: number;
    paid: number;
    overpaid: number;
  };
}

/**
 * Totals for a khata ledger, optionally narrowed to one boss/staff payer or a
 * date/item window. The order and payment tables are paginated; these totals
 * always describe the whole filtered set so the UI never shows a page subtotal
 * as if it were the ledger total.
 */
export async function khataLedgerSummary(id: string, filters: LedgerFilters = {}): Promise<KhataLedgerSummary> {
  const khata = await Khata.findById(id).select('_id').lean();
  if (!khata) throw ApiError.notFound('Khata not found.', 'KHATA_NOT_FOUND');

  const khataId = new mongoose.Types.ObjectId(String(khata._id));
  const dateMatch = {
    ...(filters.from || filters.to
      ? { businessDate: { ...(filters.from ? { $gte: filters.from } : {}), ...(filters.to ? { $lte: filters.to } : {}) } }
      : {}),
  };
  const payerMatch = {
    ...(filters.bossId ? { bossId: new mongoose.Types.ObjectId(filters.bossId) } : {}),
    ...(filters.staffId ? { payerStaffId: new mongoose.Types.ObjectId(filters.staffId) } : {}),
    ...(filters.consumerId ? { consumerId: new mongoose.Types.ObjectId(filters.consumerId) } : {}),
    ...(filters.itemId ? { itemId: new mongoose.Types.ObjectId(filters.itemId) } : {}),
  };

  const paymentDateMatch = {
    ...(filters.from || filters.to
      ? { paymentDate: { ...(filters.from ? { $gte: filters.from } : {}), ...(filters.to ? { $lte: filters.to } : {}) } }
      : {}),
  };

  const [orderAgg, paymentAgg, billAgg] = await Promise.all([
    ConsumptionTransaction.aggregate<{ count: number; quantity: number; amountPaisa: number }>([
      { $match: { khataId, ...payerMatch, ...dateMatch } },
      {
        $group: {
          _id: null,
          count: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$entryType', 'ORDER'] }, { $eq: ['$status', 'ACTIVE'] }] },
                1,
                0,
              ],
            },
          },
          // Signed quantities/totals: REVERSAL rows are negative, so the sums
          // net out exactly as the event log intends.
          quantity: { $sum: '$quantity' },
          amountPaisa: { $sum: '$totalPaisa' },
        },
      },
    ]),
    Payment.aggregate<{ count: number; amountPaisa: number; cash: number; digital: number; other: number }>([
      {
        $match: {
          khataId,
          isVoided: false,
          ...(filters.bossId ? { bossId: new mongoose.Types.ObjectId(filters.bossId) } : {}),
          ...(filters.staffId ? { staffId: new mongoose.Types.ObjectId(filters.staffId) } : {}),
          ...paymentDateMatch,
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          amountPaisa: { $sum: '$amountPaisa' },
          cash: { $sum: { $cond: [{ $eq: ['$method', 'CASH'] }, '$amountPaisa', 0] } },
          digital: { $sum: { $cond: [{ $eq: ['$method', 'DIGITAL'] }, '$amountPaisa', 0] } },
          other: { $sum: { $cond: [{ $eq: ['$method', 'OTHER'] }, '$amountPaisa', 0] } },
        },
      },
    ]),
    Bill.aggregate<{
      count: number;
      billed: number;
      paid: number;
      due: number;
      unpaid: number;
      partiallyPaid: number;
      paidCount: number;
      overpaid: number;
    }>([
      {
        $match: {
          khataId,
          isVoided: false,
          ...(filters.bossId ? { bossId: new mongoose.Types.ObjectId(filters.bossId) } : {}),
          ...(filters.staffId ? { staffId: new mongoose.Types.ObjectId(filters.staffId) } : {}),
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          billed: { $sum: '$totalPayablePaisa' },
          paid: { $sum: '$paidPaisa' },
          due: { $sum: '$duePaisa' },
          unpaid: { $sum: { $cond: [{ $eq: ['$status', 'UNPAID'] }, 1, 0] } },
          partiallyPaid: { $sum: { $cond: [{ $eq: ['$status', 'PARTIALLY_PAID'] }, 1, 0] } },
          paidCount: { $sum: { $cond: [{ $eq: ['$status', 'PAID'] }, 1, 0] } },
          overpaid: { $sum: { $cond: [{ $eq: ['$status', 'OVERPAID'] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const order = orderAgg[0];
  const pay = paymentAgg[0];
  const bill = billAgg[0];

  return {
    orderTotals: {
      count: order?.count ?? 0,
      quantity: order?.quantity ?? 0,
      amountPaisa: order?.amountPaisa ?? 0,
    },
    paymentTotals: {
      count: pay?.count ?? 0,
      amountPaisa: pay?.amountPaisa ?? 0,
      cashPaisa: pay?.cash ?? 0,
      digitalPaisa: pay?.digital ?? 0,
      otherPaisa: pay?.other ?? 0,
    },
    billTotals: {
      count: bill?.count ?? 0,
      billedTotalPaisa: bill?.billed ?? 0,
      paidPaisa: bill?.paid ?? 0,
      outstandingPaisa: bill?.due ?? 0,
      unpaid: bill?.unpaid ?? 0,
      partiallyPaid: bill?.partiallyPaid ?? 0,
      paid: bill?.paidCount ?? 0,
      overpaid: bill?.overpaid ?? 0,
    },
  };
}
