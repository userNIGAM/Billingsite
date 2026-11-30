/**
 * Seeds the paper-ledger khaja orders for 22..27 Nov 2026.
 *
 *   npm run seed:khaja-nov -- --dry-run   # resolve + cross-check, write nothing
 *   npm run seed:khaja-nov                # void conflicts and insert the orders
 *   npm run seed:khaja-nov -- --resume    # finish a partially completed run
 *
 * Prerequisite: `npm run seed:catalog` — the script resolves every item by its
 * configured name and refuses to guess a price. The new items introduced by
 * this ledger (Chana Murai, Egg Fry Rice, Chicken Momo Jhol, ...) are part of
 * seed/catalog.ts.
 *
 * Conventions from the source note:
 *   - `and` separates dates, `,` separates items on the same date.
 *   - The first block is 22 Nov; blocks then run through 27 Nov.
 *   - A trailing `= Rs` value is the customer's own daily total; it is used
 *     ONLY to cross-check the catalog-computed amount, never as a price.
 *   - An unqualified item is a full plate; `half` selects the half option.
 *
 * Idempotency: every inserted order carries a source tag in `notes`. A second
 * run detects the tag and exits without inserting anything.
 */
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db';
import '../models';
import { Khata } from '../models/khata.model';
import { Boss } from '../models/boss.model';
import { Staff } from '../models/staff.model';
import { Item } from '../models/item.model';
import { Bill } from '../models/bill.model';
import { ConsumptionTransaction } from '../models/consumptionTransaction.model';
import { Admin } from '../models/admin.model';
import { normalizeSearch } from '../utils/pagination';
import { effectiveServings, resolveOrderServing, type ServingSize } from '../services/serving.util';
import { recordConsumption, voidConsumption } from '../services/consumption.service';
import { resolveConsumer, type ConsumerType } from '../services/customer.service';
import { nextKhataCode } from '../services/counter.service';

const TAG = 'seed:khaja-2026-11-22..27';
const DATES = ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'] as const;

type Line = [item: string, quantity?: number, serving?: ServingSize];
interface Day {
  date: string;
  lines: Line[];
  /** Customer-written total (rupees), for cross-checking only. */
  writtenTotal?: number;
}
interface Person {
  key: string;
  consumerType: ConsumerType;
  name: string;
  office?: string;
  days: Day[];
}

const d = (index: number, lines: Line[], writtenTotal?: number): Day => ({
  date: DATES[index],
  lines,
  ...(writtenTotal === undefined ? {} : { writtenTotal }),
});

