/**
 * Seeds the complete canteen product catalog.
 *
 *   npm run seed:catalog
 *
 * This is the ONLY way the initial menu is created; the frontend loads items
 * from the API, so no product name is hardcoded in a component. Every product
 * uses the existing unified `Item` model and its flexible `servings` list — no
 * new collection or ordering system is introduced.
 *
 * Idempotency: items are upserted by their normalized name (`searchName`), so
 * rerunning the seed updates the catalog in place and never duplicates a
 * product. Existing orders, bills, payments, khata balances and historical
 * price snapshots are never touched — transactions store their own
 * `unitPricePaisa` snapshot and reference the item by the stable `_id` we keep.
 *
 * All Rs. values are converted to integer paisa (1 NPR = 100 paisa).
 */
import mongoose from 'mongoose';
import { env } from '../config/env';
import '../models';
import { Item } from '../models/item.model';
import { normalizeSearch } from '../utils/pagination';
import { normalizeServings, deriveLegacyFromServings } from '../services/serving.util';

function rs(rupees: number): number {
  return Math.round(rupees * 100);
}

interface SeedServing {
  label: string;
  unit: string;
  pricePaisa: number;
  isManualPrice?: boolean;
}

interface SeedItem {
  name: string;
  category: string;
  servings: SeedServing[];
}

const FOOD = 'Food';
const DRINKS = 'Drinks';
const SMOKING = 'Smoking & Tobacco';

/** A dish sold as a half plate and a full plate. */
function halfFull(halfRupees: number, fullRupees: number): SeedServing[] {
  return [
    { label: 'Half Plate', unit: 'plate', pricePaisa: rs(halfRupees) },
    { label: 'Full Plate', unit: 'plate', pricePaisa: rs(fullRupees) },
  ];
}

/** A dish sold only as a full plate. */
function fullPlate(rupees: number): SeedServing[] {
  return [{ label: 'Full Plate', unit: 'plate', pricePaisa: rs(rupees) }];
}

/** A single configurable option (a size, a variant, or a unit-priced product). */
function one(label: string, unit: string, rupees: number): SeedServing[] {
  return [{ label, unit, pricePaisa: rs(rupees) }];
}

