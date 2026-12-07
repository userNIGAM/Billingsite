/**
 * Archives and removes legacy COGS fields.
 *
 *   npm run remove:cogs -- --dry-run
 *   npm run remove:cogs -- --apply --backup
 *
 * No write occurs without --apply. The backup collections are immutable
 * snapshots, so historical cost data remains recoverable without keeping it in
 * active application schemas or calculations.
 */
import mongoose from 'mongoose';
import { env } from '../config/env';

const targets = [
  ['items', 'costPricePaisa'],
  ['inventoryitems', 'costPricePaisa'],
  ['stockmovements', 'unitCostPaisa'],
  ['dailyconsumptions', 'unitCostPaisa'],
  ['consumptiontransactions', 'unitCostPaisa'],
] as const;
const apply = process.argv.includes('--apply');
const backup = process.argv.includes('--backup');

async function main(): Promise<void> {
  await mongoose.connect(env.mongodbUri);
  const db = mongoose.connection.db!;
  const suffix = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  try {
    let affected = 0;
    for (const [collectionName, field] of targets) {
      if (!(await db.listCollections({ name: collectionName }).hasNext())) continue;
      const collection = db.collection(collectionName);
      const count = await collection.countDocuments({ [field]: { $exists: true } });
      affected += count;
      console.log(`${collectionName}.${field}: ${count} documents`);
      if (!apply || count === 0) continue;
      if (backup) {
        const backupName = `${collectionName}_cogs_backup_${suffix}`;
        await collection.aggregate([{ $match: { [field]: { $exists: true } } }, { $out: backupName }]).toArray();
        console.log(`Backup created: ${backupName}`);
      } else {
        throw new Error('Refusing to remove COGS fields without --backup.');
      }
      await collection.updateMany({ [field]: { $exists: true } }, { $unset: { [field]: '' } });
    }
    console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', affected }, null, 2));
    if (!apply) console.log('Review counts, then rerun with --apply --backup.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