const LEDGER: Person[] = [
  {
    key: 'kedarsir', consumerType: 'BOSS', name: 'Kedar Sir', office: 'HK Manpower',
    days: [
      d(0, [['Chana Murai', 1]]),
      d(1, [['Chana Murai', 1]]),
      d(2, [['Chatpate', 1]]),
      d(3, [['Veg Momo', 1]]),
      d(4, [['Chana Murai', 1]]),
      d(5, [['Chatpate', 1]]),
    ],
  },
  {
    key: 'asmit', consumerType: 'STAFF', name: 'Asmit', office: 'Sharon',
    days: [
      d(0, [['Samosa', 2], ['Chola Nimki', 1], ['Chola Murai', 1], ['Chola Murai', 1], ['Chola Murai', 1]]),
    ],
  },
  {
    key: 'kritika', consumerType: 'STAFF', name: 'Kritika', office: 'Sharon',
    days: [
      d(0, [['Samosa', 2], ['Veg Thuppa', 1], ['Chatpate', 1, 'HALF'], ['Chola Nimki', 1], ['Veg Thuppa', 1], ['Chola Murai', 1]]),
    ],
  },
  {
    key: 'suraj sir', consumerType: 'INDIVIDUAL', name: 'Suraj Sir',
    days: [
      d(0, [['Parag', 12]]),
      d(1, [['Parag', 4]]),
      d(2, [['Parag', 6], ['Chola Nimki', 1], ['Tea', 1]]),
      d(3, [['Parag', 4]]),
      d(4, [['Parag', 4]]),
      d(5, [['Parag', 4], ['Current Noodles', 1], ['Veg Chowmein', 2, 'HALF']]),
    ],
  },
  {
    key: 'dipak tiwari', consumerType: 'INDIVIDUAL', name: 'Dipak Tiwari',
    days: [
      d(0, [['Surya', 1]]),
      d(1, [['Surya', 1]]),
      d(2, [['Surya', 1]]),
      d(3, [['Surya', 2], ['Tea', 1]]),
      d(4, [['Surya', 1]]),
      d(5, [['Egg Fry Rice', 1]]),
    ],
  },
  {
    key: 'siddha global', consumerType: 'BOSS', name: 'Santosh', office: 'Siddha Global',
    days: [
      d(0, [['Tea', 2], ['Chicken Chowmein', 1, 'HALF'], ['Egg Thuppa', 2], ['Chatpate', 1]]),
      d(1, [['Tea', 1], ['Veg Momo', 1], ['Chicken Momo', 1], ['Veg Thuppa', 1], ['Chicken Chowmein', 1]]),
      d(2, [['Chicken Momo Jhol', 1], ['Egg Chowmein', 1, 'HALF'], ['Veg Thuppa', 1]]),
      d(3, [['Tea', 1], ['Chicken Momo', 1], ['Chicken Chowmein', 1, 'HALF'], ['Egg Thuppa', 1]]),
      d(4, [['Boiled Egg', 1], ['Biscuit', 2], ['Veg Thuppa', 1], ['Egg Chowmein', 1, 'HALF']]),
      d(5, [['Chicken Chowmein', 2, 'HALF'], ['Egg Thuppa', 1]]),
    ],
  },
  {
    key: 'prakash national', consumerType: 'BOSS', name: 'Prakash', office: 'National Exports',
    days: [
      d(0, [['Tea', 4], ['Veg Chowmein', 1], ['Veg Chowmein', 1, 'HALF'], ['Chicken Chowmein', 1]]),
      d(1, [['Tea', 5], ['Chicken Momo', 1], ['Chicken Chowmein', 1]]),
      d(2, [['Tea', 7], ['Current Noodles', 1], ['Veg Chowmein', 1]]),
      d(3, [['Tea', 4], ['Veg Momo', 1], ['Current Noodles', 1]]),
      d(4, [['Tea', 6], ['Current Noodles', 1], ['Veg Momo', 1], ['Veg Chowmein', 1]]),
      d(5, [['Tea', 6], ['Veg Chowmein', 1], ['Chicken Momo', 1], ['Current Noodles', 1]]),
      // 7th block in the source ("tea 2, surya 2, chola nimki 1") has no date
      // in the 22..27 range and is deliberately left unseeded. See UNASSIGNED.
    ],
  },
  {
    key: 'manaslu', consumerType: 'OFFICE', name: 'Manaslu',
    days: [
      d(0, [['Tea', 3], ['Chicken Momo Jhol', 1], ['Fry Rice', 1], ['Samosa', 3], ['Veg Thuppa', 1]]),
      d(1, [['Tea', 6], ['Chicken Chowmein', 1], ['Chicken Chowmein', 2, 'HALF'], ['Veg Chowmein', 1, 'HALF']]),
      d(2, [['Tea', 2], ['Chicken Momo Jhol', 1], ['Veg Momo', 1], ['Chicken Fry Rice', 1, 'HALF']]),
      d(3, [['Tea', 5], ['Boiled Egg', 3], ['Veg Pasta', 1, 'HALF'], ['Chicken Momo', 1], ['Egg Chowmein', 1]]),
      d(4, [['Tea', 7], ['Chicken Momo', 1], ['Chicken Chowmein', 1], ['Veg Momo', 1]]),
      d(5, [['Tea', 4]]),
    ],
  },
  {
    key: 'arjun dai', consumerType: 'INDIVIDUAL', name: 'Arjun Dai',
    days: [
      d(0, [['Sikhar Ice', 1], ['Bhola', 4], ['Current Noodles', 1]]),
      d(1, [['Sikhar Ice', 1], ['Bhola', 4], ['Veg Thuppa', 1], ['Tea', 2]]),
      d(2, [['Sikhar Ice', 1], ['Bhola', 6], ['Tea', 2]]),
      d(3, [['Sikhar Ice', 1], ['Bhola', 4], ['Tea', 2], ['Chicken Pasta', 1, 'HALF']]),
      d(4, [['Sikhar Ice', 1], ['Bhola', 4], ['Tea', 1], ['Current Noodles', 1]]),
      d(5, [['Sikhar Ice', 1], ['Bhola', 4], ['Tea', 2]]),
    ],
  },
  {
    key: 'sunlight', consumerType: 'OFFICE', name: 'Sunlight',
    days: [
      d(0, [['Tea', 7]]), d(1, [['Tea', 2]]), d(2, [['Tea', 6]]),
      d(3, [['Tea', 1]]), d(4, [['Tea', 1]]), d(5, [['Tea', 2]]),
    ],
  },
  {
    key: 'royal and partner', consumerType: 'OFFICE', name: 'Royal and Partner',
    days: [
      d(0, [['Tea', 3], ['Veg Thuppa', 1], ['Egg Current Noodles', 1]]),
      d(1, [['Tea', 3], ['Veg Chowmein', 1], ['Veg Momo', 1]]),
      d(2, [['Tea', 7], ['Chicken Chowmein', 1], ['Veg Momo', 1]]),
      d(3, [['Tea', 4], ['Egg Fry Rice', 1], ['Veg Chowmein', 1]]),
      d(4, [['Tea', 3], ['Chana Murai', 1], ['Veg Thuppa', 1]]),
      d(5, [['Tea', 4], ['Chicken Chowmein', 1], ['Veg Chowmein', 1]]),
    ],
  },
  {
    key: 'rhythm', consumerType: 'OFFICE', name: 'Rhythm',
    days: [
      d(0, [['Tea', 6], ['Surya', 4], ['Parag', 6], ['Sikhar Ice', 4], ['Chicken Khana', 1], ['Veg Chowmein', 2], ['Veg Chowmein', 1, 'HALF'], ['Chatpate', 1], ['Samosa', 2]]),
      d(1, [['Tea', 7], ['Surya', 4], ['Sikhar Ice', 5], ['Parag', 8], ['Veg Chowmein', 5]]),
      d(2, [['Tea', 6], ['Sikhar Ice', 3], ['Surya', 6], ['Veg Chowmein', 5]]),
    ],
  },
  {
    key: 'nishant dahal', consumerType: 'STAFF', name: 'Nishant Dahal', office: 'Soundlince',
    days: [
      d(0, [['Tea', 1], ['Chicken Thuppa', 1]]),
      d(1, [['Tea', 2], ['Chicken Chowmein', 1]]),
      d(2, [['Tea', 3], ['Surya', 1], ['Boiled Egg', 2], ['Chana', 1]], 215),
      d(3, [['Tea', 2], ['Chicken Chowmein', 1]], 180),
      d(4, [['Tea', 3], ['Boiled Egg', 2], ['Chana', 1]], 190),
    ],
  },
  {
    key: 'bhawani sir', consumerType: 'STAFF', name: 'Bhawani Sir', office: 'Soundlince',
    days: [
      d(0, [['Tea', 1], ['Fry Rice', 1]], 100),
      d(1, [['Tea', 2]], 20),
      d(2, [['Tea', 5], ['Chicken Momo', 1, 'HALF']], 150),
      d(3, [['Tea', 2], ['Veg Chowmein', 1]], 120),
      d(4, [['Tea', 4], ['Chicken Fry Rice', 1]], 220),
    ],
  },
  {
    key: 'mohan sir', consumerType: 'BOSS', name: 'Mohan Dahal', office: 'National Exports',
    days: [
      d(0, [['Tea', 9], ['Chatpate', 1], ['Samosa', 1]], 310),
      d(1, [['Tea', 12], ['Chatpate', 1]], 320),
      d(2, [['Tea', 9], ['Current Noodles', 1]], 260),
      d(3, [['Tea', 22], ['Chana', 1], ['Chola', 1], ['Chana Cheura', 1], ['Veg Chowmein', 1]], 640),
    ],
  },
  {
    key: 'dipak sir', consumerType: 'STAFF', name: 'Dipak Sir', office: 'Soundlince',
    days: [
      d(0, [['Tea', 1], ['Chana Cheura', 1]], 70),
      d(1, [['Tea', 2], ['Chana Murai', 1]], 90),
      d(2, [['Tea', 1], ['Chana Murai', 1]], 70),
      d(3, [['Tea', 3]], 60),
      d(4, [['Tea', 2]], 40),
    ],
  },
  {
    key: 'honesty', consumerType: 'OFFICE', name: 'Honesty',
    days: [
      d(0, [['Chatpate', 2], ['Tea', 1]]),
      d(1, [['Veg Momo', 1]]),
    ],
  },
  {
    key: 'khem dulal', consumerType: 'INDIVIDUAL', name: 'Khem Dulal',
    days: [d(2, [['Egg Chau Chau Fry', 2]])],
  },
  {
    key: 'kishor', consumerType: 'STAFF', name: 'Kishor Sir', office: 'Soundlince',
    days: [d(5, [['Chicken Chowmein', 1, 'HALF']])],
  },
  {
    key: 'bibek bhai', consumerType: 'INDIVIDUAL', name: 'Bibek Bhai',
    days: [
      d(4, [['Surya', 3], ['Tea', 1], ['Veg Khana', 1]]),
      d(5, [['Veg Khana', 1], ['Surya', 2]]),
    ],
  },
  {
    key: 'lab sir', consumerType: 'BOSS', name: 'Lab Ko Sir', office: 'Suva Laxmi Diagnostic',
    days: [d(4, [['Chana Egg', 1]])],
  },
  {
    key: 'chandra DD', consumerType: 'INDIVIDUAL', name: 'Chandra DD',
    days: [
      d(0, [['Egg Chowmein', 1, 'HALF']]),
      d(3, [['Veg Thuppa', 1], ['Boiled Egg', 2]]),
    ],
  },
  {
    key: 'anita adhikari', consumerType: 'STAFF', name: 'Anita Adhikari', office: 'Habtoor',
    days: [d(4, [['Tea', 2]])],
  },
  {
    key: 'habtoor office', consumerType: 'BOSS', name: 'Habtoor', office: 'Habtoor',
    days: [d(4, [['Tea', 3]])],
  },
  {
    key: 'yogesh', consumerType: 'STAFF', name: 'Yogesh', office: 'Sharon',
    days: [
      d(0, [['Samosa', 4]]), d(3, [['Tea', 1]]), d(4, [['Tea', 1]]), d(5, [['Tea', 2]]),
    ],
  },
  {
    key: 'prashant', consumerType: 'INDIVIDUAL', name: 'Prashant Bhattarai',
    days: [
      d(1, [['Sikhar Ice', 4], ['Parag', 2]]),
      d(2, [['Sikhar Ice', 2], ['Parag', 2]]),
      d(3, [['Sikhar Ice', 2], ['Parag', 2]]),
      d(4, [['Sikhar Ice', 4], ['Parag', 4]]),
      d(5, [['Sikhar Ice', 3], ['Parag', 2]]),
    ],
  },

  // ---- Additional 22..27 Nov 2026 paper-ledger entries (added later) ----
  {
    key: 'bon', consumerType: 'OFFICE', name: 'Bon Manpower',
    days: [
      d(0, [['Veg Thuppa', 1], ['Fry Rice', 1], ['Tea', 1]], 180),
      d(1, [['Tea', 3], ['Veg Chowmein', 1], ['Veg Pasta', 1]], 220),
      d(2, [['Tea', 1], ['Veg Thuppa', 1], ['Veg Chowmein', 1, 'HALF']], 150),
      d(3, [['Tea', 3], ['Egg Current Noodles', 1], ['Chana Egg', 1]], 270),
      d(4, [['Chicken Momo', 1], ['Chicken Fry Rice', 1], ['Chatpate', 1]], 340),
      d(5, [['Tea', 1], ['Egg Chowmein', 1], ['Veg Thuppa', 1]], 180),
    ],
  },
  {
    key: 'rajdhani', consumerType: 'OFFICE', name: 'Rajdhani Manpower',
    days: [
      d(0, [['Veg Thuppa', 1], ['Veg Chowmein', 1]], 100),
      d(1, [['Veg Thuppa', 1], ['Chana Murai', 1], ['Chola Nimki', 1]], 150),
      d(2, [['Veg Chowmein', 1], ['Chana Murai', 1], ['Egg Chowmein', 1]], 180),
      d(3, [['Veg Thuppa', 1], ['Veg Chowmein', 1]], 100),
      d(4, [['Veg Thuppa', 1], ['Chana Murai', 2], ['Boiled Egg', 1]], 190),
      d(5, [['Veg Thuppa', 1]], 50),
    ],
  },
  {
    key: 'as', consumerType: 'BOSS', name: 'Pawan Bhai', office: 'AS',
    days: [
      d(0, [['Tea', 3], ['Samosa', 4], ['Chicken Fry Rice', 1]], 280),
      d(1, [['Tea', 1], ['Chicken Momo', 1], ['Chola Nimki', 2]], 240),
      d(2, [['Veg Thuppa', 1], ['Chicken Fry Rice', 1]], 220),
      d(3, [['Chola Nimki', 1], ['Chatpate', 2]], 150),
      d(4, [['Chicken Fry Rice', 1, 'HALF'], ['Chicken Chowmein', 4], ['Chicken Momo', 2], ['Coke', 6]], 1240),
      d(5, [['Chicken Momo', 1]], 120),
    ],
  },
  {
    key: 'global', consumerType: 'INDIVIDUAL', name: 'Global',
    days: [
      d(0, [['Samosa', 1], ['Tea', 2], ['Bhola', 8]], 105),
      d(1, [['Chola Nimki', 1]], 50),
      d(2, [['Tea', 2], ['Boiled Egg', 3], ['Bhola', 2]], 170),
      d(3, [['Tea', 2]], 40),
      d(4, [['Tea', 1], ['Bhola', 4]], 40),
    ],
  },
  {
    key: 'umesh subedi', consumerType: 'INDIVIDUAL', name: 'Umesh Subedi',
    days: [
      d(0, [['Tea', 1], ['Sikhar Ice', 5], ['Samosa', 3]], 195),
      d(1, [['Tea', 1], ['Sikhar Ice', 3]], 80),
      d(2, [['Tea', 2], ['Sikhar Ice', 6]], 160),
      d(3, [['Tea', 6], ['Sikhar Ice', 9]], 300),
      d(4, [['Tea', 1], ['Sikhar Ice', 6]], 220),
      d(5, [['Tea', 4], ['Sikhar Ice', 7]], 220),
      // Source gave an extra 7th day "tea 1 sikhar 2 60" outside 22..27 window; not seeded.
    ],
  },
  {
    key: 'samikshya soundlince', consumerType: 'STAFF', name: 'Samikshya', office: 'Soundlince',
    days: [
      d(1, [['Tea', 2], ['Chicken Chowmein', 1, 'HALF']], 120),
      d(2, [['Tea', 2], ['Veg Momo', 1]], 120),
      d(3, [['Tea', 2], ['Chicken Thuppa', 1]], 180),
      // 26 Nov: no record
      d(5, [['Tea', 2], ['Chicken Thuppa', 1]], 180),
    ],
  },
  {
    key: 'bipana hr', consumerType: 'INDIVIDUAL', name: 'Bipana Rai (HR)',
    days: [
      d(0, [['Tea', 1], ['Chatpate', 1]], 90),
      d(1, [['Tea', 4], ['Chana Egg', 1]], 170),
      d(2, [['Dudh', 1]], 30),
      // 25 Nov no record
      d(4, [['Chatpate', 1], ['Tea', 1]], 90),
    ],
  },
  {
    key: 'golf star', consumerType: 'STAFF', name: 'Susmita', office: 'Golf Star',
    days: [
      d(0, [['Veg Thuppa', 1, 'HALF']], 50),
      d(1, [['Egg Current Noodles', 1], ['Veg Thuppa', 1, 'HALF']], 170),
      d(2, [['Tea', 2], ['Veg Thuppa', 1, 'HALF']], 90),
      d(3, [['Chicken Thuppa', 1, 'HALF']], 80),
      d(4, [['Veg Thuppa', 1, 'HALF']], 50),
      d(5, [['Egg Current Noodles', 1]], 120),
    ],
  },
  {
    key: 'hem sir', consumerType: 'STAFF', name: 'Hem Sir', office: 'Soundlince',
    days: [
      d(0, [['Chicken Chowmein', 1]], 140),
      d(1, [['Tea', 2], ['Chicken Thuppa', 1]], 180),
      d(2, [['Tea', 1], ['Chicken Chowmein', 1]], 160),
      d(3, [['Tea', 2], ['Chicken Thuppa', 1]], 180),
      // next day no record
    ],
  },
  {
    key: 'sandesh sir', consumerType: 'BOSS', name: 'Sandesh Sir', office: 'Grand Suite',
    days: [
      d(0, [['Chicken Chowmein', 1]], 80),
      d(1, [['Chicken Chowmein', 2], ['Chicken Thuppa', 1]], 420),
      d(2, [['Chicken Fry Rice', 1]], 140),
      d(3, [['Chicken Chowmein', 1]], 140),
    ],
  },
  {
    key: 'lila sir', consumerType: 'STAFF', name: 'Lila Sir', office: 'Soundlince',
    days: [
      d(0, [['Tea', 1], ['Chicken Thuppa', 1, 'HALF']], 100),
      d(1, [['Tea', 1], ['Chicken Pasta', 1]], 100),
      d(2, [['Tea', 1], ['Chicken Pasta', 1]], 100),
      d(3, [['Chicken Chowmein', 1, 'HALF']], 80),
      // no record this day
      d(5, [['Chicken Chowmein', 1]], 80),
    ],
  },
  {
    key: 'manish adhikari', consumerType: 'INDIVIDUAL', name: 'Manish Adhikari',
    days: [
      d(0, [['Tea', 1], ['Samosa', 1], ['Sikhar Ice', 3]], 130),
      d(1, [['Chola Nimki', 1], ['Sikhar Ice', 2]], 130),
      d(2, [['Chola Nimki', 1], ['Sikhar Ice', 2]], 90),
      d(3, [['Sikhar Ice', 1]], 20),
      d(4, [['Tea', 1]], 20),
      d(5, [['Tea', 1]], 20),
    ],
  },
  {
    key: 'samikshya rasuwa', consumerType: 'INDIVIDUAL', name: 'Samikshya Rasuwa',
    days: [
      d(0, [['Tea', 1], ['Chicken Chowmein', 1]], 100),
      d(1, [['Tea', 2], ['Chicken Thuppa', 1]], 120),
      d(2, [['Tea', 2]], 40),
      d(3, [['Tea', 1], ['Chicken Thuppa', 1]], 160),
      // no record on this date
      d(5, [['Tea', 1], ['Egg Current Noodles', 1]], 140),
    ],
  },
  {
    key: 'rupesh', consumerType: 'INDIVIDUAL', name: 'Rupesh',
    days: [
      d(0, [['Coffee', 1, undefined], ['Chicken Chowmein', 1]], 150),
      d(1, [['Coffee', 1, undefined], ['Chicken Chowmein', 1]], 150),
      d(2, [['Coffee', 1, undefined]], 70),
      d(3, [['Chicken Chowmein', 1]], 140),
      d(4, [['Chicken Momo', 1, 'HALF'], ['Chicken Chowmein', 1]], 200),
      d(5, [['Current Noodles', 1]], 80),
    ],
  },
  {
    key: 'sunkoshi sir', consumerType: 'INDIVIDUAL', name: 'Sunkoshi Sir',
    days: [
      d(0, [['Tea', 1], ['Boiled Egg', 5], ['Chola', 1]], 290),
      d(1, [['Tea', 1], ['Boiled Egg', 5], ['Chola', 1]], 290),
      d(2, [['Tea', 1], ['Boiled Egg', 5], ['Chola', 1]], 290),
      d(3, [['Tea', 1], ['Boiled Egg', 5], ['Chola', 1]], 290),
      d(4, [['Tea', 1], ['Boiled Egg', 5]], 220),
      d(5, [['Tea', 2], ['Boiled Egg', 5]], 240),
    ],
  },
  {
    key: 'guransh', consumerType: 'INDIVIDUAL', name: 'Guransh',
    days: [
      d(0, [['Tea', 2], ['Chicken Thuppa', 1, 'HALF'], ['Veg Thuppa', 1, 'HALF'], ['Samosa', 1]], 220),
      d(1, [['Tea', 2], ['Veg Chowmein', 2]], 140),
      d(2, [['Tea', 1], ['Fry Rice', 1], ['Chola Nimki', 1]], 120),
      d(3, [['Tea', 2], ['Chatpate', 2]], 140),
      d(4, [['Tea', 2], ['Chatpate', 2]], 140),
      d(5, [['Tea', 2], ['Chicken Momo', 3], ['Chicken Thuppa', 2], ['Veg Thuppa', 1]], 570),
    ],
  },
  {
    key: 'safa garney buini', consumerType: 'INDIVIDUAL', name: 'Safa Garney Buini',
    days: [
      d(0, [['Tea', 1], ['Veg Chowmein', 1]], 100),
      d(1, [['Tea', 1]], 20),
      d(2, [['Tea', 1]], 20),
      d(3, [['Tea', 1]], 20),
      d(4, [['Tea', 1]], 20),
      d(5, [['Tea', 1]], 20),
    ],
  },

  // ---- Second section: people who did not order serially ----
  {
    key: 'ranju grand', consumerType: 'STAFF', name: 'Ranju Grand', office: 'Grand',
    days: [
      d(0, [['Tea', 2]], 40),
      // no record next day
      d(2, [['Tea', 2], ['Chicken Fry Rice', 1]], 120),
      d(3, [['Tea', 2]], 40),
      d(4, [['Tea', 1]], 20),
      d(5, [['Tea', 1]], 20),
    ],
  },
  {
    key: 'rebecca grand', consumerType: 'STAFF', name: 'Rebecca Grand', office: 'Grand',
    days: [
      d(1, [['Chicken Fry Rice', 1]], 80),
      d(2, [['Tea', 2], ['Chicken Fry Rice', 1]], 120),
      d(3, [['Tea', 2], ['Chicken Fry Rice', 1], ['Chatpate', 1]], 170),
      d(4, [['Tea', 1], ['Chicken Thuppa', 1]], 100),
      d(5, [['Tea', 1], ['Veg Chowmein', 1]], 70),
    ],
  },
  {
    key: 'dawa tamang', consumerType: 'INDIVIDUAL', name: 'Dawa Tamanag',
    days: [
      d(0, [['Veg Thuppa', 1], ['Sikhar Ice', 1]], 100),
      d(1, [['Chicken Khana', 1], ['Sikhar Ice', 1]], 220),
      // no record next day
      d(3, [['Chicken Khana', 1], ['Sikhar Ice', 1]], 220),
      d(4, [['Chicken Khana', 1], ['Sikhar Ice', 1]], 220),
      // no record next day
    ],
  },
  {
    key: 'anuja grand', consumerType: 'STAFF', name: 'Anuja Grand', office: 'Grand',
    days: [
      d(2, [['Chicken Fry Rice', 1]], 80),
      d(3, [['Chicken Fry Rice', 1]], 80),
      d(4, [['Chicken Fry Rice', 1]], 80),
    ],
  },
  {
    key: 'tika grand', consumerType: 'STAFF', name: 'Tika Grand', office: 'Grand',
    days: [d(0, [['Veg Chowmein', 1]], 50)],
  },
  {
    key: 'susmita grand', consumerType: 'STAFF', name: 'Susmita Grand', office: 'Grand',
    days: [d(3, [['Chicken Fry Rice', 1]], 80)],
  },
  {
    key: 'santosh grand', consumerType: 'STAFF', name: 'Santosh Grand', office: 'Grand',
    days: [d(0, [['Chola Nimki', 1]], 50)],
  },
  {
    key: 'khagendra rijal', consumerType: 'INDIVIDUAL', name: 'Khagendra Rijal',
    days: [
      d(2, [['Sikhar Ice', 1], ['Tea', 1]], 40),
      d(3, [['Tea', 3], ['Sikhar Ice', 2]], 100),
      d(4, [['Tea', 1], ['Sikhar Ice', 1]], 40),
    ],
  },
  {
    key: 'bhupal bhattarai', consumerType: 'INDIVIDUAL', name: 'Bhupal Bhattarai',
    days: [
      d(1, [['Bhola', 10]]),
      d(4, [['Tea', 1], ['Bhola', 6]]),
    ],
  },
  {
    key: 'khem nepal', consumerType: 'INDIVIDUAL', name: 'Khem Nepal',
    days: [
      d(0, [['Bhola', 6]], 30),
      d(1, [['Egg Chowmein', 1], ['Chatpate', 1], ['Bhola', 1]], 200),
      d(2, [['Egg Current Noodles', 1], ['Bhola', 10]], 170),
      d(3, [['Bhola', 1]], 30),
    ],
  },
  {
    key: 'cn bhandari', consumerType: 'INDIVIDUAL', name: 'CN Bhandari',
    days: [d(2, [['Tea', 3], ['Bhola', 10]])],
  },
  {
    key: 'diwash shrestha', consumerType: 'INDIVIDUAL', name: 'Diwash Shrestha',
    days: [
      d(0, [['Samosa', 1], ['Boiled Egg', 1], ['Chana Cheura', 1]], 105),
      d(2, [['Chicken Chowmein', 1], ['Tea', 1]], 100),
    ],
  },
  {
    key: 'ram budhathoki', consumerType: 'INDIVIDUAL', name: 'Ram Budathoki',
    days: [
      d(1, [['Chana Murai', 1], ['Bhola', 1]], 70),
      d(2, [['Bhola', 6]], 30),
      d(3, [['Egg Chowmein', 2], ['Bhola', 6], ['Sikhar Ice', 1]], 230),
      d(4, [['Egg Chowmein', 2], ['Bhola', 4]], 180),
    ],
  },
];

