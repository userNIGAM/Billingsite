/**
 * Seeds the khaja menu items (Item catalog) for the new canteen database.
 *
 *   npm run seed:khaja-items
 *
 * Idempotent: items are matched by their normalized name (`searchName`), so a
 * rerun updates names, categories, serving labels and prices in place and
 * never duplicates a product. Existing item `_id`s are preserved, so any order
 * that already references an item stays valid.
 *
 * Safety: this script only writes to the new `canteen_khata` database and
 * refuses the old `9r6azur` Atlas cluster. It never prints the connection URI.
 *
 * All Rs. values are converted to integer paisa (1 NPR = 100 paisa).
 */
import mongoose from 'mongoose';
import { env } from '../config/env';
import '../models';
import { Item } from '../models/item.model';
import { normalizeSearch } from '../utils/pagination';
import { normalizeServings, deriveLegacyFromServings } from '../services/serving.util';

const APPROVED_DATABASE = 'canteen_khata';
const OLD_CLUSTER_MARKER = '9r6azur';

function rs(rupees: number): number {
  return Math.round(rupees * 100);
}

interface SeedServing {
  label: string;
  unit: string;
  pricePaisa: number;
}

interface SeedItem {
  name: string;
  category: string;
  servings: SeedServing[];
}

const FOOD = 'Food';
const DRINKS = 'Drinks';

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

/** A single unit-priced product (piece, cup, bottle, ...). */
function one(label: string, unit: string, rupees: number): SeedServing[] {
  return [{ label, unit, pricePaisa: rs(rupees) }];
}

const KHAJA_ITEMS: SeedItem[] = [
  // ---- Khana ----
  { name: 'Khana', category: FOOD, servings: fullPlate(150) },
  { name: 'Chicken Khana', category: FOOD, servings: fullPlate(200) },
  { name: 'Special Chicken Khana', category: FOOD, servings: fullPlate(250) },
  { name: 'Mutton Khana', category: FOOD, servings: fullPlate(350) },
  { name: 'Special Mutton Khana', category: FOOD, servings: fullPlate(450) },

  // ---- Eggs ----
  { name: 'Raw Egg', category: FOOD, servings: one('Per Piece', 'piece', 20) },
  { name: 'Boiled Egg', category: FOOD, servings: one('Per Piece', 'piece', 40) },
  { name: 'Omlette', category: FOOD, servings: one('Per Egg', 'egg', 40) },

  // ---- Chau Chau ----
  { name: 'Raw Chau Chau', category: FOOD, servings: one('Per Packet', 'packet', 20) },
  { name: 'Boiled Chau Chau', category: FOOD, servings: fullPlate(50) },
  { name: 'Fry Chau Chau', category: FOOD, servings: fullPlate(50) },
  { name: 'Egg Boiled Chau Chau', category: FOOD, servings: fullPlate(90) },
  { name: 'Egg Fry Chau Chau', category: FOOD, servings: fullPlate(90) },

  // ---- Chana / Chola ----
  { name: 'Chola', category: FOOD, servings: fullPlate(50) },
  { name: 'Chola Nimki', category: FOOD, servings: fullPlate(50) },
  { name: 'Chola Murai', category: FOOD, servings: fullPlate(50) },
  { name: 'Chana', category: FOOD, servings: fullPlate(50) },
  { name: 'Chana Nimki', category: FOOD, servings: fullPlate(50) },
  { name: 'Half Chana', category: FOOD, servings: fullPlate(30) },
  { name: 'Chana Murai', category: FOOD, servings: fullPlate(50) },


  // ---- Half / full plates ----
  { name: 'Veg Thuppa', category: FOOD, servings: halfFull(50, 80) },
  { name: 'Chicken Thuppa', category: FOOD, servings: halfFull(80, 120) },
  { name: 'Veg Chowmein', category: FOOD, servings: halfFull(50, 80) },
  { name: 'Chicken Chowmein', category: FOOD, servings: halfFull(80, 140) },
  { name: 'Veg Pasta', category: FOOD, servings: halfFull(50, 80) },
  { name: 'Chicken Pasta', category: FOOD, servings: halfFull(80, 120) },
  { name: 'Veg Momo', category: FOOD, servings: halfFull(50, 80) },
  { name: 'Veg Fry Rice', category: FOOD, servings: halfFull(50, 80) },
  { name: 'Chicken Fry Rice', category: FOOD, servings: halfFull(80, 120) },
  { name: 'Chatpate', category: FOOD, servings: halfFull(50, 80) },

  // ---- Hot drinks ----
  { name: 'Milk Tea', category: DRINKS, servings: one('1 Cup', 'cup', 20) },
  { name: 'Black Tea', category: DRINKS, servings: one('1 Cup', 'cup', 20) },
  { name: 'Lemon Tea', category: DRINKS, servings: one('1 Cup', 'cup', 20) },
  { name: 'Double Milk Tea', category: DRINKS, servings: one('1 Cup', 'cup', 40) },
  { name: 'Milk Coffee', category: DRINKS, servings: one('1 Cup', 'cup', 80) },
  { name: 'Black Coffee', category: DRINKS, servings: one('1 Cup', 'cup', 40) },

  // ---- Cold drinks ----
  { name: 'Water', category: DRINKS, servings: one('1 Litre', 'bottle', 30) },
  { name: 'Coke', category: DRINKS, servings: one('1 Piece', 'piece', 60) },
  { name: 'Sprite', category: DRINKS, servings: one('1 Piece', 'piece', 60) },
  { name: 'Fanta', category: DRINKS, servings: one('1 Piece', 'piece', 60) },
  { name: 'Mirinda', category: DRINKS, servings: one('1 Piece', 'piece', 60) },
  { name: 'Dew', category: DRINKS, servings: one('1 Piece', 'piece', 60) },
  { name: 'Pepsi', category: DRINKS, servings: one('1 Piece', 'piece', 60) },
  { name: 'Slice', category: DRINKS, servings: one('1 Piece', 'piece', 60) },
];