const CATALOG: SeedItem[] = [
  // ---- 1. Food: half plate + full plate ----
  { name: 'Veg Chowmein', category: FOOD, servings: halfFull(50, 80) },
  { name: 'Chicken Chowmein', category: FOOD, servings: halfFull(80, 140) },
  { name: 'Egg Chowmein', category: FOOD, servings: halfFull(90, 120) },
  { name: 'Mix Chowmein (Egg and Chicken)', category: FOOD, servings: halfFull(120, 170) },
  // Pasta mirrors the matching chowmein half/full prices exactly.
  { name: 'Veg Pasta', category: FOOD, servings: halfFull(50, 80) },
  { name: 'Chicken Pasta', category: FOOD, servings: halfFull(80, 140) },
  { name: 'Egg Pasta', category: FOOD, servings: halfFull(90, 120) },
  { name: 'Mix Pasta (Egg and Chicken)', category: FOOD, servings: halfFull(120, 170) },
  { name: 'Samosa', category: FOOD, servings: halfFull(25, 50) },
  { name: 'Chatpate', category: FOOD, servings: halfFull(50, 70) },
  { name: 'Veg Momo', category: FOOD, servings: halfFull(40, 80) },
  { name: 'Chicken Momo', category: FOOD, servings: halfFull(50, 120) },
  { name: 'Veg Thuppa', category: FOOD, servings: halfFull(50, 80) },
  { name: 'Chicken Thuppa', category: FOOD, servings: halfFull(80, 120) },
  { name: 'Egg Thuppa', category: FOOD, servings: fullPlate(90) },
  { name: 'Chicken Momo Jhol', category: FOOD, servings: fullPlate(150) },
  { name: 'Fry Rice', category: FOOD, servings: fullPlate(80) },
  { name: 'Veg Fry Rice', category: FOOD, servings: fullPlate(80) },
  { name: 'Chicken Fry Rice', category: FOOD, servings: halfFull(80, 140) },

  // ---- 2. Food: full plate only ----
  { name: 'Chana', category: FOOD, servings: fullPlate(50) },
  { name: 'Chana Nimki', category: FOOD, servings: fullPlate(50) },
  { name: 'Chola', category: FOOD, servings: fullPlate(50) },
  { name: 'Chola Nimki', category: FOOD, servings: fullPlate(50) },
  { name: 'Chana Murai', category: FOOD, servings: fullPlate(50) },
  { name: 'Chana Murai Small', category: FOOD, servings: fullPlate(30) },
  { name: 'Chola Murai', category: FOOD, servings: fullPlate(50) },
  { name: 'Chana Cheura', category: FOOD, servings: fullPlate(50) },
  { name: 'Dahi Cheura', category: FOOD, servings: fullPlate(100) },
  { name: 'Dahi', category: FOOD, servings: one('Per Bowl', 'bowl', 50) },
  { name: 'Veg Khana', category: FOOD, servings: fullPlate(150) },
  { name: 'Chicken Khana', category: FOOD, servings: fullPlate(200) },
  { name: 'Chicken', category: FOOD, servings: fullPlate(50) },
  { name: 'Chana Egg', category: FOOD, servings: fullPlate(90) },
  { name: 'Chola Egg', category: FOOD, servings: fullPlate(90) },
  { name: 'Chana Nimki Egg', category: FOOD, servings: fullPlate(90) },
  { name: 'Chola Nimki Egg', category: FOOD, servings: fullPlate(90) },
  { name: 'Current Noodles', category: FOOD, servings: fullPlate(80) },
  { name: 'Egg Current Noodles', category: FOOD, servings: fullPlate(120) },
  { name: 'Chicken Current Noodles', category: FOOD, servings: fullPlate(130) },
  { name: 'Mix Current Noodles (Egg and Chicken)', category: FOOD, servings: fullPlate(170) },
  { name: 'Chau Chau Soup', category: FOOD, servings: fullPlate(50) },
  { name: 'Chau Chau Fry', category: FOOD, servings: fullPlate(50) },
  { name: 'Chau Chau 2 Fry Egg', category: FOOD, servings: fullPlate(100) },
  { name: 'Egg Chau Chau Fry', category: FOOD, servings: fullPlate(90) },
  // Two eggs + fry rice: Rs 80 + Rs 50, as specified in the Nov-22..27 ledger.
  { name: 'Egg Fry Rice', category: FOOD, servings: one('2 Eggs', 'plate', 130) },
  { name: 'Biscuit', category: FOOD, servings: one('Per Piece', 'piece', 10) },

  // ---- 3. Eggs: unit-priced (the order quantity is the piece/egg count) ----
  { name: 'Boiled Egg', category: FOOD, servings: one('Per Piece', 'piece', 40) },
  { name: 'Omlette', category: FOOD, servings: one('Per Egg', 'egg', 40) },

  // ---- 4. Drinks ----
  {
    name: 'Tea',
    category: DRINKS,
    servings: [
      { label: 'Milk', unit: 'cup', pricePaisa: rs(20) },
      { label: 'Black', unit: 'cup', pricePaisa: rs(15) },
      { label: 'Lemon', unit: 'cup', pricePaisa: rs(20) },
    ],
  },
  {
    name: 'Coffee',
    category: DRINKS,
    servings: [
      { label: 'Milk', unit: 'cup', pricePaisa: rs(80) },
      { label: 'Black', unit: 'cup', pricePaisa: rs(40) },
    ],
  },
  { name: 'Dudh', category: DRINKS, servings: one('1 Cup', 'cup', 30) },
  { name: 'Water Bottle', category: DRINKS, servings: one('1 Litre', 'bottle', 30) },
  { name: 'Coke', category: DRINKS, servings: one('1 piece', 'piece', 60) },
  { name: 'Sprite', category: DRINKS, servings: one('1 piece', 'piece', 60) },
  { name: 'Fanta', category: DRINKS, servings: one('1 piece', 'piece', 60) },
  { name: 'Mirinda', category: DRINKS, servings: one('1 piece', 'piece', 60) },
  { name: 'Dew', category: DRINKS, servings: one('1 piece', 'piece', 60) },
  { name: 'Pepsi', category: DRINKS, servings: one('1 piece', 'piece', 60) },
  { name: 'Redbull', category: DRINKS, servings: one('1 piece', 'piece', 140) },

  // ---- 5. Smoking & Tobacco (per piece) ----
  { name: 'Khukuri', category: SMOKING, servings: one('Per Piece', 'piece', 15) },
  { name: 'Sikhar Ice', category: SMOKING, servings: one('Per Piece', 'piece', 20) },
  { name: 'Surya', category: SMOKING, servings: one('Per Piece', 'piece', 25) },
  { name: 'Bhola', category: SMOKING, servings: one('Per Piece', 'piece', 5) },
  { name: 'Parag', category: SMOKING, servings: one('Per Piece', 'piece', 5) },
  // Variable-price khaja: amount is entered at order time (remainder / as-stated).
  { name: 'Khaja', category: FOOD, servings: [{ label: 'Khaja', unit: 'plate', pricePaisa: 0, isManualPrice: true }] },
];

interface UpsertResult {
  name: string;
  created: boolean;
}

/**
 * Products renamed after the first seed. Renaming in place (rather than through
 * the upsert key) preserves each item's `_id`, so any order/bill that already
 * references it stays valid. Idempotent: once renamed the old key is gone.
 */
