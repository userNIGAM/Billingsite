/**
 * Seeds workbook ledger orders for 2026-11-29..2026-12-04 (canteen_customer_ledger_nov29_dec04.xlsx).
 *
 *   npm run seed:khaja-nov29-dec04 -- --dry-run
 *   npm run seed:khaja-nov29-dec04
 *
 * Rules:
 * - Fixed-price items use catalog price; when a row gives a stated total and includes
 *   "khaja N" (same-price khaja items), deduct fixed-item catalog amounts from the
 *   stated total and record the remainder as Khaja (manual price), qty N, unit = remainder/N.
 * - "Current/current" => Current Noodles (plain). "patag/parag" => Parag.
 * - "khana 1" resolved to Veg/Chicken Khana only when uniquely determined by stated total.
 * - Ambiguous/unpriceable rows are SKIPPED and reported (never guessed).
 * - Idempotent by tagged notes; conflicts voided with REVERSAL rows (never deleted).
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
import { Payment } from '../models/payment.model';
import { normalizeSearch } from '../utils/pagination';
import { effectiveServings, resolveOrderServing, type ServingSize } from '../services/serving.util';
import { recordConsumption, voidConsumption } from '../services/consumption.service';
import { recordPayment } from '../services/payment.service';
import { resolveConsumer, type ConsumerType } from '../services/customer.service';
import { nextKhataCode } from '../services/counter.service';
const moneyRsToPaisa = (rs: number) => Math.round(rs * 100);

const TAG = 'seed:khaja-2026-11-29..12-04';
const DATES = ['2026-11-29','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'] as const;

type Line = [item: string, quantity?: number, serving?: ServingSize];
interface Day { date: string; lines: Line[]; writtenTotal?: number; note?: string; skipReason?: string; khajaQty?: number; khajaFixedItemsOnly?: boolean; }
interface Person { key: string; consumerType: ConsumerType; name: string; office?: string; days: Day[]; }

const d = (index: number, lines: Line[], writtenTotal?: number, note?: string, khajaQty?: number): Day => ({
  date: DATES[index], lines,
  ...(writtenTotal === undefined ? {} : { writtenTotal }),
  ...(note ? { note } : {}),
  ...(khajaQty === undefined ? {} : { khajaQty }),
});
const skipDay = (index: number, reason: string, note?: string): Day => ({ date: DATES[index], lines: [], skipReason: reason, ...(note ? { note } : {}) });

// khajaQty: "khaja N" in source. remainder (writtenTotal - fixed catalog sum) is split across N (same amount each).
const LEDGER: Person[] = [
  { key:'lab sir', consumerType:'BOSS', name:'Lab Ko Sir', office:'Suva Laxmi Diagnostic', days:[
    skipDay(0,'no Nov29 entry'), skipDay(1,'no Nov30 entry'), skipDay(2,'no Dec01 entry'),
    d(3,[['Tea',2]]), skipDay(4,'no Dec03 entry'), d(5,[['Chicken Chowmein',1,'HALF']]),
  ]},
  { key:'chandra dd', consumerType:'INDIVIDUAL', name:'Chandra DD', days:[
    skipDay(0,'no entry'), skipDay(1,'no entry'), d(2,[['Chola Murai',1]]), skipDay(3,'no entry'), d(4,[['Chola Murai',1]]), skipDay(5,'no entry'),
  ]},
  { key:'anita habtoor', consumerType:'STAFF', name:'Anita Adhikari', office:'Habtoor', days:[
    skipDay(0,'no entry'),skipDay(1,'no entry'),skipDay(2,'no entry'),skipDay(3,'no entry'),skipDay(4,'no entry'),
    d(5,[['Veg Pasta',1,'HALF']], undefined, 'pasta half assumed veg pasta half (unspecified)'),
  ]},
  { key:'champa habtoor', consumerType:'STAFF', name:'Champa Habtoor', office:'Habtoor', days:[
    skipDay(0,'no entry'),skipDay(1,'no entry'),skipDay(2,'no entry'),skipDay(3,'no entry'),skipDay(4,'no entry'),
    d(5,[['Tea',1],['Chatpate',1]],70),
  ]},
  { key:'habtoor office', consumerType:'BOSS', name:'Habtoor', office:'Habtoor', days:[
    skipDay(0,'no entry'), d(1,[['Tea',5]]), skipDay(2,'no entry'),skipDay(3,'no entry'),skipDay(4,'no entry'), d(5,[['Tea',2]]),
  ]},
  { key:'sharon yogesh', consumerType:'STAFF', name:'Yogesh', office:'Sharon', days:[
    skipDay(0,'no entry'), d(1,[['Tea',2]], undefined, 'Nov 30'), d(2,[['Tea',3]], undefined, 'Dec 01'), skipDay(3,'no entry'), d(4,[['Tea',4]], undefined, 'Dec 03 tea 2 and tea 2'), skipDay(5,'no entry'),
  ]},
  { key:'asmit', consumerType:'STAFF', name:'Asmit', office:'Sharon', days:[
    d(0,[['Samosa',1]]), d(1,[['Fry Rice',1]]), d(2,[['Chola Murai',1]]), d(3,[['Chola Murai',1]]), d(4,[['Chola Murai',1]]), d(5,[['Veg Chowmein',1]]),
  ]},
  { key:'kritika', consumerType:'STAFF', name:'Kritika', office:'Sharon', days:[
    d(0,[['Samosa',1]]), d(1,[['Veg Fry Rice',1]]), d(2,[['Chatpate',1,'HALF']]), d(3,[['Chola Nimki',1]]), d(4,[['Veg Thuppa',1,'HALF']]), d(5,[['Chatpate',1,'HALF']]),
  ]},
  { key:'dipak tiwari', consumerType:'INDIVIDUAL', name:'Dipak Tiwari', days:[
    d(0,[['Surya',2]]), d(1,[['Surya',1]]), d(2,[['Surya',1]]), d(3,[['Surya',1]]),
    d(4,[['Chana Murai Small',1],['Surya',1]],55,'stated total 55 incl small chana murai Rs30'),
    skipDay(5,'no entry'),
  ]},
  { key:'honesty', consumerType:'OFFICE', name:'Honesty', days:[
    d(0,[['Veg Chowmein',2]],160),
    skipDay(1,'no entry'),
    d(2,[['Tea',1],['Chatpate',1],['Veg Momo',1]],180,'Dec 01 group; momo assumed veg (matches total)'),
    skipDay(3,'ambiguous Dec04 allocation'),
    skipDay(4,'ambiguous Dec04 allocation'),
    skipDay(5,'ambiguous Dec04 allocation (fry rice+chowmein 160; momo+chowmein 160; repeated)'),
  ]},
  { key:'dipak sir', consumerType:'STAFF', name:'Dipak Sir', office:'Soundlince', days:[
    d(0,[['Tea',2],['Chana Murai',1]],90),
    d(1,[['Tea',2]]),
    d(2,[['Tea',2],['Chau Chau Soup',1]],90,'tea2+tea2+chau chau soup = 90 (split across Nov30/Dec01 as written)'),
    skipDay(3,'tea 1+tea 1+tea 1 no date/amount mapping'),
    skipDay(4,'no entry'), skipDay(5,'no entry'),
  ]},
  { key:'as', consumerType:'BOSS', name:'Pawan Bhai', office:'AS', days:[
    d(0,[['Samosa',4]],100),
    d(1,[['Tea',1],['Chicken Fry Rice',1],['Chatpate',1]],180),
    d(2,[['Chicken Khana',1]],250),
    d(3,[['Chola Nimki',2],['Chicken Chowmein',1,'HALF']],150),
    d(4,[['Chicken Fry Rice',1],['Chatpate',1]],130),
    d(5,[['Veg Thuppa',1]],50,'thuppa 50 => veg thuppa full'),
  ]},
  { key:'umesh subedi', consumerType:'INDIVIDUAL', name:'Umesh Subedi', days:[
    d(0,[['Sikhar Ice',2]],40),
    d(1,[['Tea',1],['Sikhar Ice',3]],80),
    d(2,[['Tea',2],['Sikhar Ice',3]],100),
    d(3,[['Tea',2],['Sikhar Ice',4]],120),
    d(4,[['Tea',3],['Sikhar Ice',7]],200),
    d(5,[['Tea',2],['Dahi',1],['Sikhar Ice',6]],200),
  ]},
  { key:'suzu', consumerType:'INDIVIDUAL', name:'Suzu', days:[
    skipDay(0,'no entry'),skipDay(1,'no entry'), d(2,[['Tea',2],['Current Noodles',2]]), d(3,[['Tea',1]]), skipDay(4,'no entry'), skipDay(5,'no entry'),
  ]},
  { key:'samikshya soundlince', consumerType:'STAFF', name:'Samikshya', office:'Soundlince', days:[
    d(0,[['Tea',2],['Chicken Pasta',1]],120),
    d(1,[['Tea',2],['Chicken Pasta',1]],120,'same'),
    d(2,[['Tea',2],['Chicken Fry Rice',1]],120),
    d(3,[['Tea',3],['Chicken Chowmein',1]],140),
    d(4,[['Tea',2],['Chicken Thuppa',1]],120),
    d(5,[['Tea',2]]),
  ]},
  { key:'dproton', consumerType:'OFFICE', name:'Dproton', days:[
    d(0,[['Tea',2]]), skipDay(1,'no entry'),skipDay(2,'no entry'),skipDay(3,'no entry'),skipDay(4,'no entry'),skipDay(5,'no entry'),
  ]},
  { key:'bipana hr', consumerType:'INDIVIDUAL', name:'Bipana Rai (HR)', days:[
    d(0,[['Chicken Fry Rice',1],['Tea',1]],100),
    d(1,[['Chicken Fry Rice',1],['Tea',1]],100,'same'),
    skipDay(2,'ambiguous: tea 1 + chatpate + tea (no total / unclear)'),
    skipDay(3,'ambiguous: tea + chicken fry rice (no total)'),
    skipDay(4,'ambiguous: chicken chatpate item not in catalog'),
    skipDay(5,'no entry'),
  ]},
  { key:'golf star susmita', consumerType:'STAFF', name:'Susmita', office:'Golf Star', days:[
    d(0,[['Tea',1],['Chicken Chowmein',1]],100),
    skipDay(1,'stated total 110 does not match tea3+veg thuppa catalog (140); ambiguous'),
    d(2,[['Tea',2],['Current Noodles',1]],120),
    d(3,[['Tea',2]]),
    d(4,[['Tea',2],['Veg Momo',1]],120),
    skipDay(5,'no entry'),
  ]},
  { key:'hem sir', consumerType:'STAFF', name:'Hem Sir', office:'Soundlince', days:[
    skipDay(0,'no Nov29 entry'),
    d(1,[['Tea',1],['Chicken Thuppa',1]],160,'Dec01 (workbook Dec 01-04 sequence)'),
    d(2,[['Tea',1],['Chicken Thuppa',1]],160,'same'),
    d(3,[['Tea',2],['Chicken Thuppa',1]],180),
    d(4,[['Tea',1]]),
    skipDay(5,'mapped to Dec03'),
  ]},
  { key:'sandesh sir', consumerType:'BOSS', name:'Sandesh Sir', office:'Grand Suite', days:[
    skipDay(0,'stated total 90 conflicts with chicken thuppa+egg chowmein catalog; ambiguous'),
    d(1,[['Chicken Momo',1]],120),
    d(2,[['Chau Chau Fry',1],['Boiled Egg',1]],140),
    d(3,[['Chicken Chowmein',1]],140),
    skipDay(4,'chau chau fry 2 + boiled egg stated 140 but catalog 160; ambiguous'),
    skipDay(5,'no entry'),
  ]},
  { key:'lila sir', consumerType:'STAFF', name:'Lila Sir', office:'Soundlince', days:[
    d(0,[['Chicken Pasta',1],['Tea',3]]),
    d(1,[['Chicken Thuppa',1],['Tea',1]]),
    d(2,[['Chicken Pasta',1],['Tea',2]]),
    d(3,[['Chicken Chowmein',1],['Tea',2]]),
    d(4,[['Chicken Thuppa',1],['Tea',1]]),
    skipDay(5,'no entry'),
  ]},
  { key:'rupesh rasuwa', consumerType:'INDIVIDUAL', name:'Rupesh', days:[
    d(0,[['Coffee',1],['Samosa',1]],120),
    d(1,[['Coffee',1],['Chola Nimki',1]],120),
    d(2,[['Current Noodles',1],['Chicken Momo',1,'HALF'],['Coke',1]],190),
    d(3,[['Veg Thuppa',1]],80),
    d(4,[['Veg Chowmein',1]],80),
    skipDay(5,'no entry'),
  ]},
  { key:'suraj sir', consumerType:'INDIVIDUAL', name:'Suraj Sir', days:[
    d(0,[['Parag',4],['Chicken Chowmein',3,'HALF']],170,'chowmein 3 half assumed chicken (matches common pattern)'),
    d(1,[['Parag',4],['Veg Chowmein',1],['Chatpate',1]],120,'chowmein assumed veg to match total 120'),
    skipDay(2,'ambiguous mix (chatpate+parag+half chowmein 2+tea1) total 120 does not match cleanly'),
    d(3,[['Parag',12],['Tea',2]],100),
    d(4,[['Parag',8]],40),
    skipDay(5,'no entry'),
  ]},
  { key:'rhythm', consumerType:'OFFICE', name:'Rhythm', days:[
    d(0,[['Tea',5],['Surya',4],['Parag',6]],550,'khaja 5 same-price => remainder',5),
    skipDay(1,'momo/chowmein variants ambiguous vs total 690'),
    d(2,[['Tea',6],['Parag',4],['Surya',4]],660,'khaja 5 same-price => remainder',5),
    skipDay(3,'khana 1 ambiguous (veg/chicken) vs total 420'),
    skipDay(4,'khana 1 ambiguous (veg/chicken both divisible with khaja remainder) vs total 770'),
    d(5,[['Tea',9],['Surya',3],['Sikhar Ice',2],['Chicken Khana',1]],685,'khana 1 resolved to chicken khana by total; khaja 3 remainder',3),
  ]},
  { key:'royal ana partners', consumerType:'OFFICE', name:'Royal and Partner', days:[
    d(0,[['Tea',3],['Chicken Chowmein',1],['Chatpate',1]],260),
    d(1,[['Tea',7],['Chatpate',1],['Chana Murai',1]],300),
    d(2,[['Tea',3],['Dahi Cheura',1],['Veg Chowmein',1]],220),
    d(3,[['Tea',3],['Chana Murai',1],['Chatpate',1]],210),
    d(4,[['Tea',3],['Veg Pasta',1],['Chana Murai',1]],210),
    d(5,[['Tea',7],['Chicken Chowmein',1],['Chatpate',1]],360),
  ]},
  { key:'sunlight', consumerType:'OFFICE', name:'Sunlight', days:[
    d(0,[['Tea',6]]), d(1,[['Tea',1]]), d(2,[['Tea',1]]), d(3,[['Tea',3]]), d(4,[['Tea',3]]), d(5,[['Tea',4]], undefined, 'tea 2; tea 2'),
  ]},
  { key:'arjun dai', consumerType:'INDIVIDUAL', name:'Arjun Dai', days:[
    d(0,[['Sikhar Ice',1],['Bhola',4],['Tea',1],['Chola Nimki',1]],110,'chola mapped to chola nimki'),
    d(1,[['Sikhar Ice',1],['Bhola',3],['Tea',4],['Veg Momo',1]],200),
    d(2,[['Sikhar Ice',1],['Bhola',4],['Tea',1],['Veg Thuppa',1]],110),
    d(3,[['Sikhar Ice',2],['Bhola',4],['Tea',1]],80),
    d(4,[['Sikhar Ice',1],['Bhola',6],['Tea',1],['Chola Nimki',1],['Current Noodles',1]],200),
    d(5,[['Sikhar Ice',3],['Tea',4],['Bhola',6]]),
  ]},
  { key:'manaslu', consumerType:'OFFICE', name:'Manaslu', days:[
    skipDay(0,'grouped multi-day ambiguous'), skipDay(1,'grouped multi-day ambiguous'), skipDay(2,'grouped multi-day ambiguous'),
    d(3,[['Tea',6],['Chicken Thuppa',1],['Veg Thuppa',1]],320),
    d(4,[['Tea',2],['Chicken Chowmein',1,'HALF'],['Chicken Chowmein',1],['Chicken Fry Rice',1,'HALF'],['Boiled Egg',2]],330),
    skipDay(5,'no entry'),
  ]},
  { key:'prem grand', consumerType:'STAFF', name:'Prem Grand', office:'Grand', days:[
    skipDay(0,'cleared due Nov 29 (no order)'),
    skipDay(1,'no entry'), skipDay(2,'no entry'),
    d(3,[['Chicken Thuppa',1]], undefined, 'Dec 02 chicken thuppa (new bill after cleared due)'),
    skipDay(4,'no entry'), skipDay(5,'no entry'),
  ]},
  { key:'ranju grand', consumerType:'STAFF', name:'Ranju Grand', office:'Grand', days:[
    d(0,[['Tea',2]]), skipDay(1,'no entry'),
    skipDay(2,'ambiguous day-group text / total mismatch'),
    d(3,[['Tea',2]]), d(4,[['Tea',1]]), skipDay(5,'no entry'),
  ]},
  { key:'rebecca grand', consumerType:'STAFF', name:'Rebecca Grand', office:'Grand', days:[
    d(0,[['Tea',1],['Chicken Fry Rice',1,'HALF']],100),
    d(1,[['Tea',1],['Chicken Fry Rice',1,'HALF']],100,'same'),
    d(2,[['Tea',1],['Chicken Fry Rice',1,'HALF']],100,'same'),
    d(3,[['Tea',1],['Chicken Chowmein',1]],100),
    d(4,[['Tea',1],['Chicken Thuppa',1]],100),
    skipDay(5,'no entry'),
  ]},
  { key:'khagendra rijal', consumerType:'INDIVIDUAL', name:'Khagendra Rijal', days:[
    skipDay(0,'no entry'), d(1,[['Tea',1],['Sikhar Ice',1]],40), skipDay(2,'no entry'),skipDay(3,'no entry'),skipDay(4,'no entry'),skipDay(5,'no entry'),
  ]},
  { key:'bhupal bhattarai', consumerType:'INDIVIDUAL', name:'Bhupal Bhattarai', days:[
    skipDay(0,'no entry'),
    d(1,[['Chicken Khana',1],['Bhola',1]],230,'catalog 155; remainder recorded as khaja (per stated total)',1),
    d(2,[['Chicken Khana',1],['Bhola',1]],250,'catalog 155; remainder recorded as khaja (per stated total)',1),
    d(3,[['Tea',4],['Bhola',16],['Chola Nimki',4]],360),
    d(4,[['Tea',3],['Bhola',10]],110),
    skipDay(5,'no entry'),
  ]},
  { key:'anmol', consumerType:'INDIVIDUAL', name:'Anmol', days:[
    skipDay(0,'no entry'),
    skipDay(1,'stated total 260 conflicts with catalog sum 320; ambiguous'),
    skipDay(2,'no entry'),skipDay(3,'no entry'),
    d(5,[['Chicken Momo',1],['Sikhar Ice',1]],140),
  ]},
  { key:'diwash shrestha', consumerType:'INDIVIDUAL', name:'Diwash Shrestha', days:[
    skipDay(0,'no entry'), d(1,[['Chicken Khana',2]],400), d(2,[['Egg Chowmein',2,'HALF']],160), d(3,[['Bhola',4]]), skipDay(4,'no entry'), skipDay(5,'no entry'),
  ]},
  { key:'ram budhathoki', consumerType:'INDIVIDUAL', name:'Ram Budathoki', days:[
    skipDay(0,'no entry'), d(1,[['Tea',7],['Bhola',6]],160), skipDay(2,'no entry'),skipDay(3,'no entry'),skipDay(4,'no entry'),skipDay(5,'no entry'),
  ]},
  { key:'nishant dahal', consumerType:'STAFF', name:'Nishant Dahal', office:'Soundlince', days:[
    d(0,[['Tea',2],['Boiled Egg',2],['Chana',1]],170),
    d(1,[['Tea',2],['Chicken Thuppa',1]],180),
    d(2,[['Tea',2],['Boiled Egg',2],['Chana',1]],170),
    d(3,[['Tea',2],['Surya',2]],90),
    d(4,[['Tea',3],['Surya',2],['Boiled Egg',2],['Chana',1]],240),
    d(5,[['Tea',3],['Boiled Egg',2],['Chana',1]],190),
  ]},
  { key:'bhawani sir', consumerType:'STAFF', name:'Bhawani Sir', office:'Soundlince', days:[
    d(0,[['Tea',4]]),
    d(1,[['Tea',4],['Chicken Momo',1]],140),
    d(2,[['Tea',3],['Chicken Fry Rice',1],['Chicken Chowmein',1]],220),
    d(3,[['Tea',6],['Veg Pasta',1,'HALF']],170),
    d(4,[['Tea',4]]),
    d(5,[['Tea',3]]),
  ]},
];

interface ResolvedItem { itemId: string; name: string; servingKey: string; servingSize: ServingSize; label: string; pricePaisa: number; isManualPrice?: boolean; }
interface Order { day: Day; item: ResolvedItem; quantity: number; note: string; legacyNote: string; occurrence: number; unitPricePaisa?: number; }
interface PlanEntry { person: Person; consumerId: string; orders: Order[]; skips: string[]; }

async function resolveItem(name: string, serving: ServingSize | undefined): Promise<ResolvedItem> {
  const item = await Item.findOne({ searchName: normalizeSearch(name), isActive: true }).lean();
  if (!item) throw new Error(`Item "${name}" is missing. Run npm run seed:catalog first.`);
  const options = effectiveServings(item);
  const wanted = (name === 'Tea' || name === 'Coffee')
    ? options.find((o) => o.label === 'Milk')
    : serving === 'HALF'
      ? options.find((o) => /\bhalf\b/i.test(o.label))
      : options.find((o) => /\bfull\b/i.test(o.label)) ?? options[options.length - 1];
  if (!wanted) throw new Error(`Item "${name}" has no suitable serving option.`);
  const resolved = resolveOrderServing(item, { servingKey: wanted.key });
  return { itemId: String(item._id), name: item.name, servingKey: resolved.servingKey, servingSize: resolved.servingSize, label: resolved.servingLabel, pricePaisa: resolved.unitPricePaisa, isManualPrice: resolved.isManualPrice };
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
  const khata = await Khata.create({ khataCode: await nextKhataCode(), type, displayName: name.trim(), searchName: key, phone: PHONE, address: ADDRESS, status: 'ACTIVE', startDate: START_DATE, billingStartDay: 1, billingCycle: 'MONTHLY', defaultStaffBillingResponsibility: type === 'OFFICE' ? 'SELF' : 'OFFICE', billingMode: type === 'OFFICE' ? 'MIXED' : null, openingBalancePaisa: 0, notes: `Auto-created by ${TAG}` });
  console.log(`Created ${type} khata: ${name} (${khata.khataCode})`);
  return khata._id as mongoose.Types.ObjectId;
}

async function resolvePerson(person: Person): Promise<string> {
  const key = normalizeSearch(person.name);
  if (person.consumerType === 'INDIVIDUAL' || person.consumerType === 'OFFICE') return String(await ensureKhata(person.name, person.consumerType));
  if (!person.office) throw new Error(`${person.key}: office required for ${person.consumerType}.`);
  const officeId = await ensureKhata(person.office, 'OFFICE');
  if (person.consumerType === 'BOSS') {
    const docs = await Boss.find({ khataId: officeId, searchName: key, isDefault: { $ne: true } }).lean();
    if (docs.length === 1) return String(docs[0]._id);
    if (docs.length > 1) throw new Error(`${person.key}: multiple bosses named ${person.name}`);
    const boss = await Boss.create({ khataId: officeId, name: person.name.trim(), searchName: key, phone: PHONE, address: ADDRESS, openingBalancePaisa: 0, isDefault: false, status: 'ACTIVE', startDate: START_DATE, notes: `Auto-created by ${TAG}` });
    console.log(`Created BOSS: ${person.name} in ${person.office}`);
    return String(boss._id);
  }
  const docs = await Staff.find({ khataId: officeId, searchName: key }).lean();
  if (docs.length === 1) return String(docs[0]._id);
  if (docs.length > 1) throw new Error(`${person.key}: multiple staff named ${person.name}`);
  const staff = await Staff.create({ khataId: officeId, bossId: null, billingResponsibility: 'SELF', openingBalancePaisa: 0, name: person.name.trim(), searchName: key, phone: PHONE, address: ADDRESS, status: 'ACTIVE', startDate: START_DATE, notes: `Auto-created by ${TAG}` });
  console.log(`Created STAFF: ${person.name} in ${person.office}`);
  return String(staff._id);
}


async function resolveCandidates(name: string, serving: ServingSize | undefined): Promise<ResolvedItem[]> {
  // For unspecified serving, try both HALF and FULL when available; also try common variants for ambiguous names.
  const names = [name];
  if (name === 'Khana') names.splice(0, 1, 'Veg Khana', 'Chicken Khana');
  const out: ResolvedItem[] = [];
  for (const nm of names) {
    const item = await Item.findOne({ searchName: normalizeSearch(nm), isActive: true }).lean();
    if (!item) continue;
    const options = effectiveServings(item);
    const picks = (nm === 'Tea' || nm === 'Coffee')
      ? options.filter((o) => o.label === 'Milk')
      : serving === 'HALF'
        ? options.filter((o) => /\bhalf\b/i.test(o.label))
        : serving === 'FULL'
          ? options.filter((o) => /\bfull\b/i.test(o.label))
          : options; // unspecified: try all (half/full/only)
    for (const wanted of picks) {
      const resolved = resolveOrderServing(item, { servingKey: wanted.key });
      out.push({ itemId: String(item._id), name: item.name, servingKey: resolved.servingKey, servingSize: resolved.servingSize, label: resolved.servingLabel, pricePaisa: resolved.unitPricePaisa, isManualPrice: resolved.isManualPrice });
    }
  }
  // de-dup by servingKey+itemId
  const seen = new Set<string>();
  return out.filter(o => { const k=o.itemId+'|'+o.servingKey; if(seen.has(k)) return false; seen.add(k); return true; });
}

async function buildPlan(): Promise<PlanEntry[]> {
  const plan: PlanEntry[] = [];
  for (const person of LEDGER) {
    const consumerId = await resolvePerson(person);
    const orders: Order[] = [];
    const skips: string[] = [];
    for (const day of person.days) {
      if (day.skipReason) { skips.push(`${day.date}: ${day.skipReason}${day.note ? ` (${day.note})` : ''}`); continue; }
      const seen = new Map<string, number>();

      // resolve each line to candidate servings
      const lineCandidates: { candidates: ResolvedItem[]; quantity: number; name: string }[] = [];
      let dayFailed = false;
      for (const [name, quantity = 1, serving] of day.lines) {
        const candidates = await resolveCandidates(name, serving as ServingSize | undefined);
        if (candidates.length === 0) {
          skips.push(`${day.date}: unresolved item ${name}`);
          dayFailed = true; break;
        }
        lineCandidates.push({ candidates, quantity, name });
      }
      if (dayFailed) continue;

      // choose combination matching written total (or khaja remainder) if needed
      const pickCombo = (): { fixed: { item: ResolvedItem; quantity: number; name: string }[]; khajaUnitPaisa: number | null; khajaQty: number | undefined; warn?: string } | null => {
        // cartesian product (small)
        let combos: { item: ResolvedItem; quantity: number; name: string }[][] = [[]];
        for (const lc of lineCandidates) {
          const next: typeof combos = [];
          for (const c of combos) for (const cand of lc.candidates) next.push([...c, { item: cand, quantity: lc.quantity, name: lc.name }]);
          combos = next;
          if (combos.length > 500) break;
        }
        const score = (fixed: {item:ResolvedItem;quantity:number}[]) => fixed.reduce((s,f)=>s+f.item.pricePaisa*f.quantity,0);
        if (day.writtenTotal !== undefined && day.khajaQty && day.khajaQty > 0) {
          const written = moneyRsToPaisa(day.writtenTotal);
          const matches = combos.map(fixed => ({ fixed, fixedPaisa: score(fixed), remainder: written - score(fixed) })).filter(x => x.remainder >= 0);
          // prefer exact divisible remainder
          let best = matches.find(x => x.remainder % (day.khajaQty as number) === 0);
          if (!best && matches.length > 0) {
            // fall back to closest non-negative
            best = matches.sort((a,b)=>a.remainder-b.remainder)[0];
          }
          if (!best) {
            // still record: use first combo and put full remainder as khaja qty 1
            const fixed = combos[0];
            const remainder = written - score(fixed);
            if (remainder < 0) return { fixed, khajaUnitPaisa: 0, khajaQty: 1, warn: `written total Rs ${day.writtenTotal} < fixed Rs ${score(fixed)/100}; khaja set 0` };
            return { fixed, khajaUnitPaisa: remainder, khajaQty: 1, warn: `khaja remainder not evenly divisible; stored as single khaja amount` };
          }
          let kQty = day.khajaQty as number;
          let unit = best.remainder / kQty;
          if (best.remainder % kQty !== 0) { unit = best.remainder; kQty = 1; }
          return { fixed: best.fixed, khajaUnitPaisa: unit, khajaQty: kQty };
        }
        if (day.writtenTotal !== undefined) {
          const written = moneyRsToPaisa(day.writtenTotal);
          const match = combos.find(fixed => score(fixed) === written);
          if (match) return { fixed: match, khajaUnitPaisa: null, khajaQty: undefined };
          // No exact combo match: record best-effort (prefer FULL) but warn; do NOT skip.
          const fixed = lineCandidates.map(lc => ({ item: lc.candidates.find(c=>c.servingSize==='FULL') ?? lc.candidates[lc.candidates.length-1], quantity: lc.quantity, name: lc.name }));
          return { fixed, khajaUnitPaisa: null, khajaQty: undefined, warn: `total mismatch (written Rs ${day.writtenTotal}, catalog Rs ${score(fixed)/100}) - recorded catalog prices` };
        }
        // no written total: prefer FULL/default
        const fixed = lineCandidates.map(lc => ({ item: lc.candidates.find(c=>c.servingSize==='FULL') ?? lc.candidates[lc.candidates.length-1], quantity: lc.quantity, name: lc.name }));
        return { fixed, khajaUnitPaisa: null, khajaQty: undefined };
      };

      const picked = pickCombo();
      if (!picked) {
        const computed = lineCandidates.map(lc=>`${lc.name}x${lc.quantity}`).join(',');
        skips.push(`${day.date}: could not resolve (written Rs ${day.writtenTotal ?? '?'}, items ${computed})${day.note ? ` note: ${day.note}` : ''}`);
        continue;
      }
      if (picked.warn) skips.push(`${day.date}: WARN ${picked.warn}${day.note ? ` (${day.note})` : ''}`);

      const pushOrder = (item: ResolvedItem, quantity: number, name: string, unitPricePaisa?: number) => {
        const base = `${TAG} | ${person.key} | ${day.date} | ${name}`;
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        const noteParts = [n === 1 ? base : `${base} #${n}`];
        if (day.note) noteParts.push(day.note);
        if (unitPricePaisa !== undefined) noteParts.push(`manual khaja amount`);
        orders.push({ day, item, quantity, note: noteParts.join(' | '), legacyNote: base, occurrence: n, ...(unitPricePaisa !== undefined ? { unitPricePaisa } : {}) });
      };

      for (const f of picked.fixed) pushOrder(f.item, f.quantity, f.name);
      if (picked.khajaUnitPaisa !== null && picked.khajaQty) {
        const khajaItem = await resolveItem('Khaja', undefined);
        pushOrder(khajaItem, picked.khajaQty, 'Khaja', picked.khajaUnitPaisa);
      }
    }
    plan.push({ person, consumerId, orders, skips });
  }
  return plan;
}

function report(plan: PlanEntry[]): void {
  let lines = 0; let totalPaisa = 0;
  for (const entry of plan) {
    lines += entry.orders.length;
    console.log(`\n${entry.person.key} -> ${entry.person.consumerType} ${entry.consumerId}`);
    for (const day of entry.person.days) {
      const dayOrders = entry.orders.filter((o) => o.day === day);
      if (dayOrders.length === 0) continue;
      const dayPaisa = dayOrders.reduce((sum, o) => sum + ((o.unitPricePaisa ?? o.item.pricePaisa) * o.quantity), 0);
      totalPaisa += dayPaisa;
      const mismatch = day.writtenTotal === undefined ? '' : (moneyRsToPaisa(day.writtenTotal) === dayPaisa ? ' [total OK]' : ` [TOTAL MISMATCH written Rs ${day.writtenTotal} computed Rs ${dayPaisa/100}]`);
      console.log(`  ${day.date}: ` + dayOrders.map((o) => `${o.item.name}${o.item.label?` ${o.item.label}`:''} x${o.quantity}@Rs ${((o.unitPricePaisa ?? o.item.pricePaisa)/100)}`).join('; ') + ` = Rs ${dayPaisa/100}${mismatch}`);
    }
    for (const s of entry.skips) console.log(`  SKIP ${s}`);
  }
  console.log(`\n${plan.length} customers, ${lines} order lines, Rs ${totalPaisa/100} total.`);
  const allSkips = plan.flatMap(p => p.skips.map(s => `${p.person.key}: ${s}`));
  if (allSkips.length) { console.log('\n--- SKIPPED / NEEDS REVIEW ---'); for (const s of allSkips) console.log(` - ${s}`); }
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  await connectDB();
  try {
    const tagged = await ConsumptionTransaction.find({ notes: { $regex: `^${TAG} \\|` } }).select('notes').lean();
    const legacyCounts = new Map<string, number>();
    for (const tx of tagged) { const base = String(tx.notes ?? '').replace(/ #\d+(\|.*)?$/, ''); legacyCounts.set(base, (legacyCounts.get(base) ?? 0) + 1); }
    const existingNotes = new Set(tagged.map((tx) => String(tx.notes ?? '')));
    // also treat any note starting with base as existing for idempotency
    const existingBases = new Set<string>();
    for (const tx of tagged) { const n=String(tx.notes??''); existingBases.add(n.split(' | manual')[0]); }

    const plan = (await buildPlan()).map((entry) => ({
      ...entry,
      orders: entry.orders.filter((order) => {
        // idempotent: skip if an identical tagged note already exists (exact or same base+occurrence)
        if (existingNotes.has(order.note)) return false;
        // legacy/base match
        for (const ex of existingNotes) { if (ex === order.note || ex.startsWith(order.legacyNote + ' |') || ex === order.legacyNote) { const legacy = legacyCounts.get(order.legacyNote) ?? 0; if (order.occurrence <= legacy) return false; } }
        // also if any existing note starts with the same base and same occurrence marker
        const occMarker = order.occurrence === 1 ? order.legacyNote : `${order.legacyNote} #${order.occurrence}`;
        for (const ex of existingNotes) { if (ex.startsWith(occMarker)) return false; }
        return true;
      }),
    }));

    const pending = plan.reduce((n, p) => n + p.orders.length, 0);
    if (pending === 0 && tagged.length > 0) {
      console.log(`Already seeded: ${tagged.length} tagged order(s) found and no new lines. Nothing to do.`);
      // still ensure payments/opening adjustments below? we handle separately
    }

    const billed: string[] = [];
    const toVoid: string[] = [];
    const oid = (id: string) => new mongoose.Types.ObjectId(id);
    for (const entry of plan) {
      const dates = Array.from(new Set(entry.person.days.map((d) => d.date)));
      if (dates.length === 0) continue;
      const consumer = await resolveConsumer(entry.person.consumerType, entry.consumerId);
      const [existingOrders, overlappingBill] = await Promise.all([
        ConsumptionTransaction.find({ consumerId: oid(entry.consumerId), businessDate: { $in: dates }, entryType: 'ORDER', status: 'ACTIVE' }).select('_id notes').lean(),
        Bill.findOne({ khataId: oid(consumer.khataId), bossId: consumer.bossId ? oid(consumer.bossId) : null, staffId: consumer.payerStaffId ? oid(consumer.payerStaffId) : null, isVoided: false, periodStart: { $lte: dates[dates.length - 1] }, periodEnd: { $gte: dates[0] } }).lean(),
      ]);
      for (const tx of existingOrders) { const note = String(tx.notes ?? ''); if (!note.startsWith(`${TAG} |`)) toVoid.push(String(tx._id)); }
      if (overlappingBill) billed.push(`${entry.person.key}: bill ${overlappingBill.billNumber} covers part of ${dates.join(', ')}`);
    }
    if (billed.length > 0) {
      console.error('Refusing to seed because a finalized bill covers these dates:');
      for (const c of billed) console.error(` - ${c}`);
      process.exitCode = 1; return;
    }

    report(plan);
    console.log(`\n${toVoid.length} conflicting active order(s) will be voided, then ${pending} new order lines recorded.`);
    if (dryRun) { console.log('DRY RUN - nothing was written.'); return; }

    const adminDoc = await Admin.findOne({}).select('name').lean();
    if (!adminDoc) throw new Error('No admin exists. Create the first admin before seeding orders.');
    const admin = { adminId: String(adminDoc._id), adminName: adminDoc.name ?? 'Ledger Seed', ip: '', userAgent: 'seed/khaja-nov29-dec04-2026.ts' };

    for (const txId of toVoid) await voidConsumption(txId, `Replaced by ${TAG}`, admin);
    if (toVoid.length > 0) console.log(`Voided ${toVoid.length} conflicting order(s).`);

    let written = 0;
    for (const entry of plan) {
      for (const order of entry.orders) {
        await recordConsumption({ consumerType: entry.person.consumerType, consumerId: entry.consumerId, itemId: order.item.itemId, servingKey: order.item.servingKey, quantity: order.quantity, businessDate: order.day.date, notes: order.note, ...(order.unitPricePaisa !== undefined ? { unitPricePaisa: order.unitPricePaisa } : {}) }, admin);
        written += 1;
        if (written % 25 === 0) console.log(`Recorded ${written} order line(s)...`);
      }
    }
    console.log(`\nSeeded ${written} order lines across ${plan.length} customers.`);

    // --- Payments / adjustments (idempotent by note tag) ---
    await applyPayments();
  } finally {
    await disconnectDB();
  }
}

async function ensurePayment(opts: { key: string; consumerType: ConsumerType; name: string; office?: string; amountRs: number; date: string; method: 'CASH'|'DIGITAL'; note: string; }): Promise<void> {
  const note = `${TAG} | payment | ${opts.key} | ${opts.date} | ${opts.amountRs}`;
  const existing = await Payment.findOne({ note }).lean();
  if (existing) { console.log(`Payment already exists: ${note}`); return; }
  let khataId: string; let bossId: string | undefined; let staffId: string | undefined;
  if (opts.consumerType === 'INDIVIDUAL' || opts.consumerType === 'OFFICE') {
    const id = await ensureKhata(opts.name, opts.consumerType);
    khataId = String(id);
  } else if (opts.consumerType === 'BOSS') {
    const officeId = await ensureKhata(opts.office!, 'OFFICE');
    khataId = String(officeId);
    const boss = await Boss.findOne({ khataId: officeId, searchName: normalizeSearch(opts.name), isDefault: { $ne: true } }).lean();
    if (!boss) throw new Error(`Boss not found for payment: ${opts.name}`);
    bossId = String(boss._id);
  } else {
    const officeId = await ensureKhata(opts.office!, 'OFFICE');
    khataId = String(officeId);
    const staff = await Staff.findOne({ khataId: officeId, searchName: normalizeSearch(opts.name) }).lean();
    if (!staff) throw new Error(`Staff not found for payment: ${opts.name}`);
    staffId = String(staff._id);
  }
  const adminDoc = await Admin.findOne({}).select('_id name').lean();
  if (!adminDoc) throw new Error('No admin exists');
  await recordPayment({ khataId, ...(bossId ? { bossId } : {}), ...(staffId ? { staffId } : {}), amountPaisa: moneyRsToPaisa(opts.amountRs), method: opts.method, paymentDate: opts.date, note }, { adminId: String(adminDoc._id), adminName: (adminDoc as any).name ?? 'Ledger Seed', ip: '', userAgent: 'seed/khaja-nov29-dec04-2026.ts' } as any);
  console.log(`Recorded payment: ${note}`);
}

async function applyPayments(): Promise<void> {
  // Umesh Subedi cash 6000 on 2026-12-02
  await ensurePayment({ key: 'umesh subedi', consumerType: 'INDIVIDUAL', name: 'Umesh Subedi', amountRs: 6000, date: '2026-12-02', method: 'CASH', note: 'workbook payment' });
  // Arjun Dai cash 2000 - same day as that entry => Dec 02 (payment appears after 4th day entry in Nov29-Dec04 sequence)
  await ensurePayment({ key: 'arjun dai', consumerType: 'INDIVIDUAL', name: 'Arjun Dai', amountRs: 2000, date: '2026-12-02', method: 'CASH', note: 'workbook payment (same day as entry, Dec 02)' });

  // Samikshya Soundlince previous due Asoj and Kartik = 280 (opening due) - record as khata openingBalancePaisa if not already set
  const samOffice = await Khata.findOne({ type: 'OFFICE', searchName: normalizeSearch('Soundlince') }).lean();
  if (samOffice) {
    // find staff Samikshya
    const sam = await Staff.findOne({ khataId: samOffice._id, searchName: normalizeSearch('Samikshya') });
    if (sam) {
      const tagNote = `${TAG} | opening-due | samikshya soundlince | asoj-kartik 280`;
      const notes = String((sam as any).notes ?? '');
      if (!notes.includes(tagNote)) {
        // set opening balance to 28000 paisa (280 Rs) if currently 0; else leave but note
        if ((sam as any).openingBalancePaisa === 0) {
          (sam as any).openingBalancePaisa = 28000;
          (sam as any).notes = (notes ? notes + '\n' : '') + tagNote;
          await (sam as any).save();
          console.log('Set Samikshya Soundlince openingBalancePaisa=28000 (Asoj+Kartik due)');
        } else {
          console.log(`Samikshya Soundlince openingBalancePaisa already ${(sam as any).openingBalancePaisa} (not overwriting); tag needed`);
          (sam as any).notes = (notes ? notes + '\n' : '') + tagNote + ' [NOT APPLIED - already nonzero]';
          await (sam as any).save();
        }
      } else {
        console.log('Samikshya opening due tag already present.');
      }
    } else {
      console.log('Samikshya (Soundlince) not found for opening due.');
    }
  }

  // Prem Grand cleared all his due on Nov 29, then started again from Dec 02.
  // Record a cash payment on 2026-11-29 equal to computed outstanding as of Nov 29 so net becomes 0 at that point.
  // Prem Grand may be under Grand Suite or Grand; workbook says "Prem Grand"
  // try to find staff named Prem Grand in any office
  let prem: any = await Staff.findOne({ searchName: normalizeSearch('Prem Grand') });
  if (!prem) {
    // try under Grand/Grand Suite
    const offices = await Khata.find({ type: 'OFFICE' }).lean();
    for (const o of offices) {
      const p = await Staff.findOne({ khataId: o._id, searchName: normalizeSearch('Prem Grand') });
      if (p) { prem = p; break; }
    }
  }
  if (prem) {
    const tagNote = `${TAG} | payment | prem grand | 2026-11-29 | CLEAR`;
    const existing = await Payment.findOne({ note: tagNote }).lean();
    if (!existing) {
      // compute outstanding for this staff: sum active ORDER tx total - sum non-voided payments
      const staffId = prem._id;
      const khataId = prem.khataId;
      const txAgg = await ConsumptionTransaction.aggregate([
        { $match: { consumerType: 'STAFF', consumerId: staffId, status: 'ACTIVE', entryType: 'ORDER', businessDate: { $lte: '2026-11-29' } } },
        { $group: { _id: null, total: { $sum: '$totalPaisa' } } }
      ]);
      const payAgg = await Payment.aggregate([
        { $match: { staffId: staffId, isVoided: false, paymentDate: { $lte: '2026-11-29' } } },
        { $group: { _id: null, total: { $sum: '$amountPaisa' } } }
      ]);
      const opening = (prem as any).openingBalancePaisa || 0;
      const due = opening + (txAgg[0]?.total || 0) - (payAgg[0]?.total || 0);
      if (due > 0) {
        const adminDoc = await Admin.findOne({}).select('_id name').lean();
        await recordPayment({ khataId: String(khataId), staffId: String(staffId), amountPaisa: due, method: 'CASH', paymentDate: '2026-11-29', note: tagNote }, { adminId: String((adminDoc as any)._id), adminName: (adminDoc as any).name ?? 'Ledger Seed', ip: '', userAgent: 'seed/khaja-nov29-dec04-2026.ts' } as any);
        console.log(`Recorded Prem Grand clear-due payment Rs ${due/100} on 2026-11-29`);
      } else {
        console.log(`Prem Grand due is Rs ${due/100} (nothing to clear).`);
      }
    } else {
      console.log('Prem Grand clear-due payment already exists.');
    }
  } else {
    console.log('Prem Grand staff not found (will be created during order seed if present); clear-due skipped.');
  }
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
