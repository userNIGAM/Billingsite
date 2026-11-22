/**
 * Seeds ONLY the khaja orders listed for 2026-11-20 that were missing from the
 * ledger. It never deletes, edits or voids any existing data.
 *
 *   npm run seed:khaja-2026-11-20
 *
 * Every line goes through the normal `recordConsumption` engine, so prices are
 * read from the live catalog, the daily read model, transaction codes and the
 * audit trail are all written exactly as they are for UI orders.
 *
 * Idempotent: each line carries a unique marker in `notes`; re-running skips
 * lines that are already present and only adds the missing ones.
 */
import mongoose from 'mongoose';
import { env } from '../config/env';
import '../models';
import { Khata } from '../models/khata.model';
import { Boss } from '../models/boss.model';
import { Staff } from '../models/staff.model';
import { Item } from '../models/item.model';
import { Admin } from '../models/admin.model';
import { ConsumptionTransaction } from '../models/consumptionTransaction.model';
import { recordConsumption } from '../services/consumption.service';
import { resolveOrderServing, effectiveServings, type ServingSize } from '../services/serving.util';
import { normalizeSearch } from '../utils/pagination';
import type { ConsumerType } from '../services/customer.service';
import type { CurrentAdmin } from '../middleware/auth';

const BUSINESS_DATE = '2026-11-20';
const MARKER = 'seed:khaja-2026-11-20:';

interface SeedLine {
  key: string;
  consumerType: ConsumerType;
  /** Exact consumer name in the DB (boss/staff names are unique inside their office). */
  consumer: string;
  /** Office khata that owns a BOSS or STAFF consumer. */
  office?: string;
  /** Exact catalog item name. */
  item: string;
  /** Plate size, for items configured with half/full plates. */
  servingSize?: ServingSize;
  /** Exact serving label, for multi-option items such as Tea ("Milk"). */
  servingLabel?: string;
  qty: number;
}

/**
 * The order as written by the owner, resolved to the khata name system:
 *  - a name on its own is an INDIVIDUAL khata;
 *  - "office only" orders (Inter, Grand) go on the OFFICE ledger;
 *  - "office + boss/staff" orders go on that BOSS/STAFF payer inside the office.
 */
const LINES: SeedLine[] = [
  // kedar sir (HK manpower) — chana murai
  { key: 'kedar-chola-murai', consumerType: 'BOSS', office: 'HK Manpower', consumer: 'Kedar Sir', item: 'Chola murai', qty: 1 },

  // bibek bhai — tea 1, surya 1
  { key: 'bibek-tea', consumerType: 'INDIVIDUAL', consumer: 'Bibek Bhai', item: 'Tea', servingLabel: 'Milk', qty: 1 },
  { key: 'bibek-surya', consumerType: 'INDIVIDUAL', consumer: 'Bibek Bhai', item: 'Surya', qty: 1 },

  // sharon asmit — chola murai 1
  { key: 'asmit-chola-murai', consumerType: 'STAFF', office: 'Sharon', consumer: 'Asmit', item: 'Chola murai', qty: 1 },

  // prashant — sikhar 1
  { key: 'prashant-sikhar', consumerType: 'INDIVIDUAL', consumer: 'Prashant Bhattarai', item: 'Sikhar Ice', qty: 1 },

  // dipak tiwari — surya 2
  { key: 'dipak-tiwari-surya', consumerType: 'INDIVIDUAL', consumer: 'Dipak Tiwari', item: 'Surya', qty: 2 },

  // siddha global — tea 1, chicken momo full, chicken chowmein half, egg chowmein half
  { key: 'siddha-tea', consumerType: 'BOSS', office: 'Siddha Global', consumer: 'Santosh', item: 'Tea', servingLabel: 'Milk', qty: 1 },
  { key: 'siddha-chicken-momo-full', consumerType: 'BOSS', office: 'Siddha Global', consumer: 'Santosh', item: 'Chicken Momo', servingSize: 'FULL', qty: 1 },
  { key: 'siddha-chicken-chowmein-half', consumerType: 'BOSS', office: 'Siddha Global', consumer: 'Santosh', item: 'Chicken Chowmein', servingSize: 'HALF', qty: 1 },
  { key: 'siddha-egg-chowmein-half', consumerType: 'BOSS', office: 'Siddha Global', consumer: 'Santosh', item: 'Egg Chowmein', servingSize: 'HALF', qty: 1 },

  // kushan(a) rai — veg khana 1, (ro)ti half
  { key: 'kushal-veg-khana', consumerType: 'INDIVIDUAL', consumer: 'Kushal Rai', item: 'Veg Khana', qty: 1 },
  { key: 'kushal-roti-half', consumerType: 'INDIVIDUAL', consumer: 'Kushal Rai', item: 'Roti', servingSize: 'HALF', qty: 1 },

  // inter — thuppa (Veg Thuppa half × 1)
  { key: 'inter-veg-thuppa-half', consumerType: 'OFFICE', consumer: 'Inter', item: 'Veg Thuppa', servingSize: 'HALF', qty: 1 },

  // AS — chola nimki full, chola nimki half (only Full Plate exists in the
  // catalog, so the "half" line is charged at the DB's Full Plate price), thuppa half
  { key: 'as-chola-nimki-full', consumerType: 'BOSS', office: 'AS', consumer: 'Pawan Bhai', item: 'Chola Nimki', servingSize: 'FULL', qty: 1 },
  { key: 'as-chola-nimki-half', consumerType: 'BOSS', office: 'AS', consumer: 'Pawan Bhai', item: 'Chola Nimki', servingSize: 'FULL', qty: 1 },
  { key: 'as-veg-thuppa-half', consumerType: 'BOSS', office: 'AS', consumer: 'Pawan Bhai', item: 'Veg Thuppa', servingSize: 'HALF', qty: 1 },

  // global — bhola 4
  { key: 'global-bhola', consumerType: 'INDIVIDUAL', consumer: 'Global', item: 'Bhola', qty: 4 },

  // manish adhikari — tea 1
  { key: 'manish-tea', consumerType: 'INDIVIDUAL', consumer: 'Manish Adhikari', item: 'Tea', servingLabel: 'Milk', qty: 1 },

  // tika (Grand) — tea 1
  { key: 'tika-tea', consumerType: 'STAFF', office: 'Grand', consumer: 'Tika Grand', item: 'Tea', servingLabel: 'Milk', qty: 1 },

  // anmol — tea 1
  { key: 'anmol-tea', consumerType: 'INDIVIDUAL', consumer: 'Anmol', item: 'Tea', servingLabel: 'Milk', qty: 1 },

  // grand — tea 7, (chow)mein half
  { key: 'grand-tea', consumerType: 'OFFICE', consumer: 'Grand', item: 'Tea', servingLabel: 'Milk', qty: 7 },
  { key: 'grand-veg-chowmein-half', consumerType: 'OFFICE', consumer: 'Grand', item: 'Veg Chowmein', servingSize: 'HALF', qty: 1 },
];