const RENAMES: Array<{ from: string; to: string }> = [
  { from: 'Chana Aanda', to: 'Chana Egg' },
  { from: 'Chola Anda', to: 'Chola Egg' },
  { from: 'Chana Nimki Anda', to: 'Chana Nimki Egg' },
  { from: 'Chola Nimki Anda', to: 'Chola Nimki Egg' },
  { from: 'Current', to: 'Current Noodles' },
  { from: 'Anda Current', to: 'Egg Current Noodles' },
  { from: 'Chicken Current', to: 'Chicken Current Noodles' },
  { from: 'Mix Current (Egg and Chicken)', to: 'Mix Current Noodles (Egg and Chicken)' },
];

async function applyRenames(): Promise<number> {
  let renamed = 0;
  for (const { from, to } of RENAMES) {
    const fromKey = normalizeSearch(from);
    const toKey = normalizeSearch(to);
    const doc = await Item.findOne({ searchName: fromKey });
    if (!doc) continue;
    const clash = await Item.findOne({ searchName: toKey });
    if (clash && String(clash._id) !== String(doc._id)) continue;
    doc.name = to;
    doc.searchName = toKey;
    await doc.save();
    renamed += 1;
  }
  return renamed;
}

async function upsertItem(spec: SeedItem): Promise<UpsertResult> {
  const servings = normalizeServings(spec.servings);
  const legacy = deriveLegacyFromServings(servings);
  const searchName = normalizeSearch(spec.name);

  const existing = await Item.findOne({ searchName });
  if (existing) {
    existing.name = spec.name;
    existing.category = spec.category;
    // `set` (not direct assignment) keeps Mongoose's DocumentArray typing happy.
    existing.set('servings', servings);
    existing.servingMode = legacy.servingMode;
    existing.sellingPricePaisa = legacy.sellingPricePaisa;
    existing.halfPlatePricePaisa = legacy.halfPlatePricePaisa;
    existing.unit = legacy.unit;
    existing.isActive = true;
    await existing.save();
    return { name: spec.name, created: false };
  }

  await Item.create({
    name: spec.name,
    searchName,
    category: spec.category,
    servings,
    servingMode: legacy.servingMode,
    sellingPricePaisa: legacy.sellingPricePaisa,
    halfPlatePricePaisa: legacy.halfPlatePricePaisa,
    costPricePaisa: null,
    unit: legacy.unit,
    isActive: true,
    description: '',
    createdBy: null,
  });
  return { name: spec.name, created: true };
}

/** Re-reads every catalog item and asserts it matches the specification. */
async function verify(): Promise<string[]> {
  const problems: string[] = [];
  for (const spec of CATALOG) {
    const expected = normalizeServings(spec.servings);
    const doc = await Item.findOne({ searchName: normalizeSearch(spec.name) }).lean();
    if (!doc) {
      problems.push(`${spec.name}: missing`);
      continue;
    }
    if (doc.category !== spec.category) {
      problems.push(`${spec.name}: category "${doc.category}" != "${spec.category}"`);
    }
    const actual = (doc.servings ?? []).map((s) => ({
      label: s.label,
      unit: s.unit ?? '',
      pricePaisa: s.pricePaisa,
    }));
    if (actual.length !== expected.length) {
      problems.push(`${spec.name}: ${actual.length} serving(s) != ${expected.length}`);
      continue;
    }
    for (let i = 0; i < expected.length; i += 1) {
      if (
        actual[i].label !== expected[i].label ||
        actual[i].unit !== expected[i].unit ||
        actual[i].pricePaisa !== expected[i].pricePaisa
      ) {
        problems.push(
          `${spec.name}: option ${i + 1} is ${JSON.stringify(actual[i])} but expected ${JSON.stringify(expected[i])}`
        );
      }
    }
  }
  return problems;
}

async function main(): Promise<void> {
  await mongoose.connect(env.mongodbUri);
  try {
    // eslint-disable-next-line no-console
    console.log('Database:', mongoose.connection.db!.databaseName);

    const renamed = await applyRenames();
    if (renamed > 0) {
      // eslint-disable-next-line no-console
      console.log(`Renamed ${renamed} existing item(s) in place.`);
    }

    let created = 0;
    let updated = 0;
    for (const spec of CATALOG) {
      const result = await upsertItem(spec);
      if (result.created) created += 1;
      else updated += 1;
    }

    const variantCount = CATALOG.reduce((sum, item) => sum + item.servings.length, 0);
    // eslint-disable-next-line no-console
    console.log(
      `Catalog seeded: ${created} created, ${updated} updated, ` +
        `${CATALOG.length} products, ${variantCount} serving/variant configurations.`
    );

    const problems = await verify();
    if (problems.length > 0) {
      // eslint-disable-next-line no-console
      console.error('Verification failed:');
      for (const problem of problems) {
        // eslint-disable-next-line no-console
        console.error(' -', problem);
      }
      process.exitCode = 1;
      return;
    }
    // eslint-disable-next-line no-console
    console.log('Verification passed: every product, unit and price matches the specification.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  // eslint-disable-next-line no-console
  console.error('Catalog seed failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
