/**
 * Backfills the flexible serving/size fields on pre-existing data.
 *
 *   npm run migrate:serving-sizes
 *
 * Two generations of data are handled losslessly:
 *
 *   1. Items recorded before serving sizes existed have no `servingMode`, no
 *      half price and no `servings` list. They were all full plates, so they
 *      become FULL_ONLY and gain a single "Full Plate" serving option.
 *      Items from the half/full feature gain a Half/Full servings list derived
 *      from their existing prices.
 *
 *   2. Every stored consumption transaction, daily-consumption cell and bill
 *      line item recorded before flexible servings gets the new snapshot
 *      fields: servingKey ('HALF'/'FULL'), servingLabel and servingUnit.
 *
 * The DailyConsumption unique index changed component from servingSize to
 * servingKey
 *   (consumerId, bossId, payerStaffId, businessDate, itemId, servingKey, unitPricePaisa)
 * so after the backfill the old index is dropped and the new one rebuilt with
 * syncIndexes(). Running this while the app is live is safe: the backfill only
 * sets fields to values the read paths already assume, and the index rebuild is
 * a no-op once the documents already carry servingKey.
 *
 * Idempotent: documents that already carry the fields are skipped.
 */
import mongoose from 'mongoose';
import { env } from '../config/env';
import '../models';
import { Item } from '../models/item.model';
import { ConsumptionTransaction } from '../models/consumptionTransaction.model';
import { DailyConsumption } from '../models/dailyConsumption.model';
import { Bill } from '../models/bill.model';
import { deriveServingsFromLegacy } from '../services/serving.util';

async function main(): Promise<void> {
  await mongoose.connect(env.mongodbUri);
  try {
    // eslint-disable-next-line no-console
    console.log('Database:', mongoose.connection.db!.databaseName);

    // 1. Items — derive the servings list from the legacy configuration when it
    //    is absent, and make sure the legacy defaults exist too.
    const legacyMode = await Item.updateMany(
      { $or: [{ servingMode: { $exists: false } }, { servingMode: null }] },
      { $set: { servingMode: 'FULL_ONLY' } }
    );
    const legacyHalf = await Item.updateMany(
      { halfPlatePricePaisa: { $exists: false } },
      { $set: { halfPlatePricePaisa: null } }
    );

    const itemsMissingServings = await Item.find({
      $or: [{ servings: { $exists: false } }, { 'servings.0': { $exists: false } }],
    });
    let itemServings = 0;
    for (const item of itemsMissingServings) {
      item.set(
        'servings',
        deriveServingsFromLegacy({
          servingMode: item.servingMode,
          sellingPricePaisa: item.sellingPricePaisa,
          halfPlatePricePaisa: item.halfPlatePricePaisa,
          unit: item.unit,
        })
      );
      await item.save();
      itemServings += 1;
    }

    // 2. Snapshot fields on orders / read model / bill lines.
    const txs = await ConsumptionTransaction.updateMany(
      { servingKey: { $exists: false } },
      [
        {
          $set: {
            servingKey: { $ifNull: ['$servingSize', 'FULL'] },
            servingLabel: {
              $cond: [{ $eq: [{ $ifNull: ['$servingSize', 'FULL'] }, 'HALF'] }, 'Half Plate', 'Full Plate'],
            },
            servingUnit: 'plate',
            servingSize: { $ifNull: ['$servingSize', 'FULL'] },
          },
        },
      ]
    );

    // Backfill BEFORE rebuilding the index so no two cells collide on the
    // newly-null servingKey component.
    const cells = await DailyConsumption.updateMany(
      { servingKey: { $exists: false } },
      [
        {
          $set: {
            servingKey: { $ifNull: ['$servingSize', 'FULL'] },
            servingLabel: {
              $cond: [{ $eq: [{ $ifNull: ['$servingSize', 'FULL'] }, 'HALF'] }, 'Half Plate', 'Full Plate'],
            },
            servingUnit: 'plate',
            servingSize: { $ifNull: ['$servingSize', 'FULL'] },
          },
        },
      ]
    );

    const bills = await Bill.updateMany(
      { 'lineItems.servingKey': { $exists: false } },
      [
        {
          $set: {
            lineItems: {
              $map: {
                input: '$lineItems',
                as: 'el',
                in: {
                  $mergeObjects: [
                    '$$el',
                    {
                      servingKey: { $ifNull: ['$$el.servingKey', { $ifNull: ['$$el.servingSize', 'FULL'] }] },
                      servingLabel: {
                        $cond: [
                          { $eq: [{ $ifNull: ['$$el.servingSize', 'FULL'] }, 'HALF'] },
                          'Half Plate',
                          'Full Plate',
                        ],
                      },
                      servingUnit: { $ifNull: ['$$el.servingUnit', 'plate'] },
                      servingSize: { $ifNull: ['$$el.servingSize', 'FULL'] },
                    },
                  ],
                },
              },
            },
          },
        },
      ]
    );

    // Rebuild indexes so the DailyConsumption unique key uses servingKey
    // (drops the old servingSize-based index, builds the servingKey one).
    const synced = await DailyConsumption.syncIndexes();

    // eslint-disable-next-line no-console
    console.log(
      `Items: ${legacyMode.modifiedCount} servingMode, ${legacyHalf.modifiedCount} half-price, ` +
        `${itemServings} servings lists backfilled.`
    );
    // eslint-disable-next-line no-console
    console.log(
      `Backfilled snapshots: ${txs.modifiedCount} transaction(s), ` +
        `${cells.modifiedCount} daily cell(s), ${bills.modifiedCount} bill(s).`
    );
    // eslint-disable-next-line no-console
    console.log(`DailyConsumption indexes synced: ${synced.length}.`);
    // eslint-disable-next-line no-console
    console.log('Done.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err: unknown) => {
  // eslint-disable-next-line no-console
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