/** Source text that could not be placed in the 22..27 Nov window. */
const UNASSIGNED = [
  'prakash national, 7th block: "tea 2, surya 2, chola nimki 1" (would fall on 28 Nov, outside the stated range)',
];

interface ResolvedItem {
  itemId: string;
  name: string;
  servingKey: string;
  servingSize: ServingSize;
  label: string;
  pricePaisa: number;
}

async function resolveItem(name: string, serving: ServingSize | undefined): Promise<ResolvedItem> {
  const item = await Item.findOne({ searchName: normalizeSearch(name), isActive: true }).lean();
  if (!item) throw new Error(`Item "${name}" is missing. Run \`npm run seed:catalog\` first.`);

  const options = effectiveServings(item);
  // Tea/Coffee default to Milk when no serving is specified.
  const wanted = (name === 'Tea' || name === 'Coffee')
    ? options.find((o) => o.label === 'Milk')
    : serving === 'HALF'
      ? options.find((o) => /\bhalf\b/i.test(o.label))
      : options.find((o) => /\bfull\b/i.test(o.label)) ?? options[options.length - 1];
  if (!wanted) throw new Error(`Item "${name}" has no suitable serving option.`);

  const resolved = resolveOrderServing(item, { servingKey: wanted.key });
  return {
    itemId: String(item._id),
    name: item.name,
    servingKey: resolved.servingKey,
    servingSize: resolved.servingSize,
    label: resolved.servingLabel,
    pricePaisa: resolved.unitPricePaisa,
  };
}