function parseTarget(uri: string): { host: string; database: string } {
  const match = uri.match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?#]+)(?:\/([^?#]*))?/i);
  const database = match?.[2]?.split('/')[0] ?? '';
  if (!match || !database) {
    throw new Error('MONGODB_URI must include an explicit database name.');
  }
  return { host: match[1].toLowerCase(), database };
}

function assertApprovedTarget(uri: string): string {
  if (uri.toLowerCase().includes(OLD_CLUSTER_MARKER)) {
    throw new Error('Refusing to seed items on the old cluster.');
  }
  if (env.nodeEnv === 'production') {
    throw new Error('Refusing to seed items with NODE_ENV=production.');
  }
  const { database } = parseTarget(uri);
  if (database !== APPROVED_DATABASE) {
    throw new Error(`Refusing to seed items into "${database}"; expected "${APPROVED_DATABASE}".`);
  }
  return database;
}

async function upsertItem(spec: SeedItem): Promise<'created' | 'updated'> {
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
    return 'updated';
  }

  await Item.create({
    name: spec.name,
    searchName,
    category: spec.category,
    servings,
    servingMode: legacy.servingMode,
    sellingPricePaisa: legacy.sellingPricePaisa,
    halfPlatePricePaisa: legacy.halfPlatePricePaisa,
    unit: legacy.unit,
    isActive: true,
    description: '',
    createdBy: null,
  });
  return 'created';
}

async function verify(): Promise<string[]> {
  const problems: string[] = [];
  for (const spec of KHAJA_ITEMS) {
    const expected = normalizeServings(spec.servings);
    const doc = await Item.findOne({ searchName: normalizeSearch(spec.name) }).lean();
    if (!doc) {
      problems.push(`${spec.name}: missing`);
      continue;
    }
    const actual = (doc.servings ?? []).map((serving) => ({
      label: serving.label,
      unit: serving.unit ?? '',
      pricePaisa: serving.pricePaisa,
    }));
    if (
      doc.category !== spec.category
      || actual.length !== expected.length
      || actual.some((serving, index) =>
        serving.label !== expected[index].label
        || serving.unit !== expected[index].unit
        || serving.pricePaisa !== expected[index].pricePaisa)
    ) {
      problems.push(`${spec.name}: stored serving or category does not match the seed`);
    }
  }
  return problems;
}

async function main(): Promise<void> {
  const database = assertApprovedTarget(env.mongodbUri);
  await mongoose.connect(env.mongodbUri);
  try {
    // eslint-disable-next-line no-console
    console.log(`Target database: ${database}`);

    let created = 0;
    let updated = 0;
    for (const spec of KHAJA_ITEMS) {
      if (await upsertItem(spec) === 'created') created += 1;
      else updated += 1;
    }

    const problems = await verify();
    if (problems.length > 0) {
      throw new Error(`Khaja item verification failed:\n${problems.join('\n')}`);
    }

    // eslint-disable-next-line no-console
    console.log(`Khaja items ready: ${created} created, ${updated} updated, ${KHAJA_ITEMS.length} total.`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  // eslint-disable-next-line no-console
  console.error(error instanceof Error ? error.message : 'Khaja item seed failed.');
  process.exitCode = 1;
});
