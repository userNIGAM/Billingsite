import mongoose from 'mongoose';
import { env } from './env';
import { logger } from '../utils/logger';
import '../models';
import { Bill } from '../models/bill.model';
import { DailyConsumption } from '../models/dailyConsumption.model';

mongoose.set('strictQuery', true);

let isConnected = false;
let connectionPromise: Promise<void> | null = null;

export async function migrateStaffPayerIndexes(): Promise<void> {
  const obsoleteIndexes = [
    { model: Bill, name: 'khataId_1_bossId_1_periodStart_1_periodEnd_1' },
    { model: DailyConsumption, name: 'consumerId_1_bossId_1_businessDate_1_itemId_1_unitPricePaisa_1' },
    // Predates servingKey: two different servings with the same price (Tea
    // Milk vs Tea Lemon) collide on this one, so it must go before any import.
    {
      model: DailyConsumption,
      name: 'consumerId_1_bossId_1_payerStaffId_1_businessDate_1_itemId_1_servingSize_1_unitPricePaisa_1',
    },
  ];

  for (const { model, name } of obsoleteIndexes) {
    try {
      const indexes = await model.collection.indexes();
      if (indexes.some((index) => index.name === name)) {
        await model.collection.dropIndex(name);
        logger.info(`Removed obsolete unique index ${name}`);
      }
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 26) continue;
      throw error;
    }
  }
  await Promise.all([Bill.createIndexes(), DailyConsumption.createIndexes()]);
}

export async function connectDB(options: { skipMigration?: boolean } = {}): Promise<void> {
  if (isConnected) return;
  if (connectionPromise) return connectionPromise;

  connectionPromise = (async () => {
    if (mongoose.connection.listenerCount('connected') === 0) {
      mongoose.connection.on('connected', () => {
        logger.info('MongoDB connected');
      });
      mongoose.connection.on('error', (err) => {
        logger.error('MongoDB connection error', err);
      });
      mongoose.connection.on('disconnected', () => {
        logger.warn('MongoDB disconnected');
        isConnected = false;
      });
    }

    try {
      await mongoose.connect(env.mongodbUri);
      // Index checks are intentionally opt-in for the long-running server.
      // They are still performed by the default path used by scripts/tests.
      if (!options.skipMigration) await migrateStaffPayerIndexes();
      isConnected = true;
    } catch (error) {
      if (error instanceof Error && error.name === 'MongooseServerSelectionError') {
        logger.error(
          'MongoDB server selection failed. For Atlas, add this machine\'s public IP to Project > Security > Network Access, confirm the cluster is running, and verify the database user credentials. For local development, start MongoDB and use mongodb://127.0.0.1:27017/canteen-khata.'
        );
      }
      isConnected = false;
      throw error;
    } finally {
      connectionPromise = null;
    }
  })();

  return connectionPromise;
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
  isConnected = false;
  connectionPromise = null;
}