const ADDRESS = 'Birtamode';
const PHONE = '9800000000';
const START_DATE = DATES[0];

async function ensureKhata(name: string, type: 'INDIVIDUAL' | 'OFFICE'): Promise<mongoose.Types.ObjectId> {
  const key = normalizeSearch(name);
  let docs = await Khata.find({ type, searchName: key }).lean();
  if (type === 'OFFICE' && docs.length > 1) {
    const direct = docs.filter((doc) => doc.billingMode === 'DIRECT');
    if (direct.length === 1) docs = direct;
  }
  if (docs.length === 1) return docs[0]._id as mongoose.Types.ObjectId;
  if (docs.length > 1) throw new Error(`Multiple ${type} khatas named "${name}" found; refusing to guess.`);

  const khata = await Khata.create({
    khataCode: await nextKhataCode(),
    type,
    displayName: name.trim(),
    searchName: key,
    phone: PHONE,
    address: ADDRESS,
    status: 'ACTIVE',
    startDate: START_DATE,
    billingStartDay: 1,
    billingCycle: 'MONTHLY',
    defaultStaffBillingResponsibility: type === 'OFFICE' ? 'SELF' : 'OFFICE',
    billingMode: type === 'OFFICE' ? 'MIXED' : null,
    openingBalancePaisa: 0,
    notes: `Auto-created by ${TAG}`,
  });
  console.log(`Created ${type} khata: ${name} (${khata.khataCode})`);
  return khata._id as mongoose.Types.ObjectId;
}