async function consumerId(line: SeedLine): Promise<string> {
  const nameKey = normalizeSearch(line.consumer);
  if (line.consumerType === 'INDIVIDUAL' || line.consumerType === 'OFFICE') {
    const khata = await Khata.findOne({ searchName: nameKey }).lean();
    if (!khata) throw new Error(`${line.key}: khata "${line.consumer}" not found`);
    const expected = line.consumerType === 'OFFICE' ? 'OFFICE' : 'INDIVIDUAL';
    if (khata.type !== expected) throw new Error(`${line.key}: "${line.consumer}" is ${khata.type}, not ${expected}`);
    return String(khata._id);
  }

  if (!line.office) throw new Error(`${line.key}: office missing for ${line.consumerType} consumer`);
  const office = await Khata.findOne({ searchName: normalizeSearch(line.office), type: 'OFFICE' }).lean();
  if (!office) throw new Error(`${line.key}: office "${line.office}" not found`);

  if (line.consumerType === 'BOSS') {
    const boss = await Boss.findOne({ searchName: nameKey, khataId: office._id }).lean();
    if (!boss) throw new Error(`${line.key}: boss "${line.consumer}" not found in ${line.office}`);
    return String(boss._id);
  }

  const staff = await Staff.findOne({ searchName: nameKey, khataId: office._id }).lean();
  if (!staff) throw new Error(`${line.key}: staff "${line.consumer}" not found in ${line.office}`);
  return String(staff._id);
}

async function main(): Promise<void> {
  await mongoose.connect(env.mongodbUri, { connectTimeoutMS: 120000, serverSelectionTimeoutMS: 120000 });
  try {
    const adminDoc = await Admin.findOne({ role: 'ADMIN' }).lean() ?? await Admin.findOne().lean();
    const admin: CurrentAdmin = {
      adminId: adminDoc ? String(adminDoc._id) : new mongoose.Types.ObjectId().toString(),
      adminName: adminDoc ? String(adminDoc.name) : '2026-11-20 khaja seed',
      ip: 'seed-script',
      userAgent: 'seed:khaja-2026-11-20',
    };

    let added = 0;
    let skipped = 0;
    let addedPaisa = 0;

    for (const line of LINES) {
      const notes = `${MARKER}${line.key}`;
      if (await ConsumptionTransaction.exists({ businessDate: BUSINESS_DATE, notes, entryType: 'ORDER', status: 'ACTIVE' })) {
        skipped += 1;
        // eslint-disable-next-line no-console
        console.log(`SKIP  ${line.key} (already seeded)`);
        continue;
      }

      const item = await Item.findOne({ searchName: normalizeSearch(line.item) }).lean();
      if (!item) throw new Error(`${line.key}: item "${line.item}" not found in the catalog`);

      let servingKey: string | undefined;
      if (line.servingLabel) {
        const option = effectiveServings(item).find(
          (o) => o.label.toLowerCase() === (line.servingLabel ?? '').toLowerCase()
        );
        if (!option) throw new Error(`${line.key}: item "${line.item}" has no serving "${line.servingLabel}"`);
        servingKey = option.key;
      }

      const serving = resolveOrderServing(item, { servingKey, servingSize: line.servingSize });
      const result = await recordConsumption(
        {
          consumerType: line.consumerType,
          consumerId: await consumerId(line),
          itemId: String(item._id),
          servingKey: serving.servingKey,
          quantity: line.qty,
          businessDate: BUSINESS_DATE,
          notes,
        },
        admin
      );

      added += 1;
      addedPaisa += result.totalPaisa;
      // eslint-disable-next-line no-console
      console.log(
        `ADD   ${line.key} | ${result.consumerName} (${result.context}) | ${result.itemName} ${result.servingLabel} x${line.qty} = Rs ${(result.totalPaisa / 100).toFixed(2)} | ${result.transactionCode}`
      );
    }

    const seeded = await ConsumptionTransaction.find({ businessDate: BUSINESS_DATE, notes: { $regex: `^${MARKER}` } }).lean();
    // eslint-disable-next-line no-console
    console.log(
      `\nDone. Added ${added} line(s) (Rs ${(addedPaisa / 100).toFixed(2)}), skipped ${skipped}; ` +
        `${seeded.length} seeded line(s) now on ${BUSINESS_DATE}. No other data was changed.`
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  // eslint-disable-next-line no-console
  console.error('Seed failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