async function resolvePerson(person: Person): Promise<string> {
  const key = normalizeSearch(person.name);
  if (person.consumerType === 'INDIVIDUAL' || person.consumerType === 'OFFICE') {
    return String(await ensureKhata(person.name, person.consumerType));
  }

  if (!person.office) throw new Error(`${person.key}: office is required for ${person.consumerType}.`);
  const officeId = await ensureKhata(person.office, 'OFFICE');

  if (person.consumerType === 'BOSS') {
    const docs = await Boss.find({ khataId: officeId, searchName: key, isDefault: { $ne: true } }).lean();
    if (docs.length === 1) return String(docs[0]._id);
    if (docs.length > 1) throw new Error(`${person.key}: expected one boss "${person.name}" in ${person.office}, found ${docs.length}.`);
    const boss = await Boss.create({
      khataId: officeId,
      name: person.name.trim(),
      searchName: key,
      phone: PHONE,
      address: ADDRESS,
      openingBalancePaisa: 0,
      isDefault: false,
      status: 'ACTIVE',
      startDate: START_DATE,
      notes: `Auto-created by ${TAG}`,
    });
    console.log(`Created BOSS: ${person.name} in ${person.office}`);
    return String(boss._id);
  }

  const docs = await Staff.find({ khataId: officeId, searchName: key }).lean();
  if (docs.length === 1) return String(docs[0]._id);
  if (docs.length > 1) throw new Error(`${person.key}: expected one staff "${person.name}" in ${person.office}, found ${docs.length}.`);
  const staff = await Staff.create({
    khataId: officeId,
    bossId: null,
    billingResponsibility: 'SELF',
    openingBalancePaisa: 0,
    name: person.name.trim(),
    searchName: key,
    phone: PHONE,
    address: ADDRESS,
    status: 'ACTIVE',
    startDate: START_DATE,
    notes: `Auto-created by ${TAG}`,
  });
  console.log(`Created STAFF: ${person.name} in ${person.office}`);
  return String(staff._id);
}

interface Order {
  day: Day;
  item: ResolvedItem;
  quantity: number;
  note: string;
  /** Legacy note format from earlier runs (no duplicate suffix). */
  legacyNote: string;
  /** 1-based occurrence of the same base note within the same day. */
  occurrence: number;
}
interface PlanEntry {
  person: Person;
  consumerId: string;
  orders: Order[];
}

async function buildPlan(): Promise<PlanEntry[]> {
  const plan: PlanEntry[] = [];
  for (const person of LEDGER) {
    const consumerId = await resolvePerson(person);
    const orders: Order[] = [];
    for (const day of person.days) {
      const seen = new Map<string, number>();
      for (const [name, quantity = 1, serving] of day.lines) {
        const item = await resolveItem(name, serving);
        const base = `${TAG} | ${person.key} | ${day.date} | ${name}`;
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        orders.push({
          day,
          item,
          quantity,
          // Suffix keeps repeated same-item lines unique; legacy notes had no suffix.
          note: n === 1 ? base : `${base} #${n}`,
          legacyNote: base,
          occurrence: n,
        } as Order & { legacyNote: string; occurrence: number });
      }
    }
    plan.push({ person, consumerId, orders });
  }
  return plan;
}

function report(plan: PlanEntry[]): void {
  let lines = 0;
  let totalPaisa = 0;
  const byDate = new Map<string, number>();

  for (const entry of plan) {
    lines += entry.orders.length;
    console.log(`\n${entry.person.key} -> ${entry.person.consumerType} ${entry.consumerId}`);
    for (const day of entry.person.days) {
      const dayOrders = entry.orders.filter((o) => o.day === day);
      const dayPaisa = dayOrders.reduce((sum, o) => sum + o.item.pricePaisa * o.quantity, 0);
      totalPaisa += dayPaisa;
      byDate.set(day.date, (byDate.get(day.date) ?? 0) + dayPaisa);
      const mismatch =
        day.writtenTotal === undefined
          ? ''
          : day.writtenTotal * 100 === dayPaisa
            ? ' [total OK]'
            : ` [TOTAL MISMATCH: written Rs ${day.writtenTotal}, computed Rs ${dayPaisa / 100}]`;
      console.log(
        `  ${day.date}: ` +
          dayOrders.map((o) => `${o.item.name} ${o.item.label} x${o.quantity}`).join('; ') +
          ` = Rs ${dayPaisa / 100}${mismatch}`
      );
    }
  }

  console.log('\n--- Daily computed totals ---');
  for (const date of DATES) console.log(`  ${date}: Rs ${(byDate.get(date) ?? 0) / 100}`);
  console.log('\n--- Unassigned source text ---');
  for (const line of UNASSIGNED) console.log(`  ${line}`);
  console.log(`\n${plan.length} customers, ${lines} order lines, Rs ${totalPaisa / 100} total.`);
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const resume = process.argv.includes('--resume');
  await connectDB();
  try {
    const tagged = await ConsumptionTransaction.find({ notes: { $regex: `^${TAG} \\|` } })
      .select('notes')
      .lean();
    // Group legacy notes by base so repeated same-item lines in old runs are counted.
    const legacyCounts = new Map<string, number>();
    for (const tx of tagged) {
      const note = String(tx.notes ?? '');
      const base = note.replace(/ #\d+$/, '');
      legacyCounts.set(base, (legacyCounts.get(base) ?? 0) + 1);
    }
    const existingNotes = new Set(tagged.map((tx) => tx.notes));

    const plan = (await buildPlan()).map((entry) => ({
      ...entry,
      orders: entry.orders.filter((order) => {
        if (existingNotes.has(order.note)) return false;
        // Old runs stored no "#n" suffix; treat first legacy occurrence as covered.
        const legacy = legacyCounts.get(order.legacyNote) ?? 0;
        if (order.occurrence <= legacy) return false;
        return true;
      }),
    }));

    const pending = plan.reduce((n, p) => n + p.orders.length, 0);
    if (pending === 0) {
      console.log(
        `Already seeded: ${tagged.length} order(s) carry the ${TAG} tag and no new lines were detected. Nothing to do.`
      );
      return;
    }
    if (tagged.length > 0 && !resume) {
      console.log(
        `Found ${tagged.length} existing tagged order(s); ${pending} new line(s) will be added. Pass --resume is not required for additive runs.`
      );
    }

    // Preflight: a finalized bill cannot accept backdated orders. Partial
    // orders already entered for these dates are voided (never deleted) right
    // before the correct ledger lines are recorded.
    const billed: string[] = [];
    const toVoid: string[] = [];
    const oid = (id: string) => new mongoose.Types.ObjectId(id);
    for (const entry of plan) {
      const dates = entry.person.days.map((day) => day.date);
      const consumer = await resolveConsumer(entry.person.consumerType, entry.consumerId);
      const [existingOrders, overlappingBill] = await Promise.all([
        ConsumptionTransaction.find({
          consumerId: oid(entry.consumerId),
          businessDate: { $in: dates },
          entryType: 'ORDER',
          status: 'ACTIVE',
        })
          .select('_id notes')
          .lean(),
        Bill.findOne({
          khataId: oid(consumer.khataId),
          bossId: consumer.bossId ? oid(consumer.bossId) : null,
          staffId: consumer.payerStaffId ? oid(consumer.payerStaffId) : null,
          isVoided: false,
          periodStart: { $lte: dates[dates.length - 1] },
          periodEnd: { $gte: dates[0] },
        }).lean(),
      ]);
      // Orders already written by an earlier (partial) seed run are kept;
      // only pre-existing manual entries are replaced by the paper ledger.
      for (const tx of existingOrders) {
        const note = String(tx.notes ?? '');
        if (!note.startsWith(`${TAG} |`)) toVoid.push(String(tx._id));
      }
      if (overlappingBill) {
        billed.push(`${entry.person.key}: bill ${overlappingBill.billNumber} covers part of ${dates.join(', ')}`);
      }
    }
    if (billed.length > 0) {
      console.error('Refusing to seed because a finalized bill covers these dates:');
      for (const conflict of billed) console.error(` - ${conflict}`);
      process.exitCode = 1;
      return;
    }

    report(plan);
    console.log(
      `\n${toVoid.length} conflicting active order(s) will be voided (with REVERSAL rows), ` +
        `then ${plan.reduce((n, p) => n + p.orders.length, 0)} new order lines recorded.`
    );
    if (dryRun) {
      console.log('DRY RUN — nothing was written.');
      return;
    }

    // createdBy / audit logs store ObjectIds, so the seed needs a real admin.
    const adminDoc = await Admin.findOne({}).select('name').lean();
    if (!adminDoc) throw new Error('No admin exists. Create the first admin before seeding orders.');
    const admin = {
      adminId: String(adminDoc._id),
      adminName: adminDoc.name ?? 'Ledger Seed',
      ip: '',
      userAgent: 'seed/khaja-nov-2026.ts',
    };
    for (const txId of toVoid) {
      await voidConsumption(txId, 'Replaced by khaja ledger seed for 22-27 Nov 2026', admin);
    }
    if (toVoid.length > 0) console.log(`Voided ${toVoid.length} conflicting order(s).`);

    let written = 0;
    for (const entry of plan) {
      for (const order of entry.orders) {
        await recordConsumption(
          {
            consumerType: entry.person.consumerType,
            consumerId: entry.consumerId,
            itemId: order.item.itemId,
            servingKey: order.item.servingKey,
            quantity: order.quantity,
            businessDate: order.day.date,
            notes: order.note,
          },
          admin
        );
        written += 1;
        if (written % 25 === 0) console.log(`Recorded ${written} order line(s)...`);
      }
    }
    console.log(`\nSeeded ${written} order lines across ${plan.length} customers.`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error: unknown) => {
  console.error('Khaja seed failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
